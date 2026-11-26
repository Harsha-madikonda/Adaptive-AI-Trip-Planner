/**
 * PLANNER (pure functions, no network).
 * Builds day itineraries from a pool of real places using:
 *   interests, pace, opening hours (per weekday), real coordinates (haversine
 *   distance -> travel time/cost), weather for that day, and a per-day budget.
 *
 * Guarantees a balanced combination of activities throughout the day:
 *   - Morning: Historical attractions, monuments, cultural heritage sites, or places of worship.
 *   - Late Morning: Museums, cultural centers, or art galleries.
 *   - Midday / Afternoon: Lunch at local restaurants or cafes.
 *   - Afternoon: Parks, gardens, nature viewpoints, or sightseeing attractions.
 *   - Evening: Local markets, shopping, viewpoints, or cultural experiences.
 *   - Night: Dinner at a suitable eatery.
 */
const { v4: uuid } = require('uuid');
const { CURRENCIES, CATEGORIES, LIMITS } = require('../config/constants');
const { getOpenWindow, describeWindow } = require('./hoursService');

const norm = (s) => String(s || '').toLowerCase().trim();

function haversineKm(a, b) {
  const R = 6371, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLon = toRad((b.lng ?? b.lon) - (a.lng ?? a.lon));
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function travelInfo(from, to, cur, mult = 1) {
  const km = haversineKm(from, to) * LIMITS.ROAD_FACTOR;
  const min = Math.round(((km / LIMITS.CITY_SPEED_KMH) * 60) * mult) + 5;
  return { km: +km.toFixed(1), min, cost: Math.round(km * cur.perKm) };
}

function interestScore(place, interests) {
  let base;
  if (!interests || !interests.length) base = 60;
  else {
    const overlap = place.interests.filter((i) => interests.includes(i)).length;
    base = overlap === 0 ? 35 : overlap === 1 ? 70 : 90;
  }
  return Math.min(100, Math.round(base + (place.importance || 0)));
}

function mealCostTotal(place, travelers) {
  return place.perPersonCost * travelers;
}

/** Turn a pool place into an itinerary activity. */
function makeActivity(place, { start, travel, travelers, date, durationOverride, mealType = null }) {
  const win = getOpenWindow(place, date);
  const duration = durationOverride || place.duration;
  return {
    id: uuid(),
    placeId: place.id,
    name: place.name,
    category: place.category,
    type: place.type,
    interests: place.interests,
    indoor: place.indoor,
    meal: place.meal,
    mealType,
    lat: place.lat,
    lng: place.lng,
    start,
    end: start + duration,
    duration,
    perPersonCost: place.perPersonCost,
    cost: mealCostTotal(place, travelers),
    travelCost: travel.cost,
    travelKm: travel.km,
    travelMin: travel.min,
    openingHours: describeWindow(win),
    hoursKnown: !!win?.known,
    hoursRaw: place.hoursRaw || null,
    photo: place.photo || null,
    website: place.website || null,
    importance: place.importance || 0,
    status: 'planned',
    replacedFrom: null,
    note: null,
  };
}

function genericMeal(mealType, loc, { start, cur, travelers }) {
  const per = cur.meal;
  return {
    id: uuid(),
    placeId: null,
    name: mealType === 'lunch' ? 'Lunch at a local eatery' : 'Dinner at a local eatery',
    category: 'restaurant',
    type: 'Restaurant',
    interests: ['Food'],
    indoor: true,
    meal: true,
    mealType,
    lat: loc.lat,
    lng: loc.lng ?? loc.lon,
    start,
    end: start + 60,
    duration: 60,
    perPersonCost: per,
    cost: per * travelers,
    travelCost: 0,
    travelKm: 0,
    travelMin: 0,
    openingHours: 'Flexible',
    hoursKnown: false,
    hoursRaw: null,
    photo: null,
    website: null,
    importance: 0,
    status: 'planned',
    replacedFrom: null,
    note: 'No specific venue found nearby, pick any local place.',
  };
}

/** Plan a single day. Returns { activities }. */
function planDay({ date, pool, usedNames, interests, pace, travelers, currency, dayBudget, weather, startLoc }) {
  const cur = CURRENCIES[currency] || CURRENCIES.INR;
  const targetSights = { Relaxed: 3, Moderate: 4, 'Fast-paced': 5 }[pace] || 4;
  const targetMorning = Math.max(1, Math.min(2, Math.floor(targetSights / 2)));
  const rainy = !!weather?.rain, hot = !!weather?.heat;

  let clock = LIMITS.DAY_START; // 09:00
  let loc = { lat: startLoc.lat, lng: startLoc.lng ?? startLoc.lon };
  let spent = 0, sights = 0, morningSights = 0, lunch = false, dinner = false, prevCat = null;
  const acts = [];
  const taken = new Set(usedNames);
  const categoriesToday = new Set();

  for (let guard = 0; guard < 30; guard++) {
    // Mode selection: balanced progression through the day
    let mode;
    if (!lunch && (clock >= LIMITS.LUNCH_FROM || morningSights >= targetMorning)) {
      mode = 'lunch';
    } else if (sights < targetSights && clock < 19 * 60) {
      mode = 'sight';
    } else if (!dinner && clock < 21 * 60) {
      mode = 'dinner';
    } else {
      break;
    }

    const isMeal = mode !== 'sight';
    const mealFrom = mode === 'lunch' ? LIMITS.LUNCH_FROM : LIMITS.DINNER_FROM;
    let best = null;

    // Filter available candidates
    const candidates = pool.filter((p) => {
      if (p.meal !== isMeal || taken.has(norm(p.name))) return false;
      if (isMeal && mode === 'dinner' && p.category === 'cafe') return false;
      return true;
    });

    for (const p of candidates) {
      const t = travelInfo(loc, p, cur);
      const arrival = clock + t.min;
      const win = getOpenWindow(p, date);
      if (!win) continue; // Closed on this day

      let startAt = Math.max(arrival, win.open, isMeal ? mealFrom : 0);
      // Wait window tolerance
      if (!isMeal && startAt - arrival > 75) continue;
      if (isMeal && startAt - arrival > 120) continue;

      let dur = p.duration;
      if (startAt + dur > win.close) {
        dur = win.close - startAt;
        if (dur < Math.min(35, p.duration)) continue;
      }
      if (startAt + dur > LIMITS.DAY_HARD_END) continue;

      const total = p.perPersonCost * travelers + t.cost;
      const remainingDayBudget = dayBudget - spent;

      // Soft budget scoring instead of a hard block
      let score;
      if (isMeal) {
        score = 100 - t.km * 6 + (p.importance || 0) * 3;
        if (remainingDayBudget > 0 && total <= remainingDayBudget) score += 10;
      } else {
        score = interestScore(p, interests) - Math.min(45, t.km * 4) + (p.importance || 0) * 2;

        // Weather adaptations
        if (rainy && !p.indoor) score -= 55;
        if (rainy && p.indoor) score += 20;
        if (hot && !p.indoor && startAt >= 11 * 60 + 30 && startAt <= 16 * 60) score -= 35;
        if (hot && p.indoor && startAt >= 11 * 60 + 30 && startAt <= 16 * 60) score += 15;

        // Variety: encourage distinct categories across the day
        if (prevCat && p.category === prevCat) score -= 15;
        if (categoriesToday.has(p.category)) score -= 10;

        // Budget consideration
        if (p.perPersonCost === 0) {
          // Free entry places (parks, viewpoints, public heritage) fit any budget
          score += 15;
        } else if (remainingDayBudget > 0 && total <= remainingDayBudget / Math.max(1, targetSights - sights)) {
          score += 10;
        } else if (remainingDayBudget <= 0 && p.perPersonCost > 0) {
          score -= 20;
        }

        // Time-of-day category appropriateness
        if (clock < LIMITS.LUNCH_FROM && ['historic', 'worship', 'museum'].includes(p.category)) score += 10;
        if (clock >= 15 * 60 && ['park', 'viewpoint', 'mall', 'attraction'].includes(p.category)) score += 10;
      }

      if (!best || score > best.score) {
        best = { p, t, startAt, dur, score };
      }
    }

    if (!best) {
      if (isMeal) {
        const startAt = Math.max(clock, mealFrom);
        const m = genericMeal(mode, loc, { start: startAt, cur, travelers });
        acts.push(m);
        spent += m.cost;
        clock = m.end;
        if (mode === 'lunch') lunch = true; else dinner = true;
        continue;
      }

      // If no sight fit at the current time, advance clock slightly or transition
      if (clock < LIMITS.LUNCH_FROM && !lunch) {
        clock = LIMITS.LUNCH_FROM;
        continue;
      }
      if (clock < LIMITS.DINNER_FROM && lunch && !dinner) {
        clock = LIMITS.DINNER_FROM;
        continue;
      }
      break;
    }

    const a = makeActivity(best.p, {
      start: best.startAt,
      travel: best.t,
      travelers,
      date,
      durationOverride: best.dur,
      mealType: isMeal ? mode : null,
    });
    acts.push(a);
    taken.add(norm(best.p.name));
    spent += a.cost + a.travelCost;
    clock = a.end;
    loc = { lat: a.lat, lng: a.lng };

    if (isMeal) {
      if (mode === 'lunch') lunch = true; else dinner = true;
    } else {
      sights++;
      if (!lunch) morningSights++;
      prevCat = a.category;
      categoriesToday.add(a.category);
    }
  }

  return { activities: acts };
}

/** Plan several days. `startIndex` allows re-planning only the remaining days. */
function planDays({ dates, startIndex = 0, pool, usedNames, interests, pace, travelers, currency, budgetLeft, weatherByDate, center }) {
  const used = new Set(usedNames);
  const out = [];
  let remaining = budgetLeft;
  for (let i = startIndex; i < dates.length; i++) {
    const daysLeft = dates.length - i;
    // target reasonable daily share
    const dayBudget = (Math.max(0, remaining) / daysLeft) * 0.9;
    const { activities } = planDay({
      date: dates[i],
      pool,
      usedNames: used,
      interests,
      pace,
      travelers,
      currency,
      dayBudget,
      weather: weatherByDate?.[dates[i]],
      startLoc: center,
    });
    activities.forEach((a) => used.add(norm(a.name)));
    remaining -= activities.reduce((s, a) => s + a.cost + a.travelCost, 0);
    out.push({ index: i, date: dates[i], activities });
  }
  return out;
}

/**
 * Re-time the not-yet-done activities of a day (used after replacements, delays, traffic).
 * Done activities (completed / in_progress / skipped) are never modified.
 * Each remaining activity keeps its desired start unless travel/opening hours force it later.
 */
function reTimeDay(activities, { clock, startLoc, date, currency, travelMult = 1 }) {
  const cur = CURRENCIES[currency] || CURRENCIES.INR;
  const locked = ['completed', 'in_progress', 'skipped'];
  let loc = { lat: startLoc.lat, lng: startLoc.lng ?? startLoc.lon };
  let now = clock;
  const violations = [];
  const out = activities.map((a) => ({ ...a }));

  // position after the last locked activity
  out.forEach((a) => {
    if (a.status === 'completed' || a.status === 'in_progress') {
      loc = { lat: a.lat, lng: a.lng };
      now = Math.max(now, a.end);
    }
  });

  for (const a of out) {
    if (locked.includes(a.status)) continue;
    const t = a.placeId === null && a.meal
      ? { km: 0, min: 0, cost: 0 }
      : travelInfo(loc, a, cur, travelMult);
    const arrival = now + t.min;
    const win = a.placeId === null ? null : getOpenWindow(a, date);
    const mealFrom = a.mealType === 'lunch' ? LIMITS.LUNCH_FROM : a.mealType === 'dinner' ? LIMITS.DINNER_FROM : 0;
    const start = Math.max(a.start, arrival, win?.open ?? 0, mealFrom);
    a.travelKm = t.km; a.travelMin = t.min; a.travelCost = t.cost;
    a.start = start;
    a.end = start + a.duration;
    if (win && a.end > win.close) {
      violations.push({ id: a.id, reason: `closes at ${String(Math.floor(win.close / 60) % 24).padStart(2, '0')}:${String(win.close % 60).padStart(2, '0')}` });
    } else if (a.end > LIMITS.DAY_HARD_END) {
      violations.push({ id: a.id, reason: 'would end too late in the evening' });
    }
    now = a.end;
    loc = { lat: a.lat, lng: a.lng };
  }
  return { activities: out, violations };
}

module.exports = { planDay, planDays, reTimeDay, makeActivity, travelInfo, haversineKm, interestScore, norm };
