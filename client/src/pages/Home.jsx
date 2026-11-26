import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../api.js';
import CitySearch from '../components/CitySearch.jsx';
import MapView from '../components/MapView.jsx';
import { INTERESTS, PACES, fmtDate } from '../utils.js';

const CURRENCIES = [['INR', '₹ Indian Rupee'], ['USD', '$ US Dollar'], ['EUR', '€ Euro'], ['GBP', '£ British Pound']];
const today = () => new Date().toISOString().slice(0, 10);

export default function Home() {
  const navigate = useNavigate();
  const [city, setCity] = useState(null);
  const [form, setForm] = useState({ days: 3, budget: 9000, currency: 'INR', travelers: 2, startDate: today(), interests: ['History', 'Food'], pace: 'Moderate' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [trips, setTrips] = useState([]);

  useEffect(() => { api.listTrips().then((r) => setTrips(r.trips)).catch(() => {}); }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggle = (i) => set('interests', form.interests.includes(i) ? form.interests.filter((x) => x !== i) : [...form.interests, i]);

  async function submit(e) {
    e.preventDefault();
    if (!city) { setError('Please pick a city from the search results.'); return; }
    setBusy(true); setError('');
    try {
      const { trip } = await api.createTrip({ ...form, city, days: Number(form.days), budget: Number(form.budget), travelers: Number(form.travelers) });
      navigate(`/trip/${trip.id}`);
    } catch (err) {
      setError(err.message); setBusy(false);
    }
  }

  async function remove(id) {
    await api.deleteTrip(id);
    setTrips((t) => t.filter((x) => x.id !== id));
  }

  return (
    <div className="home">
      <header className="topbar">
        <div className="brand"><span className="logo">🧭</span> Adaptive AI Trip Planner</div>
        <span className="topbar-sub">Real places · Live map · Weather-aware re-planning</span>
      </header>

      <section className="hero">
        <div className="hero-inner">
        <h1>Plan your trip. <span>Adapt when reality changes.</span></h1>
        <p>Pick any city. We build a day-by-day plan from real places, show it on a live map, and re-plan the rest of your trip when rain, closures, delays or your budget get in the way.</p>
        <div className="hero-steps">
          <div><b>1</b> Generate from real places</div>
          <div><b>2</b> Travel &amp; monitor</div>
          <div><b>3</b> Disruption detected</div>
          <div><b>4</b> Review &amp; save new plan</div>
          <div><b>5</b> Continue to next day</div>
        </div>
        </div>
      </section>

      <main className="home-grid">
        <form className="card form" onSubmit={submit}>
          <h2>Create your trip</h2>
          <label>Destination city</label>
          <CitySearch value={city} onSelect={setCity} />

          <div className="row3">
            <div><label>Days</label><input type="number" min="1" max="10" value={form.days} onChange={(e) => set('days', e.target.value)} /></div>
            <div><label>Start date</label><input type="date" value={form.startDate} min={today()} onChange={(e) => set('startDate', e.target.value)} /></div>
            <div><label>Travelers</label><input type="number" min="1" max="20" value={form.travelers} onChange={(e) => set('travelers', e.target.value)} /></div>
          </div>
          <div className="row2">
            <div><label>Total budget</label><input type="number" min="100" step="100" value={form.budget} onChange={(e) => set('budget', e.target.value)} /></div>
            <div><label>Currency</label>
              <select value={form.currency} onChange={(e) => set('currency', e.target.value)}>
                {CURRENCIES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
              </select>
            </div>
          </div>

          <label>Interests</label>
          <div className="chips">
            {INTERESTS.map((i) => <button type="button" key={i} className={`pill ${form.interests.includes(i) ? 'pill-on' : ''}`} onClick={() => toggle(i)}>{i}</button>)}
          </div>
          <label>Travel pace</label>
          <div className="chips">
            {PACES.map((p) => <button type="button" key={p} className={`pill ${form.pace === p ? 'pill-on' : ''}`} onClick={() => set('pace', p)}>{p}</button>)}
          </div>

          {error && <div className="banner banner-danger">{error}</div>}
          <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'Building your trip...' : 'Generate my trip →'}</button>
          {busy && <p className="muted tiny center">Fetching real places, weather and photos. This can take up to 30 seconds the first time.</p>}
        </form>

        <aside className="side">
          <div className="card map-card">
            <div className="map-card-head">{city ? `📍 ${city.name}` : 'Choose a city to preview the map'}</div>
            <div className="map-preview">
              <MapView center={city || { lat: 20.5937, lon: 78.9629 }} activities={[]} />
            </div>
          </div>
          <div className="card info">
            <h3>Where the data comes from</h3>
            <ul>
              <li><b>Places &amp; map:</b> OpenStreetMap (free, live)</li>
              <li><b>Weather:</b> Open-Meteo forecast (free, live)</li>
              <li><b>Photos:</b> Wikipedia / Wikimedia</li>
              <li><b>Costs:</b> estimates, shown as “est.”</li>
            </ul>
          </div>
        </aside>
      </main>

      {trips.length > 0 && (
        <section className="saved">
          <h2>Your saved trips</h2>
          <div className="saved-grid">
            {trips.map((t) => (
              <div key={t.id} className="card saved-card">
                <Link to={`/trip/${t.id}`}>
                  <b>{t.city}</b>
                  <span>{t.days} day(s) from {fmtDate(t.startDate)}</span>
                  <span className={`status status-${t.status === 'completed' ? 'completed' : 'in_progress'}`}>{t.status === 'completed' ? 'Completed' : `Day ${t.currentDay + 1} in progress`}</span>
                </Link>
                <button className="btn btn-ghost btn-sm" onClick={() => remove(t.id)}>Delete</button>
              </div>
            ))}
          </div>
        </section>
      )}
      <footer className="foot">Capstone prototype · B.Tech CSE (AI/ML) · Map data © OpenStreetMap contributors</footer>
    </div>
  );
}
