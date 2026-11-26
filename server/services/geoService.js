/** City search via OpenStreetMap Nominatim (free, no API key). */
const { fetchJson } = require('./http');

async function searchCities(q) {
  const query = String(q || '').trim();
  if (query.length < 2) return [];
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&accept-language=en&q=' +
    encodeURIComponent(query);
  const data = await fetchJson(url, { timeout: 10000 });
  const seen = new Set();
  return data
    .filter((r) => ['place', 'boundary'].includes(r.category || r.class))
    .filter((r) => ['city', 'town', 'village', 'municipality', 'administrative', 'suburb', 'island'].includes(r.type))
    .map((r) => {
      const a = r.address || {};
      const name = a.city || a.town || a.village || a.municipality || r.name || String(r.display_name).split(',')[0];
      return {
        name,
        displayName: r.display_name,
        lat: Number(r.lat),
        lon: Number(r.lon),
        country: a.country || '',
        countryCode: (a.country_code || '').toUpperCase(),
        state: a.state || '',
      };
    })
    .filter((c) => {
      const k = `${c.name}|${c.state}|${c.country}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return Number.isFinite(c.lat) && Number.isFinite(c.lon);
    })
    .slice(0, 6);
}

module.exports = { searchCities };
