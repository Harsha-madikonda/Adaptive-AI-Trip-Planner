import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import MapView from '../components/MapView.jsx';
import BudgetPanel from '../components/BudgetPanel.jsx';
import ActivityCard from '../components/ActivityCard.jsx';
import WeatherChip from '../components/WeatherChip.jsx';
import DisruptionModal from '../components/DisruptionModal.jsx';
import ReplanModal from '../components/ReplanModal.jsx';
import HistoryDrawer from '../components/HistoryDrawer.jsx';
import ExpenseModal from '../components/ExpenseModal.jsx';
import TripSummary from '../components/TripSummary.jsx';
import { fmtDate } from '../utils.js';

export default function Trip() {
  const { id } = useParams();
  const [trip, setTrip] = useState(null);
  const [error, setError] = useState('');
  const [day, setDay] = useState(0);
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState(null);
  const [modal, setModal] = useState(null); // 'disrupt' | 'expense' | 'history'
  const [preset, setPreset] = useState(null);
  const [replan, setReplan] = useState(null); // {disruption, choices, proposal, loading, saving, error}
  const [busy, setBusy] = useState(false);
  const [histKey, setHistKey] = useState(0);
  const toastTimer = useRef(null);

  const say = useCallback((msg, kind = 'info') => {
    setToast({ msg, kind });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  useEffect(() => {
    api.getTrip(id).then((r) => { setTrip(r.trip); setDay(r.trip.currentDay); }).catch((e) => setError(e.message));
  }, [id]);

  const update = (t) => { setTrip(t); setHistKey((k) => k + 1); };
  const run = async (fn) => {
    setBusy(true);
    try { return await fn(); } catch (e) { say(e.message, 'error'); } finally { setBusy(false); }
  };

  const d = trip?.days[day];
  const isCurrent = trip && day === trip.currentDay && trip.status === 'active';
  const onSelect = useCallback((aid) => {
    setSelected(aid);
    document.getElementById(`act-${aid}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);
  const planned = useMemo(() => (d ? d.activities.filter((a) => a.status === 'planned') : []), [d]);

  if (error) return <div className="center-page"><div className="card"><h2>Couldn't open this trip</h2><p>{error}</p><Link className="btn btn-primary" to="/">Back home</Link></div></div>;
  if (!trip) return <div className="center-page"><div className="spinner" /></div>;

  const symbol = trip.budget.symbol;

  const setStatus = (aid, status) => run(async () => update((await api.setStatus(id, trip.currentDay, aid, status)).trip));

  const finishDay = () => run(async () => {
    const open = d.activities.filter((a) => a.status === 'planned' || a.status === 'in_progress').length;
    if (open && !window.confirm(`${open} activit${open === 1 ? 'y is' : 'ies are'} not finished. Skip them and finish Day ${day + 1}?`)) return;
    const r = await api.completeDay(id, trip.currentDay, true);
    update(r.trip); setDay(r.trip.currentDay); setSelected(null); say(r.notice, 'success');
  });

  const checkWeather = () => run(async () => {
    const r = await api.checkWeather(id);
    update(r.trip);
    if (r.suggestion) { say(`${r.source}: ${r.assessment.summary}`, 'warn'); startReplan(r.suggestion); }
    else if (r.assessment.available) say(`${r.source}: no rain or extreme heat expected for the rest of today (${r.assessment.summary}).`, 'success');
    else say('The forecast does not cover this date yet. Use the simulation to test a disruption.', 'info');
  });

  async function startReplan(disruption, choices = {}) {
    setModal(null);
    setReplan((s) => ({ ...(s || {}), disruption, choices, loading: true, saving: false, error: '', proposal: s?.proposal && s.disruption === disruption ? s.proposal : null }));
    try {
      const { proposal } = await api.previewReplan(id, disruption, choices);
      setReplan({ disruption, choices, proposal, loading: false, saving: false, error: '' });
    } catch (e) {
      setReplan((s) => ({ ...(s || {}), disruption, choices, loading: false, error: e.message }));
    }
  }

  const choose = (affectedId, placeId) => startReplan(replan.disruption, { ...replan.choices, [affectedId]: placeId });

  async function saveReplan() {
    setReplan((s) => ({ ...s, saving: true }));
    try {
      const r = await api.applyReplan(id, replan.disruption, replan.choices);
      update(r.trip); setReplan(null); setSelected(null); say(r.notice, 'success');
    } catch (e) {
      setReplan((s) => ({ ...s, saving: false, error: e.message }));
    }
  }

  const logExpense = async (amount, note) => {
    setModal(null);
    await run(async () => {
      const r = await api.addExpense(id, amount, note);
      update(r.trip);
      const lvl = r.trip.budgetSummary.level;
      if (lvl !== 'ok') say(r.trip.budgetSummary.alerts[0].message, lvl === 'danger' ? 'error' : 'warn');
    });
  };

  return (
    <div className="trip-page">
      <header className="topbar">
        <Link to="/" className="brand"><span className="logo">🧭</span> Adaptive AI Trip Planner</Link>
        <div className="topbar-title">{trip.days.length} days in <b>{trip.city.name}</b> · {trip.input.travelers} traveler{trip.input.travelers > 1 ? 's' : ''}</div>
        <div className="topbar-actions">
          <button className="btn btn-ghost btn-sm" onClick={() => setModal('history')}>🕘 History</button>
          <Link className="btn btn-ghost btn-sm" to="/">Home</Link>
        </div>
      </header>

      <div className="source-bar">
        <span>🗺️ Places: <b>{trip.source.places}</b></span>
        <span>🌦️ Weather: <b>{trip.source.weather ? 'Live Weather Data (Open-Meteo)' : 'unavailable (simulation only)'}</b></span>
        <span>📷 Photos: <b>{trip.source.photos}</b></span>
        {trip.source.places.startsWith('Sample') && <span className="sim-tag">OFFLINE SAMPLE DATA</span>}
      </div>

      <div className="trip-layout">
        <div className="trip-left">
          {trip.status === 'completed' && <TripSummary trip={trip} />}
          <BudgetPanel summary={trip.budgetSummary} onLogExpense={() => setModal('expense')} disabled={trip.status !== 'active'} />

          <div className="day-tabs">
            {trip.days.map((x) => (
              <button key={x.index} className={`day-tab ${day === x.index ? 'on' : ''} dt-${x.status}`} onClick={() => { setDay(x.index); setSelected(null); }}>
                <b>Day {x.index + 1}</b>
                <span>{fmtDate(x.date)}</span>
                <i>{x.status === 'completed' ? '✓ done' : x.status === 'active' ? '● today' : '🔒 upcoming'}</i>
              </button>
            ))}
          </div>

          <div className="day-head card">
            <div>
              <h2>Day {day + 1} <small>{fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</small></h2>
              <WeatherChip weather={trip.dayWeather[day]} />
              {d.status === 'upcoming' && <p className="muted tiny">This day unlocks after Day {day} is finished. It will be refreshed using your remaining budget and the latest forecast.</p>}
            </div>
            {isCurrent && (
              <div className="day-actions">
                <button className="btn btn-outline" onClick={checkWeather} disabled={busy}>🌦️ Check live weather</button>
                <button className="btn btn-warn" onClick={() => { setPreset(null); setModal('disrupt'); }} disabled={busy}>⚡ Report disruption</button>
                <button className="btn btn-primary" onClick={finishDay} disabled={busy}>
                  {day === trip.days.length - 1 ? '🏁 Finish trip' : `✓ Finish Day ${day + 1}`}
                </button>
              </div>
            )}
          </div>

          <div className="acts">
            {d.activities.map((a, i) => (
              <ActivityCard
                key={a.id} a={a} index={i} symbol={symbol} selected={selected === a.id}
                canAct={isCurrent && !busy} onSelect={setSelected} onStatus={setStatus}
                onReport={(act) => { setPreset(act.id); setModal('disrupt'); }}
              />
            ))}
            {!d.activities.length && <div className="card muted">No activities fit this day's budget and opening hours.</div>}
          </div>
        </div>

        <div className="trip-right">
          <div className="map-wrap">
            <MapView center={trip.city} activities={d.activities} selectedId={selected} onSelect={onSelect} />
            <div className="map-legend">
              <span><i className="lg lg-planned" /> Planned</span>
              <span><i className="lg lg-in_progress" /> Here now</span>
              <span><i className="lg lg-completed" /> Done</span>
              <span><i className="lg lg-replaced" /> Replaced</span>
            </div>
          </div>
        </div>
      </div>

      {modal === 'disrupt' && (
        <DisruptionModal
          activities={planned} symbol={symbol} currentTotal={trip.budget.total} presetTarget={preset}
          city={trip.city}
          onClose={() => setModal(null)} onSubmit={(dis) => startReplan(dis)}
        />
      )}
      {modal === 'expense' && <ExpenseModal symbol={symbol} onClose={() => setModal(null)} onSubmit={logExpense} />}
      {modal === 'history' && <HistoryDrawer tripId={id} refreshKey={histKey} onClose={() => setModal(null)} />}
      {replan && <ReplanModal state={replan} trip={trip} onChoose={choose} onSave={saveReplan} onDiscard={() => setReplan(null)} />}
      {toast && <div className={`toast toast-${toast.kind}`} onClick={() => setToast(null)}>{toast.msg}</div>}
    </div>
  );
}
