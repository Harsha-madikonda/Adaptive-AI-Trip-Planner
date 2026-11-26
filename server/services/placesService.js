/**
 * REAL PLACES from OpenStreetMap via the Overpass API (free, no key).
 * Two queries: sights (attractions, museums, parks, historic sites, malls...)
 * and food (restaurants, cafés). Results are classified, de-duplicated and
 * ranked by an "importance" heuristic (Wikipedia/Wikidata tags, website, ...).
 * Includes resilient multi-mirror support, query optimization, in-memory caching,
 * and graceful fallback to verified curated destination data if Overpass is down.
 */
const fs = require('fs');
const path = require('path');
const { fetchJson } = require('./http');
const { CATEGORIES, CURRENCIES } = require('../config/constants');
const { getFallbackPlaces } = require('../data/samplePlaces');

// High-speed, public Overpass API mirrors
const ENDPOINTS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

// In-memory + disk cache to prevent repeated redundant calls
const CACHE_FILE = path.join(__dirname, '..', 'data', 'placesCache.json');
const placeCache = new Map();

function loadDiskCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const data = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      for (const [k, v] of Object.entries(data)) {
        placeCache.set(k, v);
      }
    }
  } catch {}
}
loadDiskCache();

function saveDiskCache() {
  try {
    const obj = Object.fromEntries(placeCache);
    fs.writeFileSync(CACHE_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch {}
}

function sightsQuery(lat, lon, r) {
  // Use `nw` (nodes & ways with center) instead of `nwr` (avoids massive relation-geometry stalls)
  return `[out:json][timeout:20];(
  nw["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"]["name"](around:${r},${lat},${lon});
  nw["historic"~"^(monument|castle|fort|memorial|ruins|archaeological_site|palace|temple|tomb|city_gate|manor)$"]["name"](around:${r},${lat},${lon});
  nw["leisure"~"^(park|garden|nature_reserve)$"]["name"](around:${r},${lat},${lon});
  nw["amenity"="place_of_worship"]["name"]["wikidata"](around:${r},${lat},${lon});
  nw["shop"="mall"]["name"](around:${r},${lat},${lon});
);out center tags 300;`;
}

function foodQuery(lat, lon, r) {
  return `[out:json][timeout:20];(
  nw["amenity"~"^(restaurant|cafe)$"]["name"](around:${r},${lat},${lon});
);out center tags 200;`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function overpass(query) {
  let lastErr;
  for (let i = 0; i < ENDPOINTS.length; i++) {
    const endpoint = ENDPOINTS[i];
    try {
      const data = await fetchJson(endpoint, {
        method: 'POST',
        body: new URLSearchParams({ data: query }).toString(),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 22000,
      });
      if (data && Array.isArray(data.elements) && data.elements.length > 0) {
        return data.elements;
      }
    } catch (e) {
      lastErr = e;
      // Brief pause before trying the next mirror
      if (i < ENDPOINTS.length - 1) {
        await sleep(350);
      }
    }
  }
  throw lastErr || new Error('All Overpass API mirrors were unreachable or timed out');
}

function classify(t) {
  switch (t.tourism) {
    case 'museum': return 'museum';
    case 'gallery': return 'gallery';
    case 'viewpoint': return 'viewpoint';
    case 'zoo': return 'zoo';
    case 'theme_park': return 'themepark';
    case 'aquarium': return 'aquarium';
    case 'attraction': return 'attraction';
    default:
  }
  if (t.historic) return 'historic';
  if (['park', 'garden', 'nature_reserve'].includes(t.leisure)) return 'park';
  if (t.amenity === 'place_of_worship') return 'worship';
  if (t.shop === 'mall') return 'mall';
  if (t.amenity === 'restaurant') return 'restaurant';
  if (t.amenity === 'cafe') return 'cafe';
  return null;
}

function importance(t, category) {
  let s = 0;
  if (t.wikipedia) s += 3;
  if (t.wikidata) s += 2;
  if (['museum', 'attraction', 'historic', 'themepark', 'zoo'].includes(category)) s += 1.5;
  if (t.website || t['contact:website']) s += 1;
  if (t.opening_hours) s += 0.5;
  if (t.image || t.wikimedia_commons) s += 1;
  if (t.cuisine) s += 0.5;
  if (t.stars || t['diet:vegetarian']) s += 0.3;
  return Math.min(10, s);
}

function toPlace(el) {
  const t = el.tags || {};
  const category = classify(t);
  const name = (t['name:en'] || t.name || '').trim();
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (!category || !name || lat == null || lon == null) return null;
  const cat = CATEGORIES[category];
  return {
    id: `osm-${el.type}-${el.id}`,
    name,
    category,
    type: cat.label,
    interests: cat.interests,
    indoor: cat.indoor,
    meal: !!cat.meal,
    lat,
    lng: lon,
    hoursRaw: t.opening_hours || null,
    feeTag: t.fee || null,
    wikipedia: t.wikipedia || null,
    website: t.website || t['contact:website'] || null,
    cuisine: t.cuisine || null,
    importance: importance(t, category),
    photo: null,
  };
}

/** Attach estimated per-person cost + duration for a currency. */
function finalizePlace(p, currency) {
  const cur = CURRENCIES[currency] || CURRENCIES.INR;
  const cat = CATEGORIES[p.category] || CATEGORIES.attraction;
  let perPerson;
  if (cat.meal) perPerson = cur.meal * cat.mealCost;
  else if (p.feeTag === 'no') perPerson = 0;
  else if (p.feeTag === 'yes' && cat.fee === 0) perPerson = cur.entry * 0.5;
  else perPerson = cur.entry * cat.fee;
  return { ...p, perPersonCost: Math.round(perPerson), duration: cat.duration };
}

function dedupe(list) {
  const best = new Map();
  for (const p of list) {
    const k = p.name.toLowerCase();
    if (!best.has(k) || best.get(k).importance < p.importance) best.set(k, p);
  }
  return [...best.values()];
}

function getCacheKey(city, currency) {
  const latR = Number(city.lat).toFixed(2);
  const lonR = Number(city.lon).toFixed(2);
  const name = String(city.name || '').toLowerCase().trim();
  return `${name}_${latR}_${lonR}_${currency}`;
}

async function fetchPlaces(city, currency) {
  const cacheKey = getCacheKey(city, currency);
  if (placeCache.has(cacheKey)) {
    const cached = placeCache.get(cacheKey);
    if (cached.places && cached.places.length >= 10) {
      return {
        places: cached.places,
        source: 'OpenStreetMap (Cached)',
      };
    }
  }

  let radius = 8000;
  let sights = [];
  let overpassError = null;

  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const els = await overpass(sightsQuery(city.lat, city.lon, radius));
      sights = dedupe(els.map(toPlace).filter(Boolean).filter((p) => !p.meal));
      if (sights.length >= 15) break;
      radius = 16000;
    }
  } catch (err) {
    overpassError = err;
    sights = [];
  }

  // If live query succeeded with enough places
  if (sights.length >= 5) {
    let food = [];
    try {
      const foodEls = await overpass(foodQuery(city.lat, city.lon, Math.min(radius, 10000)));
      food = dedupe(foodEls.map(toPlace).filter(Boolean).filter((p) => p.meal));
    } catch {
      food = []; // planner falls back to generic meal stops
    }
    sights.sort((a, b) => b.importance - a.importance);
    food.sort((a, b) => b.importance - a.importance);

    const result = {
      places: [...sights.slice(0, 90), ...food.slice(0, 60)].map((p) => finalizePlace(p, currency)),
      source: 'OpenStreetMap (Overpass API)',
    };
    placeCache.set(cacheKey, result);
    saveDiskCache();
    return result;
  }

  // Graceful fallback to verified curated destination data
  const fallback = getFallbackPlaces(city, currency);
  if (fallback && fallback.places.length >= 5) {
    const fallbackResult = {
      places: fallback.places,
      source: `Curated dataset (offline fallback for ${fallback.name})`,
      warning: overpassError ? `Live OpenStreetMap service unavailable (${overpassError.message}); loaded verified destination places.` : null,
    };
    placeCache.set(cacheKey, fallbackResult);
    saveDiskCache();
    return fallbackResult;
  }

  throw new Error(`Could not load places for ${city.name} from OpenStreetMap (${overpassError?.message || 'insufficient places'}).`);
}

module.exports = { fetchPlaces, finalizePlace, classify, toPlace, placeCache };
