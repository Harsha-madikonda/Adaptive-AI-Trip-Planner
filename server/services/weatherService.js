/**
 * Live forecast from Open-Meteo (free, no key).
 * Stored compactly per date so we can answer "will it rain between 15:00 and
 * 21:00 on this trip day?" for the adaptive engine.
 */
const { fetchJson } = require('./http');

const WMO = [
  [[0], 'Clear sky', '☀️', false],
  [[1, 2], 'Partly cloudy', '⛅', false],
  [[3], 'Overcast', '☁️', false],
  [[45, 48], 'Fog', '🌫️', false],
  [[51, 53, 55, 56, 57], 'Drizzle', '🌦️', true],
  [[61, 63, 65, 66, 67], 'Rain', '🌧️', true],
  [[71, 73, 75, 77, 85, 86], 'Snow', '❄️', true],
  [[80, 81, 82], 'Rain showers', '🌧️', true],
  [[95, 96, 99], 'Thunderstorm', '⛈️', true],
];

function describe(code) {
  for (const [codes, label, icon, wet] of WMO) if (codes.includes(code)) return { label, icon, wet };
  return { label: 'Unknown', icon: '🌡️', wet: false };
}

async function getForecast(lat, lon) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code' +
    '&timezone=auto&forecast_days=16';
  const j = await fetchJson(url, { timeout: 12000 });
  if (!j?.hourly?.time || !j?.daily?.time) throw new Error('Unexpected Open-Meteo response');

  const hourly = {};
  j.hourly.time.forEach((ts, i) => {
    const [date, hhmm] = ts.split('T');
    const hour = Number(hhmm.slice(0, 2));
    hourly[date] = hourly[date] || { t: Array(24).fill(null), p: Array(24).fill(null), r: Array(24).fill(null), c: Array(24).fill(null) };
    hourly[date].t[hour] = j.hourly.temperature_2m[i];
    hourly[date].p[hour] = j.hourly.precipitation_probability?.[i] ?? null;
    hourly[date].r[hour] = j.hourly.precipitation?.[i] ?? null;
    hourly[date].c[hour] = j.hourly.weather_code?.[i] ?? null;
  });

  const daily = j.daily.time.map((date, i) => {
    const d = describe(j.daily.weather_code[i]);
    return {
      date,
      tmax: j.daily.temperature_2m_max[i],
      tmin: j.daily.temperature_2m_min[i],
      precipSum: j.daily.precipitation_sum[i],
      probMax: j.daily.precipitation_probability_max[i],
      code: j.daily.weather_code[i],
      label: d.label,
      icon: d.icon,
    };
  });

  return { source: 'Open-Meteo', fetchedAt: new Date().toISOString(), timezone: j.timezone, daily, hourly };
}

/** Assess a time window of one day. fromMin/toMin are minutes since midnight. */
function assessWindow(forecast, date, fromMin = 9 * 60, toMin = 21 * 60) {
  const h = forecast?.hourly?.[date];
  if (!h) return { available: false };
  const from = Math.max(0, Math.floor(fromMin / 60));
  const to = Math.min(23, Math.ceil(toMin / 60));
  let maxProb = 0, maxTemp = -99, rainFromHour = null, maxPrecip = 0;
  for (let hr = from; hr <= to; hr++) {
    const p = h.p[hr] ?? 0, r = h.r[hr] ?? 0, t = h.t[hr];
    maxProb = Math.max(maxProb, p);
    maxPrecip = Math.max(maxPrecip, r);
    if (t != null) maxTemp = Math.max(maxTemp, t);
    if (rainFromHour == null && (p >= 60 || r >= 1)) rainFromHour = hr;
  }
  const rain = rainFromHour != null;
  const heat = maxTemp >= 38;
  const day = forecast.daily.find((d) => d.date === date);
  return {
    available: true,
    rain,
    rainFromHour,
    heat,
    maxProb,
    maxPrecip,
    maxTemp: maxTemp === -99 ? null : Math.round(maxTemp),
    label: day?.label,
    icon: day?.icon,
    summary: rain
      ? `Rain likely from ${String(rainFromHour).padStart(2, '0')}:00 (up to ${maxProb}% chance, ${maxPrecip.toFixed(1)} mm/h)`
      : heat
        ? `Very hot (up to ${Math.round(maxTemp)}°C)`
        : `${day?.label || 'Fine'}${maxTemp !== -99 ? `, up to ${Math.round(maxTemp)}°C` : ''}`,
  };
}

module.exports = { getForecast, assessWindow, describe };
