import { useState } from 'react';
import { money, fmtTime } from '../utils.js';

const OPTIONS = [
  { type: 'rain', icon: '🌧️', label: 'Heavy rain', group: 'Weather', source: 'simulation', hint: 'Outdoor stops are replaced with indoor alternatives' },
  { type: 'heat', icon: '🔥', label: 'Extreme heat', group: 'Weather', source: 'simulation', hint: 'Midday outdoor stops are replaced with air-conditioned indoor places' },
  { type: 'place_closed', icon: '🚫', label: 'Place closed', group: 'Attraction', source: 'user', target: true, hint: 'Select the closed venue to find alternatives' },
  { type: 'fully_booked', icon: '🎟️', label: 'Fully booked', group: 'Attraction', source: 'user', target: true, hint: 'Select the booked-out venue to find alternatives' },
  { type: 'traffic', icon: '🚦', label: 'Heavy traffic', group: 'Travel', source: 'simulation', hint: 'Travel takes ~80% longer; schedule is re-timed' },
  { type: 'delay', icon: '⏱️', label: 'Running late', group: 'Traveler', source: 'user', minutes: true, hint: 'You are behind schedule; remaining stops are re-timed' },
  { type: 'budget_reduced', icon: '💸', label: 'Change budget', group: 'Budget', source: 'user', budget: true, hint: 'Set a new total budget; re-plans remaining itinerary' },
  { type: 'location_change', icon: '📍', label: 'Location changed', group: 'Location', source: 'user', location: true, hint: 'You moved to a new spot; re-routes remaining itinerary from here' },
];

export default function DisruptionModal({ activities, symbol, currentTotal, presetTarget, city, onClose, onSubmit }) {
  const [type, setType] = useState(presetTarget ? 'place_closed' : 'rain');
  const [target, setTarget] = useState(presetTarget || activities[0]?.id || '');
  const [minutes, setMinutes] = useState(60);
  const [newBudget, setNewBudget] = useState(Math.round(currentTotal * 0.8));

  // Location change state
  const centerLat = city?.lat || 28.6139;
  const centerLon = city?.lon || 77.2090;
  const [locOption, setLocOption] = useState('north');
  const [customLocName, setCustomLocName] = useState('');

  const opt = OPTIONS.find((o) => o.type === type);

  const submit = () => {
    const d = { type, source: opt.source };
    if (opt.target) d.targetActivityId = target;
    if (opt.minutes) d.minutes = Number(minutes);
    if (opt.budget) d.newBudget = Number(newBudget);
    if (opt.location) {
      let locName = 'City North';
      let lat = centerLat + 0.035;
      let lng = centerLon + 0.025;
      if (locOption === 'south') {
        locName = 'City South / Old Quarter';
        lat = centerLat - 0.038;
        lng = centerLon - 0.020;
      } else if (locOption === 'east') {
        locName = 'City East';
        lat = centerLat + 0.010;
        lng = centerLon + 0.045;
      } else if (locOption === 'west') {
        locName = 'City West / Transit Hub';
        lat = centerLat - 0.015;
        lng = centerLon - 0.045;
      } else if (locOption === 'custom' && customLocName.trim()) {
        locName = customLocName.trim();
        lat = centerLat + 0.025;
        lng = centerLon + 0.020;
      }
      d.newLocation = { name: locName, lat, lng };
    }
    d.detail = opt.source === 'simulation' ? 'Demonstration Simulation' : 'Reported by the traveler';
    onSubmit(d);
  };

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>Report a disruption or schedule change</h3>
          <button className="x" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="banner banner-info">
            For live forecast detection, use the <b>🌦️ Check live weather</b> button on your day header. Options below let you test weather, traffic, delays, budget changes, and location shifts.
          </div>
          <div className="tiles">
            {OPTIONS.map((o) => (
              <button key={o.type} className={`tile ${type === o.type ? 'tile-on' : ''}`} onClick={() => setType(o.type)}>
                <span className="tile-ico">{o.icon}</span>
                <b>{o.label}</b>
                <small>{o.group}</small>
              </button>
            ))}
          </div>
          <p className="muted">
            {opt.hint}.{' '}
            {opt.source === 'simulation' ? (
              <span className="sim-tag">DEMO SIMULATION</span>
            ) : (
              <span className="badge badge-user">TRAVELER REPORT</span>
            )}
          </p>

          {opt.target && (
            <>
              <label>Which activity is affected?</label>
              {activities.length ? (
                <select value={target} onChange={(e) => setTarget(e.target.value)}>
                  {activities.map((a) => <option key={a.id} value={a.id}>{fmtTime(a.start)} · {a.name}</option>)}
                </select>
              ) : <p className="muted">No upcoming activities left today.</p>}
            </>
          )}

          {opt.minutes && (
            <>
              <label>How much delay have you encountered?</label>
              <select value={minutes} onChange={(e) => setMinutes(e.target.value)}>
                {[15, 30, 45, 60, 90, 120, 180].map((m) => (
                  <option key={m} value={m}>{m >= 60 ? `${m / 60} hour${m > 60 ? 's' : ''}` : `${m} minutes`}</option>
                ))}
              </select>
            </>
          )}

          {opt.budget && (
            <>
              <label>New total budget ({symbol}). Currently {money(symbol, currentTotal)}</label>
              <input type="number" min="100" value={newBudget} onChange={(e) => setNewBudget(e.target.value)} />
            </>
          )}

          {opt.location && (
            <>
              <label>Select your current relocated position:</label>
              <select value={locOption} onChange={(e) => setLocOption(e.target.value)}>
                <option value="north">North District / Uptown</option>
                <option value="south">South District / Heritage Quarter</option>
                <option value="east">East Commercial Area</option>
                <option value="west">West Transit Hub / Airport Area</option>
                <option value="custom">Custom Location Name...</option>
              </select>
              {locOption === 'custom' && (
                <input
                  type="text"
                  placeholder="e.g. Connaught Place Outer Circle, Karol Bagh..."
                  value={customLocName}
                  onChange={(e) => setCustomLocName(e.target.value)}
                  style={{ marginTop: '8px' }}
                />
              )}
            </>
          )}
        </div>
        <div className="modal-foot">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={opt.target && !activities.length} onClick={submit}>
            Analyse &amp; recalculate plan →
          </button>
        </div>
      </div>
    </div>
  );
}
