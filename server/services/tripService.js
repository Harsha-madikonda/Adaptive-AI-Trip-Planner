/**
 * TRIP SERVICE - orchestrates creation, live-trip actions, re-planning and
 * multi-day progression. All business rules live here or in adaptiveEngine.
 */
const { v4: uuid } = require('uuid');
const { CURRENCIES, LIMITS } = require('../config/constants');
const repo = require('../repository/tripRepository');
const { fetchPlaces } = require('./placesService');
const { enrichPhotos } = require('./photoService');
const { getForecast, assessWindow } = require('./weatherService');
const { planDays, norm } = require('./planner');
const { summarize } = require('./budgetService');
const engine = require('./adaptiveEngine');
const { getFallbackPlaces } = require('../data/samplePlaces');

const httpError = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const todayStr = () => new Date().toISOString().slice(0, 10);

function weatherMap(forecast, dates) {
  const m = {};
  if (!forecast) return m;
  dates.forEach((d) => { m[d] = assessWindow(forecast, d, LIMITS.DAY_START, 21 * 60); });
  return m;
}

function attachPhotos(trip, activities) {
  activities.forEach((a) => {
    if (a.placeId && !a.photo) {
      const p = trip.pool.find((x) => x.id === a.placeId);
      if (p?.photo) a.photo = p.photo;
    }
  });
}

/** Strip heavy/internal fields and add computed data for the client. */
function present(trip) {
  const { pool, ...rest } = trip;
  const dates = trip.days.map((d) => d.date);
  const forecast = trip.weather;
  return {
    ...rest,
    poolSize: pool.length,
    budgetSummary: summarize(trip),
    dayWeather: dates.map((d) => (forecast ? assessWindow(forecast, d, LIMITS.DAY_START, 21 * 60) : { available: false })),
    dailyForecast: forecast ? forecast.daily.filter((x) => dates.includes(x.date)) : [],
    weather: undefined,
  };
}

async function createTrip(input) {
  const { city } = input;
  if (!city || !Number.isFinite(city.lat) || !Number.isFinite(city.lon) || !city.name) throw httpError(400, 'Please choose a city from the search results.');
  const days = Math.round(Number(input.days));
  if (!(days >= 1 && days <= 10)) throw httpError(400, 'Trip length must be between 1 and 10 days.');
  const budget = Number(input.budget);
  if (!(budget >= 100)) throw httpError(400, 'Please enter a budget.');
  const currency = CURRENCIES[input.currency] ? input.currency : 'INR';
  const travelers = Math.max(1, Math.round(Number(input.travelers) || 1));
  const interests = Array.isArray(input.interests) ? input.interests : [];
  const pace = ['Relaxed', 'Moderate', 'Fast-paced'].includes(input.pace) ? input.pace : 'Moderate';
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(input.startDate || '') ? input.startDate : todayStr();

  // 1) REAL PLACES
  let pool, placesSource;
  try {
    ({ places: pool, source: placesSource } = await fetchPlaces(city, currency));
  } catch (e) {
    const fallback = getFallbackPlaces(city, currency);
    if (fallback && fallback.places.length >= 5) {
      pool = fallback.places;
      placesSource = `Curated dataset (offline fallback for ${fallback.name})`;
    } else {
      throw httpError(503, `Could not load places for ${city.name} from OpenStreetMap (${e.message}). Check your internet connection and try again in a moment.`);
    }
  }

  // 2) LIVE WEATHER (optional)
  const dates = Array.from({ length: days }, (_, i) => addDays(startDate, i));
  let forecast = null;
  try { forecast = await getForecast(city.lat, city.lon); } catch (e) { forecast = null; }

  // 3) PLAN
  const center = { lat: city.lat, lng: city.lon };
  const planned = planDays({
    dates, pool, usedNames: [], interests, pace, travelers, currency, budgetLeft: budget,
    weatherByDate: weatherMap(forecast, dates), center,
  });

  // 4) PHOTOS (best effort, capped at 15s)
  const usedIds = new Set(planned.flatMap((d) => d.activities.map((a) => a.placeId)).filter(Boolean));
  const extra = pool.filter((p) => !p.meal && p.indoor && !usedIds.has(p.id)).slice(0, 12);
  const toPhoto = [...pool.filter((p) => usedIds.has(p.id)), ...extra];
  await withTimeout(enrichPhotos(toPhoto, city.name), 15000);

  const trip = {
    id: uuid(),
    createdAt: new Date().toISOString(),
    status: 'active',
    city: { name: city.name, displayName: city.displayName || city.name, lat: city.lat, lon: city.lon, country: city.country || '', countryCode: city.countryCode || '' },
    input: { days, budget, currency, travelers, interests, pace, startDate },
    budget: { total: budget, currency, symbol: CURRENCIES[currency].symbol },
    source: { places: placesSource, weather: forecast ? 'Open-Meteo' : null, photos: 'Wikipedia / Wikimedia' },
    pool,
    weather: forecast,
    days: planned.map((d, i) => ({ index: i, date: d.date, status: i === 0 ? 'active' : 'upcoming', activities: d.activities })),
    currentDay: 0,
    state: { clockMin: LIMITS.DAY_START },
    expenses: [],
    blocked: [],
    history: [engine.historyEntry('generation', `Itinerary generated for ${city.name}`, `${days} day(s), ${pool.length} real places considered (${placesSource}).`)],
  };
  trip.days.forEach((d) => attachPhotos(trip, d.activities));
  await repo.save(trip);
  return present(trip);
}

async function load(id) {
  const trip = await repo.get(id);
  if (!trip) throw httpError(404, 'Trip not found.');
  return trip;
}

async function getTrip(id) { return present(await load(id)); }

async function listTrips() {
  return (await repo.list())
    .map((t) => ({
      id: t.id, city: t.city.name, country: t.city.country, days: t.input.days, startDate: t.input.startDate,
      status: t.status, currentDay: t.currentDay, createdAt: t.createdAt, symbol: t.budget.symbol, budget: t.budget.total,
    }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

async function deleteTrip(id) { await repo.remove(id); }

async function setActivityStatus(id, dayIndex, activityId, status, actualCost) {
  const trip = await load(id);
  if (trip.status !== 'active') throw httpError(400, 'This trip is already finished.');
  if (dayIndex !== trip.currentDay) throw httpError(400, 'You can only update activities of the current day.');
  const a = trip.days[dayIndex].activities.find((x) => x.id === activityId);
  if (!a) throw httpError(404, 'Activity not found.');
  if (!['in_progress', 'completed', 'skipped'].includes(status)) throw httpError(400, 'Invalid status.');
  if (['completed', 'skipped'].includes(a.status)) throw httpError(400, 'This activity is already closed.');
  if (status === 'in_progress' && trip.days[dayIndex].activities.some((x) => x.status === 'in_progress')) {
    throw httpError(400, 'Finish the activity you are at before starting another.');
  }
  a.status = status;
  if (status === 'completed') {
    if (actualCost != null && Number(actualCost) >= 0) a.actualCost = Number(actualCost);
    trip.state.clockMin = Math.max(trip.state.clockMin, a.end);
  }
  if (status === 'in_progress') trip.state.clockMin = Math.max(trip.state.clockMin, a.start);
  await repo.save(trip);
  return present(trip);
}

async function addExpense(id, { amount, note }) {
  const trip = await load(id);
  const amt = Number(amount);
  if (!(amt > 0)) throw httpError(400, 'Enter a valid amount.');
  trip.expenses.push({ id: uuid(), amount: amt, note: String(note || 'Extra expense').slice(0, 80), ts: new Date().toISOString() });
  const s = summarize(trip);
  trip.history.push(engine.historyEntry('budget', `Expense logged: ${trip.budget.symbol}${amt}`, `${note || 'Extra expense'}. ${Math.round(s.pctSpent)}% of budget spent.`));
  await repo.save(trip);
  return present(trip);
}

/** Refresh the live forecast and tell the user if rain/heat threatens the rest of today. */
async function checkWeather(id) {
  const trip = await load(id);
  let forecast;
  try { forecast = await getForecast(trip.city.lat, trip.city.lon); }
  catch (e) { throw httpError(503, 'The weather service could not be reached right now. You can still use the simulation buttons.'); }
  trip.weather = forecast;
  const day = trip.days[trip.currentDay];
  const assessment = assessWindow(forecast, day.date, trip.state.clockMin, 21 * 60);
  await repo.save(trip);
  let suggestion = null;
  if (assessment.available && assessment.rain) {
    suggestion = { type: 'rain', source: 'live', fromMin: assessment.rainFromHour * 60, detail: assessment.summary };
  } else if (assessment.available && assessment.heat) {
    suggestion = { type: 'heat', source: 'live', detail: assessment.summary };
  }
  return { assessment, suggestion, source: 'Live Weather Data (Open-Meteo)', trip: present(trip) };
}

async function enrichProposalPhotos(trip, proposal) {
  const ids = new Set();
  Object.values(proposal.alternatives).flat().forEach((a) => !a.photo && !a.meal && ids.add(a.placeId));
  const places = trip.pool.filter((p) => ids.has(p.id));
  if (places.length) await withTimeout(enrichPhotos(places, trip.city.name), 6000);
  const byId = Object.fromEntries(trip.pool.map((p) => [p.id, p]));
  Object.values(proposal.alternatives).flat().forEach((a) => { if (!a.photo && byId[a.placeId]?.photo) a.photo = byId[a.placeId].photo; });
  proposal.after.forEach((a) => { if (!a.photo && a.placeId && byId[a.placeId]?.photo) a.photo = byId[a.placeId].photo; });
}

function proposalFor(trip, req) {
  const day = trip.days[trip.currentDay];
  const weatherDay = trip.weather ? assessWindow(trip.weather, day.date, trip.state.clockMin, 21 * 60) : null;
  return engine.buildProposal(trip, { ...req, dayIndex: trip.currentDay }, weatherDay);
}

async function previewReplan(id, req) {
  const trip = await load(id);
  if (trip.status !== 'active') throw httpError(400, 'This trip is already finished.');
  const proposal = proposalFor(trip, req);
  await enrichProposalPhotos(trip, proposal);
  return proposal;
}

/** Re-plan days >= fromIndex for the remaining budget, avoiding places already used. */
function replanDays(trip, fromIndex, budgetLeft) {
  const dates = trip.days.map((d) => d.date);
  const used = new Set((trip.blocked || []).map(norm));
  trip.days.slice(0, fromIndex).forEach((d) => d.activities.forEach((a) => used.add(norm(a.name))));
  if (fromIndex > 0 && fromIndex - 1 === trip.currentDay) trip.days[trip.currentDay].activities.forEach((a) => used.add(norm(a.name)));
  const planned = planDays({
    dates, startIndex: fromIndex, pool: trip.pool, usedNames: [...used],
    interests: trip.input.interests, pace: trip.input.pace, travelers: trip.input.travelers,
    currency: trip.budget.currency, budgetLeft, weatherByDate: weatherMap(trip.weather, dates),
    center: { lat: trip.city.lat, lng: trip.city.lon },
  });
  planned.forEach((d) => {
    trip.days[d.index].activities = d.activities;
    attachPhotos(trip, d.activities);
  });
}

async function applyReplan(id, req) {
  const trip = await load(id);
  if (trip.status !== 'active') throw httpError(400, 'This trip is already finished.');
  const proposal = proposalFor(trip, req);
  await enrichProposalPhotos(trip, proposal);
  engine.applyProposal(trip, proposal);
  let notice = 'Updated plan saved. Your trip continues from here.';
  if (proposal.futureReplan && trip.currentDay < trip.days.length - 1) {
    const s = summarize(trip);
    const todayLeft = trip.days[trip.currentDay].activities
      .filter((a) => a.status === 'planned' || a.status === 'in_progress')
      .reduce((sum, a) => sum + a.cost + a.travelCost, 0);
    replanDays(trip, trip.currentDay + 1, s.total - s.spent - todayLeft);
    trip.history.push(engine.historyEntry('update', 'Later days re-planned for the new budget', `Remaining days now target ${trip.budget.symbol}${Math.max(0, Math.round(s.total - s.spent - todayLeft))}.`));
    notice += ' Later days were adjusted to the new budget.';
  }
  await repo.save(trip);
  return { trip: present(trip), notice };
}

async function completeDay(id, dayIndex, skipRemaining) {
  const trip = await load(id);
  if (trip.status !== 'active') throw httpError(400, 'This trip is already finished.');
  if (dayIndex !== trip.currentDay) throw httpError(400, 'Only the current day can be finished.');
  const day = trip.days[dayIndex];
  const open = day.activities.filter((a) => a.status === 'planned' || a.status === 'in_progress');
  if (open.length && !skipRemaining) {
    throw httpError(409, `${open.length} activit${open.length === 1 ? 'y is' : 'ies are'} not finished yet.`, { code: 'REMAINING', remaining: open.length });
  }
  open.forEach((a) => { a.status = a.status === 'in_progress' ? 'completed' : 'skipped'; });
  day.status = 'completed';
  day.completedAt = new Date().toISOString();
  const spentSummary = summarize(trip);
  let notice;

  if (dayIndex === trip.days.length - 1) {
    trip.status = 'completed';
    trip.history.push(engine.historyEntry('day_complete', `Day ${dayIndex + 1} completed. Trip finished!`, `Total spent ${trip.budget.symbol}${spentSummary.spent} of ${trip.budget.symbol}${trip.budget.total}.`));
    notice = 'Trip complete. Hope you had a great time!';
  } else {
    trip.currentDay = dayIndex + 1;
    trip.days[trip.currentDay].status = 'active';
    trip.state.clockMin = LIMITS.DAY_START;
    // adapt the remaining days to what actually happened: spend so far + latest forecast
    try { trip.weather = await getForecast(trip.city.lat, trip.city.lon); } catch (e) { /* keep older forecast */ }
    replanDays(trip, trip.currentDay, spentSummary.total - spentSummary.spent);
    trip.history.push(engine.historyEntry(
      'day_complete', `Day ${dayIndex + 1} completed`,
      `Spent ${trip.budget.symbol}${spentSummary.spent} so far. Day ${trip.currentDay + 1} was refreshed using your remaining budget (${trip.budget.symbol}${spentSummary.remaining}) and the latest forecast.`
    ));
    notice = `Day ${dayIndex + 1} complete. Day ${trip.currentDay + 1} has been refreshed for your remaining budget and the latest weather.`;
  }
  await repo.save(trip);
  return { trip: present(trip), notice };
}

async function getHistory(id) {
  const t = await load(id);
  return [...t.history].reverse();
}

module.exports = {
  createTrip, getTrip, listTrips, deleteTrip, setActivityStatus, addExpense, checkWeather,
  previewReplan, applyReplan, completeDay, getHistory, httpError,
};
