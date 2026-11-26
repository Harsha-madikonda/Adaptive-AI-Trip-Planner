export default function WeatherChip({ weather, compact = false }) {
  if (!weather || !weather.available) {
    return <span className="chip chip-muted" title="Forecast is available for up to 16 days ahead">🌡️ Forecast unavailable</span>;
  }
  const bad = weather.rain || weather.heat;
  return (
    <span className={`chip ${bad ? 'chip-warn' : 'chip-ok'}`} title={`${weather.summary} · Live forecast from Open-Meteo`}>
      {weather.icon || '🌡️'} {weather.label}
      {weather.maxTemp != null && ` · ${weather.maxTemp}°C`}
      {!compact && weather.rain && ` · rain from ${String(weather.rainFromHour).padStart(2, '0')}:00`}
    </span>
  );
}
