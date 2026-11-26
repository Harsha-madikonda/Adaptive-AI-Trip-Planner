/**
 * ADAPTIVE ENGINE
 * ===============
 * Pipeline:  DETECT -> IDENTIFY AFFECTED -> FIND ALTERNATIVES -> SCORE -> RE-TIME -> BUDGET CHECK -> PROPOSE
 *
 * `buildProposal()` is a PURE function: it never mutates the trip. The user
 * reviews the proposal (before vs after, scores, budget impact) and only when
 * they save it does `applyProposal()` write it into the trip. After that the
 * trip simply continues from the updated plan.
 *
 * Rules that always hold:
 *  - completed / in-progress / skipped activities are never modified
 *  - replacements must be open at arrival time, fit the remaining budget and
 *    (for weather disruptions) be indoors
 *  - every replacement carries a transparent 6-factor score (see WEIGHTS)
 *  - re-timing due to delays, traffic, or location changes allows the user to
 *    save and continue without being discarded.
 */
const { WEIGHTS, LIMITS, CURRENCIES } = require('../config/constants');
const { getOpenWindow, describeWindow } = require('./hoursService');
const { reTimeDay, travelInfo, interestScore, makeActivity, norm } = require('./planner');
const { summarize, activityTotal } = require('./budgetService');

const LOCKED = ['completed', 'in_progress', 'skipped'];

const DISRUPTIONS = {
  rain:            { label: 'Heavy Rain',       category: 'Weather',    icon: '🌧️' },
  heat:            { label: 'Extreme Heat',     category: 'Weather',    icon: '🔥' },
  place_closed:    { label: 'Place Closed',     category: 'Attraction', icon: '🚫', needsTarget: true },
  fully_booked:    { label: 'Fully Booked',     category: 'Attraction', icon: '🎟️', needsTarget: true },
  traffic:         { label: 'Heavy Traffic',    category: 'Travel',     icon: '🚦' },
  delay:           { label: 'Running Late',     category: 'User',       icon: '⏱️', needsMinutes: true },
  budget_reduced:  { label: 'Budget Reduced',   category: 'Budget',     icon: '💸', needsBudget: true },
  location_change: { label: 'Location Changed', category: 'Location',   icon: '📍', needsLocation: true },
};

const deep = (x) => JSON.parse(JSON.stringify(x));
const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function currentLocation(acts, center) {
  const done = acts.filter((a) => a.status === 'completed' || a.status === 'in_progress');
  if (!done.length) return { lat: center.lat, lng: center.lon ?? center.lng };
  const last = done.reduce((a, b) => (b.end > a.end ? b : a));
  return { lat: last.lat, lng: last.lng };
}

function usedNameSet(days, extra = []) {
  const s = new Set(extra.map(norm));
  days.forEach((d) => d.activities.forEach((a) => s.add(norm(a.name))));
  return s;
}

function plannedTotalExcluding(days, excludeId) {
  let sum = 0;
  days.forEach((d) =>
    d.activities.forEach((a) => {
      if (a.id !== excludeId && (a.status === 'planned' || a.status === 'in_progress')) sum += activityTotal(a);
    })
  );
  return sum;
}

/**
 * Score every pool place as a replacement for `affected`. Returns the top candidates.
 * Six factors, each 0-100:  preference, weather, time, budget, distance, opening hours.
 */
function rankAlternatives(ctx, affected, sim, index) {
  const { pool, trip, date, mode, clock, cur, weatherDay, maxCost, center } = ctx;
  const travelers = trip.input.travelers;
  const used = usedNameSet([{ activities: sim }, ...trip.days.filter((d) => d.index !== ctx.dayIndex)], trip.blocked || []);
  used.add(norm(affected.name));

  // where the traveler will be coming from, and when
  let prev = null;
  for (let i = index - 1; i >= 0; i--) if (sim[i].status !== 'skipped') { prev = sim[i]; break; }
  const prevLoc = prev ? { lat: prev.lat, lng: prev.lng } : currentLocation(sim, center);
  const prevEnd = Math.max(clock, prev ? prev.end : 0);
  const next = sim.slice(index + 1).find((a) => a.status === 'planned');

  const spentAndPlannedOthers = plannedTotalExcluding([{ activities: sim }, ...trip.days.filter((d) => d.index !== ctx.dayIndex)], affected.id);
  const base = summarize({ ...trip, days: [{ activities: sim.map((a) => (a.id === affected.id ? { ...a, status: 'skipped' } : a)) }, ...trip.days.filter((d) => d.index !== ctx.dayIndex)], budget: ctx.budget });
  const headroom = base.total - base.spent - spentAndPlannedOthers;
  const origTotal = activityTotal(affected);
  const mealFrom = affected.mealType === 'lunch' ? LIMITS.LUNCH_FROM : affected.mealType === 'dinner' ? LIMITS.DINNER_FROM : 0;

  const out = [];
  for (const p of pool) {
    if (p.meal !== !!affected.meal || used.has(norm(p.name))) continue;
    if ((mode === 'rain' || mode === 'heat') && !p.indoor) continue;
    const t = travelInfo(prevLoc, p, cur, ctx.travelMult);
    const win = getOpenWindow(p, date);
    if (!win) continue;
    const arrival = prevEnd + t.min;
    const startAt = Math.max(arrival, win.open, affected.start, mealFrom);
    let dur = p.duration;
    if (startAt + dur > win.close) {
      dur = win.close - startAt;
      if (dur < Math.min(40, p.duration)) continue;
    }
    if (startAt + dur > LIMITS.DAY_HARD_END) continue;
    const cost = p.perPersonCost * travelers + t.cost;
    if (cost > headroom && headroom > 0) continue;
    if (maxCost != null && cost > maxCost) continue;

    const endAt = startAt + dur;
    const scores = {
      preference: interestScore(p, trip.input.interests),
      weather:
        mode === 'rain' ? (p.indoor ? 100 : 10)
        : mode === 'heat' ? (p.indoor ? 100 : 30)
        : weatherDay?.rain && !p.indoor ? 30
        : p.indoor ? 80 : 90,
      time: (() => {
        if (!next) return endAt <= LIMITS.DAY_PLAN_END ? 100 : 60;
        const slack = next.start - (endAt + travelInfo(p, next, cur).min);
        return slack >= 0 ? 100 : slack >= -30 ? 70 : slack >= -60 ? 45 : 20;
      })(),
      budget: cost <= origTotal ? 100 : Math.max(40, Math.round(90 - ((cost - origTotal) / Math.max(origTotal, 1)) * 30)),
      distance: t.km <= 2 ? 100 : t.km <= 5 ? 90 : t.km <= 8 ? 75 : t.km <= 15 ? 55 : 35,
      hours: dur === p.duration ? 100 : 70,
    };
    scores.final = Math.round(
      scores.preference * WEIGHTS.preference +
      scores.weather * WEIGHTS.weather +
      scores.time * WEIGHTS.time +
      scores.budget * WEIGHTS.budget +
      scores.distance * WEIGHTS.distance +
      scores.hours * WEIGHTS.hours
    );
    out.push({
      placeId: p.id, name: p.name, category: p.category, type: p.type, indoor: p.indoor, meal: p.meal,
      lat: p.lat, lng: p.lng, photo: p.photo || null, website: p.website || null,
      cost, perPersonCost: p.perPersonCost, travelKm: t.km, travelMin: t.min, travelCost: t.cost,
      duration: dur, startAt, openingHours: describeWindow(win), scores,
      _t: t,
    });
  }
  out.sort((a, b) => b.scores.final - a.scores.final);
  return out.slice(0, 5);
}

function replaceWith(ctx, sim, index, alt, why) {
  const original = sim[index];
  const place = ctx.pool.find((p) => p.id === alt.placeId);
  const act = makeActivity(place, {
    start: alt.startAt,
    travel: alt._t,
    travelers: ctx.trip.input.travelers,
    date: ctx.date,
    durationOverride: alt.duration,
    mealType: original.mealType,
  });
  act.replacedFrom = { id: original.id, name: original.name, reason: why };
  act.note = `Replaced "${original.name}": ${why}`;
  act.score = alt.scores.final;
  sim[index] = act;
  return act;
}

function affectedFor(type, disruption, sim, ctx) {
  const remaining = sim.filter((a) => a.status === 'planned');
  switch (type) {
    case 'rain': {
      const from = disruption.fromMin ?? ctx.clock;
      return remaining.filter((a) => !a.indoor && a.end > from).map((a) => ({ id: a.id, reason: 'Outdoor activity is unsuitable during heavy rain.' }));
    }
    case 'heat':
      return remaining.filter((a) => !a.indoor && a.start >= 11 * 60 && a.start <= 16.5 * 60)
        .map((a) => ({ id: a.id, reason: 'Long outdoor exposure in the midday heat is unsafe.' }));
    case 'place_closed':
    case 'fully_booked': {
      const t = remaining.find((a) => a.id === disruption.targetActivityId);
      if (!t) return [];
      return [{ id: t.id, reason: type === 'place_closed' ? 'The venue is closed.' : 'The venue has no available slots.' }];
    }
    case 'delay':
    case 'traffic':
    case 'location_change': {
      const rt = reTimeDay(sim, { clock: ctx.clock, startLoc: ctx.startLoc, date: ctx.date, currency: ctx.trip.budget.currency, travelMult: ctx.travelMult });
      return rt.violations.map((v) => ({
        id: v.id,
        reason: type === 'location_change'
          ? `From your new location, this stop ${v.reason}.`
          : `With the ${type === 'delay' ? 'delay' : 'traffic'} this stop ${v.reason}.`,
      }));
    }
    case 'budget_reduced': {
      const sum = summarize({ ...ctx.trip, days: [{ activities: sim }, ...ctx.trip.days.filter((d) => d.index !== ctx.dayIndex)], budget: ctx.budget });
      const excess = sum.projected - ctx.budget.total;
      if (excess <= 0) return [];
      const todayPlanned = remaining.reduce((s, a) => s + activityTotal(a), 0);
      const allPlanned = Math.max(1, sum.planned);
      let needToday = Math.ceil(excess * (todayPlanned / allPlanned));
      const picks = [];
      for (const a of [...remaining].sort((x, y) => activityTotal(y) - activityTotal(x))) {
        if (needToday <= 0) break;
        picks.push({ id: a.id, reason: 'The budget was reduced and this is one of the most expensive remaining stops.' });
        needToday -= activityTotal(a) * 0.6;
      }
      return picks;
    }
    default:
      return [];
  }
}

/**
 * Build a re-planning proposal. Pure: does not modify `trip`.
 * @param trip   full trip document (with .pool)
 * @param req    { dayIndex, disruption:{type, minutes?, targetActivityId?, newBudget?, newLocation?, source?, detail?, fromMin?}, choices:{[affectedId]: placeId|null} }
 * @param weatherDay  optional weather assessment for the day (from weatherService.assessWindow)
 */
function buildProposal(trip, req, weatherDay = null) {
  const { dayIndex, choices = {} } = req;
  let disruption = req.disruption;
  const meta = DISRUPTIONS[disruption.type];
  if (!meta) throw Object.assign(new Error('Unknown disruption type'), { status: 400 });
  if (dayIndex !== trip.currentDay) throw Object.assign(new Error('You can only re-plan the current day.'), { status: 400 });
  if (meta.needsTarget && !disruption.targetActivityId) throw Object.assign(new Error('Pick the activity that is affected.'), { status: 400 });

  const day = trip.days[dayIndex];
  const cur = CURRENCIES[trip.budget.currency] || CURRENCIES.INR;
  const budget = { ...trip.budget };
  let clock = trip.state.clockMin;
  let travelMult = 1;
  let futureReplan = false;

  if (disruption.type === 'delay') {
    const m = Math.max(5, Math.min(240, Number(disruption.minutes) || 30));
    clock += m;
    disruption = { ...disruption, minutes: m };
  }
  if (disruption.type === 'traffic') travelMult = 1.8;
  if (disruption.type === 'budget_reduced') {
    const nb = Number(disruption.newBudget);
    if (!(nb > 0)) throw Object.assign(new Error('Enter the new total budget.'), { status: 400 });
    budget.total = nb;
    futureReplan = true;
  }
  if (disruption.type === 'location_change') {
    if (!disruption.newLocation || typeof Number(disruption.newLocation.lat) !== 'number' || typeof Number(disruption.newLocation.lng) !== 'number') {
      throw Object.assign(new Error('Please select your new location coordinates.'), { status: 400 });
    }
  }

  const before = deep(day.activities);
  const sim = deep(day.activities);
  sim.forEach((a) => { if (a.status === 'in_progress') clock = Math.max(clock, a.end); });
  const center = trip.city;
  const startLoc = disruption.type === 'location_change' && disruption.newLocation
    ? { lat: Number(disruption.newLocation.lat), lng: Number(disruption.newLocation.lng) }
    : currentLocation(sim, center);
  const mode = disruption.type === 'rain' ? 'rain' : disruption.type === 'heat' ? 'heat' : 'general';
  const ctx = { trip, pool: trip.pool, date: day.date, dayIndex, clock, cur, travelMult, weatherDay, budget, center, startLoc, mode };

  const affected = affectedFor(disruption.type, disruption, sim, ctx);
  const affectedInfo = affected.map((x) => {
    const a = sim.find((s) => s.id === x.id);
    return { id: a.id, name: a.name, reason: x.reason, start: a.start, end: a.end, category: a.category };
  });

  const alternatives = {};
  const chosen = {};
  const changes = [];
  const warnings = [];

  const budgetMaxCost = (a) => (disruption.type === 'budget_reduced' ? Math.round(activityTotal(a) * 0.6) : null);

  // --- replace each affected activity, in time order ---
  for (const x of affected) {
    const index = sim.findIndex((s) => s.id === x.id);
    if (index < 0) continue;
    const original = sim[index];
    const alts = rankAlternatives({ ...ctx, maxCost: budgetMaxCost(original) }, original, sim, index);
    alternatives[original.id] = alts.map(({ _t, ...rest }) => rest);
    const wanted = Object.prototype.hasOwnProperty.call(choices, original.id) ? choices[original.id] : undefined;
    const pick = wanted === null ? null : alts.find((a) => a.placeId === wanted) || alts[0] || null;
    if (pick) {
      replaceWith(ctx, sim, index, pick, x.reason);
      chosen[original.id] = pick.placeId;
      changes.push({ type: 'replaced', fromId: original.id, fromName: original.name, toName: pick.name, score: pick.scores.final, reason: x.reason });
    } else {
      sim.splice(index, 1);
      chosen[original.id] = null;
      changes.push({ type: 'dropped', fromId: original.id, fromName: original.name, reason: x.reason });
      warnings.push({ level: 'info', message: `No suitable replacement was found for "${original.name}", so it was removed from today's plan.` });
    }
  }

  // --- re-time the remainder; resolve anything that no longer fits ---
  let timed = reTimeDay(sim, { clock, startLoc, date: day.date, currency: trip.budget.currency, travelMult });
  for (let round = 0; round < 4 && timed.violations.length; round++) {
    for (const v of timed.violations) {
      const index = timed.activities.findIndex((s) => s.id === v.id);
      if (index < 0) continue;
      const act = timed.activities[index];
      if (!act.replacedFrom) {
        const alts = rankAlternatives({ ...ctx, maxCost: null }, act, timed.activities, index);
        if (alts[0]) {
          alternatives[act.id] = alts.map(({ _t, ...rest }) => rest);
          chosen[act.id] = alts[0].placeId;
          replaceWith(ctx, timed.activities, index, alts[0], `With the schedule change this stop ${v.reason}.`);
          changes.push({ type: 'replaced', fromId: act.id, fromName: act.name, toName: alts[0].name, score: alts[0].scores.final, reason: `This stop ${v.reason}.` });
          continue;
        }
      }
      timed.activities.splice(index, 1);
      changes.push({ type: 'dropped', fromId: act.id, fromName: act.name, reason: `Could not fit: ${v.reason}.` });
      warnings.push({ level: 'info', message: `"${act.name}" no longer fits today's schedule and was removed.` });
    }
    timed = reTimeDay(timed.activities, { clock, startLoc, date: day.date, currency: trip.budget.currency, travelMult });
  }
  const after = timed.activities;

  // --- activities whose time or route moved ---
  const shifted = [];
  after.forEach((a) => {
    if (a.replacedFrom) return;
    const b = before.find((x) => x.id === a.id);
    if (b && (b.start !== a.start || b.travelKm !== a.travelKm) && a.status === 'planned') {
      shifted.push({ id: a.id, name: a.name, from: fmt(b.start), to: fmt(a.start), travelKm: a.travelKm });
    }
  });

  // --- budget impact ---
  const otherDays = trip.days.filter((d) => d.index !== dayIndex);
  const budgetBefore = summarize(trip);
  const budgetAfter = summarize({ ...trip, budget, days: [...otherDays, { ...day, activities: after }].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)) });
  if (budgetAfter.projected > budget.total) {
    warnings.push({ level: 'danger', message: `This plan is projected to exceed your budget by ${budget.symbol}${Math.round(budgetAfter.projected - budget.total)}.` });
  } else if (budgetAfter.pctProjected >= 80) {
    warnings.push({ level: 'warning', message: `After this change the plan uses ${Math.round(budgetAfter.pctProjected)}% of your budget.` });
  }
  if (disruption.type === 'budget_reduced' && futureReplan) {
    warnings.push({ level: 'info', message: 'Later days will be re-planned automatically for the new budget when you save.' });
  }

  // Meaningful impact check: true only when neither activities, schedule timing, nor location changed
  const hasScheduleChange = shifted.length > 0;
  const hasReplacements = affected.length > 0 || changes.length > 0;
  const isLocationChange = disruption.type === 'location_change';
  const noImpact = !hasReplacements && !hasScheduleChange && !futureReplan && !isLocationChange;

  const impactSummary = noImpact
    ? disruption.type === 'rain' || disruption.type === 'heat'
      ? 'None of your remaining activities are affected: they are all indoors or already finished.'
      : disruption.type === 'budget_reduced'
        ? 'The remaining plan still fits the new budget.'
        : 'Your remaining plan still works with this change.'
    : hasReplacements
      ? `${affected.length} remaining ${affected.length === 1 ? 'activity is' : 'activities are'} affected.`
      : hasScheduleChange
        ? `Schedule re-timed for ${shifted.length} remaining ${shifted.length === 1 ? 'activity' : 'activities'} (${meta.label}).`
        : isLocationChange
          ? `Route recalculated from your new location (${disruption.newLocation?.name || 'New position'}).`
          : 'Plan adjusted.';

  return {
    dayIndex,
    date: day.date,
    disruption: { ...disruption, label: meta.label, category: meta.category, icon: meta.icon },
    noImpact,
    impactSummary,
    affected: affectedInfo,
    alternatives,
    chosen,
    changes,
    shifted,
    before,
    after,
    budgetBefore,
    budgetAfter,
    warnings,
    state: { clockMin: clock },
    newBudgetTotal: disruption.type === 'budget_reduced' ? budget.total : null,
    futureReplan,
    weights: WEIGHTS,
  };
}

function historyEntry(stage, title, detail = '') {
  return { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, ts: new Date().toISOString(), stage, title, detail };
}

/** Write an accepted proposal into the trip (mutates `trip`). */
function applyProposal(trip, proposal) {
  const { disruption } = proposal;
  const sourceLabel = disruption.source === 'live'
    ? 'Live Weather Data'
    : disruption.source === 'user'
      ? 'Reported by traveler'
      : 'Demonstration Simulation';

  const h = trip.history;
  h.push(historyEntry('detection', `${disruption.label} detected (${sourceLabel})`, disruption.detail || ''));
  if (proposal.noImpact) {
    h.push(historyEntry('analysis', 'No remaining activity affected', proposal.impactSummary));
  } else {
    if (proposal.affected.length) {
      h.push(historyEntry('analysis', `${proposal.affected.length} activity affected`, proposal.affected.map((a) => `${a.name}: ${a.reason}`).join(' | ')));
    } else if (proposal.shifted.length) {
      h.push(historyEntry('analysis', 'Schedule re-timed', proposal.impactSummary));
    } else if (disruption.type === 'location_change') {
      h.push(historyEntry('analysis', 'Location update applied', proposal.impactSummary));
    }

    Object.entries(proposal.alternatives).forEach(([id, alts]) => {
      const orig = proposal.affected.find((a) => a.id === id) || proposal.changes.find((c) => c.fromId === id);
      h.push(historyEntry('alternatives', `${alts.length} alternatives scored for ${orig?.name || orig?.fromName || 'a stop'}`, alts.slice(0, 3).map((a) => `${a.name} (${a.scores.final})`).join(', ')));
    });
    proposal.changes.forEach((c) =>
      h.push(
        c.type === 'replaced'
          ? historyEntry('selection', `${c.fromName} replaced with ${c.toName}`, `Score ${c.score}/100. ${c.reason}`)
          : historyEntry('selection', `${c.fromName} removed`, c.reason)
      )
    );
  }
  trip.days[proposal.dayIndex].activities = proposal.after;
  trip.state.clockMin = proposal.state.clockMin;
  if (proposal.newBudgetTotal) trip.budget.total = proposal.newBudgetTotal;
  if (['place_closed', 'fully_booked'].includes(disruption.type)) {
    trip.blocked = trip.blocked || [];
    proposal.changes.forEach((c) => trip.blocked.push(c.fromName));
  }
  h.push(historyEntry('saved', `Updated plan for Day ${proposal.dayIndex + 1} saved`, 'You approved the changes. Your trip continues from the updated plan.'));
  return trip;
}

module.exports = { DISRUPTIONS, buildProposal, applyProposal, historyEntry, currentLocation };
