/** Stubs ONLY the external internet services (Nominatim, Overpass, Open-Meteo, Wikipedia). */
const realFetch = global.fetch;
const today = new Date().toISOString().slice(0, 10);
const state = { rain: false };

// ---------- stubbed internet ----------
const CENTER = { lat: 48.8566, lon: 2.3522 };
const SIGHT_KINDS = [
  { tourism: 'museum' }, { historic: 'monument' }, { leisure: 'park' }, { tourism: 'attraction' },
  { tourism: 'viewpoint' }, { shop: 'mall' }, { tourism: 'gallery' }, { historic: 'castle' },
];
const HOURS = ['24/7', 'Mo-Su 09:00-18:00', null, 'Mo-Sa 10:00-17:00; Su off', 'Mo-Su 08:00-20:00'];
function overpassElements(isFood) {
  const out = [];
  const n = isFood ? 24 : 48;
  for (let i = 0; i < n; i++) {
    const tags = isFood
      ? { amenity: i % 4 === 0 ? 'cafe' : 'restaurant', name: `Eatery ${i}`, opening_hours: 'Mo-Su 08:00-23:00' }
      : { ...SIGHT_KINDS[i % SIGHT_KINDS.length], name: `Sight ${i}`, wikidata: i % 2 ? 'Q1' : undefined, opening_hours: HOURS[i % HOURS.length] || undefined };
    Object.keys(tags).forEach((k) => tags[k] === undefined && delete tags[k]);
    out.push({ type: 'node', id: 1000 + i + (isFood ? 500 : 0), lat: CENTER.lat + ((i * 37) % 17) * 0.004 - 0.03, lon: CENTER.lon + ((i * 53) % 19) * 0.004 - 0.035, tags });
  }
  return out;
}
function forecastBody() {
  const time = [], temp = [], prob = [], precip = [], code = [];
  const dtime = [], dmax = [], dmin = [], dsum = [], dprob = [], dcode = [];
  for (let d = 0; d < 16; d++) {
    const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + d);
    const ds = date.toISOString().slice(0, 10);
    dtime.push(ds); dmax.push(31); dmin.push(22); dsum.push(0); dprob.push(10); dcode.push(1);
    for (let h = 0; h < 24; h++) {
      const wet = state.rain && d === 0 && h >= 12;
      time.push(`${ds}T${String(h).padStart(2, '0')}:00`);
      temp.push(30); prob.push(wet ? 85 : 5); precip.push(wet ? 3.2 : 0); code.push(wet ? 65 : 1);
    }
  }
  return {
    timezone: 'Europe/Paris',
    hourly: { time, temperature_2m: temp, precipitation_probability: prob, precipitation: precip, weather_code: code },
    daily: { time: dtime, temperature_2m_max: dmax, temperature_2m_min: dmin, precipitation_sum: dsum, precipitation_probability_max: dprob, weather_code: dcode },
  };
}
const json = (body) => ({ ok: true, status: 200, json: async () => body });

global.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('http://127.0.0.1')) return realFetch(url, opts);
  if (u.includes('nominatim')) return json([{ category: 'place', type: 'city', lat: String(CENTER.lat), lon: String(CENTER.lon), display_name: 'Parisia, Testland', address: { city: 'Parisia', country: 'Testland', country_code: 'tl' } }]);
  if (u.includes('overpass')) return json({ elements: overpassElements(String(opts.body).includes('restaurant')) });
  if (u.includes('open-meteo')) return json(forecastBody());
  if (u.includes('wikipedia')) {
    if (u.includes('rest_v1')) return json({ type: 'standard', thumbnail: { source: 'https://upload.test/photo.jpg' } });
    return json({ query: { pages: { 1: { title: 'Sight', thumbnail: { source: 'https://upload.test/photo.jpg' } } } } });
  }
  throw new Error(`Unexpected fetch in test: ${u}`);
};


module.exports = { state, realFetch, today };
