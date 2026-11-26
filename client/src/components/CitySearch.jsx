import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

export default function CitySearch({ value, onSelect }) {
  const [text, setText] = useState(value?.name || '');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef(null);
  const lastQuery = useRef('');

  useEffect(() => {
    if (value && text === value.name) return; // a city was just picked
    clearTimeout(timer.current);
    if (text.trim().length < 2) { setResults([]); return; }
    timer.current = setTimeout(async () => {
      lastQuery.current = text;
      setBusy(true); setError('');
      try {
        const { results: r } = await api.searchCities(text);
        if (lastQuery.current === text) { setResults(r); setOpen(true); }
      } catch (e) {
        setError(e.message); setResults([]);
      } finally { setBusy(false); }
    }, 450);
    return () => clearTimeout(timer.current);
  }, [text, value]);

  return (
    <div className="city-search">
      <div className="input-icon">
        <span>📍</span>
        <input
          type="text"
          value={text}
          placeholder="Search any city, e.g. Hyderabad, Paris, Kyoto..."
          onChange={(e) => { setText(e.target.value); if (value) onSelect(null); }}
          onFocus={() => results.length && setOpen(true)}
        />
        {busy && <span className="spinner-sm" />}
      </div>
      {error && <div className="field-error">{error}</div>}
      {open && results.length > 0 && (
        <ul className="city-list">
          {results.map((c) => (
            <li key={`${c.lat},${c.lon}`} onMouseDown={() => { setText(c.name); setOpen(false); onSelect(c); }}>
              <strong>{c.name}</strong>
              <span>{[c.state, c.country].filter(Boolean).join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
      {!value && text.trim().length >= 2 && !busy && !results.length && !error && (
        <div className="field-hint">No city found yet. Try the full city name.</div>
      )}
      {value && <div className="field-ok">✓ {value.displayName}</div>}
    </div>
  );
}
