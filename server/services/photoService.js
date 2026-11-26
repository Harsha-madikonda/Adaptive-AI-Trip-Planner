/**
 * Place photos from Wikipedia / Wikimedia (free, no key).
 * 1) use the OSM `wikipedia` tag if present, 2) otherwise search Wikipedia
 * for "<name> <city>" and accept the hit only if its title overlaps the name.
 * Restaurants/cafés are skipped (the UI shows a category placeholder instead).
 */
const { fetchJson } = require('./http');

const cache = new Map(); // key -> {url, source} | null

function tokens(s) {
  return String(s || '').toLowerCase().split(/[^a-z0-9\u00c0-\u024f]+/).filter((w) => w.length > 3);
}
function titleMatches(title, name) {
  const t = String(title || '').toLowerCase();
  return tokens(name).some((w) => t.includes(w));
}

async function summaryThumb(lang, title) {
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`;
  const j = await fetchJson(url, { timeout: 4000 });
  if (j.type === 'disambiguation') return null;
  return j.thumbnail?.source ? { url: j.thumbnail.source, source: 'Wikipedia' } : null;
}

async function searchThumb(name, city) {
  const url =
    'https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=1&prop=pageimages&piprop=thumbnail&pithumbsize=640&origin=*&gsrsearch=' +
    encodeURIComponent(`${name} ${city}`);
  const j = await fetchJson(url, { timeout: 4000 });
  const pages = j?.query?.pages ? Object.values(j.query.pages) : [];
  const hit = pages[0];
  if (hit?.thumbnail?.source && titleMatches(hit.title, name)) {
    return { url: hit.thumbnail.source, source: 'Wikipedia' };
  }
  return null;
}

async function getPhoto(place, cityName) {
  if (place.meal) return null;
  if (place.photo) return place.photo;
  if (cache.has(place.id)) return cache.get(place.id);
  let photo = null;
  try {
    if (place.wikipedia) {
      const m = String(place.wikipedia).match(/^([a-z\-]{2,8}):(.+)$/i);
      photo = m ? await summaryThumb(m[1], m[2]) : await summaryThumb('en', place.wikipedia);
    }
    if (!photo) photo = await searchThumb(place.name, cityName);
  } catch (e) {
    photo = null;
  }
  cache.set(place.id, photo);
  return photo;
}

/** Fetch photos for many places with limited concurrency; mutates `place.photo`. */
async function enrichPhotos(places, cityName, concurrency = 5) {
  const queue = places.filter((p) => !p.meal && !p.photo);
  let found = 0;
  async function worker() {
    while (queue.length) {
      const p = queue.shift();
      const ph = await getPhoto(p, cityName);
      if (ph) {
        p.photo = ph;
        found++;
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return found;
}

module.exports = { getPhoto, enrichPhotos };
