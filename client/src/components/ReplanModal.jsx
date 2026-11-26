import { useState } from 'react';
import MapView from './MapView.jsx';
import { fmtTime, money, CATEGORY_ICONS } from '../utils.js';

const FACTORS = [
  ['preference', 'Preference match'], ['weather', 'Weather suitability'], ['time', 'Time feasibility'],
  ['budget', 'Budget feasibility'], ['distance', 'Distance'], ['hours', 'Opening hours'],
];

function ScoreBars({ scores, weights }) {
  return (
    <div className="scorebars">
      {FACTORS.map(([k, label]) => (
        <div key={k} className="sb-row">
          <span>{label} <i>×{Math.round(weights[k] * 100)}%</i></span>
          <div className="sb-track"><div className="sb-fill" style={{ width: `${scores[k]}%` }} /></div>
          <b>{scores[k]}</b>
        </div>
      ))}
      <div className="sb-final">Final score <b>{scores.final}</b>/100</div>
    </div>
  );
}

function SourceBadge({ source }) {
  if (source === 'live') return <span className="badge badge-live">● Live Weather Data</span>;
  if (source === 'user') return <span className="badge badge-user">Reported by you</span>;
  return <span className="badge badge-sim">Demonstration Simulation</span>;
}

function Alt({ alt, chosen, symbol, weights, onPick }) {
  const [open, setOpen] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  return (
    <div className={`alt ${chosen ? 'alt-chosen' : ''}`}>
      <div className="alt-main" onClick={onPick}>
        <div className="alt-photo">
          {alt.photo?.url && imgOk
            ? <img src={alt.photo.url} alt="" loading="lazy" onError={() => setImgOk(false)} />
            : <div className={`act-ph ph-${alt.category}`}><span>{CATEGORY_ICONS[alt.category]}</span></div>}
        </div>
        <div className="alt-info">
          <div className="alt-title"><input type="radio" readOnly checked={chosen} /> <b>{alt.name}</b></div>
          <div className="alt-meta">
            {alt.type} · {alt.indoor ? 'Indoor' : 'Outdoor'} · {alt.travelKm} km away · {money(symbol, alt.cost)} · {alt.duration} min · {alt.openingHours}
          </div>
        </div>
        <div className="alt-score">{alt.scores.final}</div>
      </div>
      <button className="link" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} score breakdown</button>
      {open && <ScoreBars scores={alt.scores} weights={weights} />}
    </div>
  );
}

function Column({ title, acts, changedIds, symbol }) {
  return (
    <div className="ba-col">
      <h4>{title}</h4>
      {acts.map((a) => (
        <div key={a.id} className={`ba-row ba-${a.status} ${changedIds.has(a.id) ? 'ba-changed' : ''}`}>
          <span className="ba-time">{fmtTime(a.start)}</span>
          <span className="ba-name">{a.name}{a.replacedFrom ? ' 🔄' : ''}</span>
          <span className="ba-cost">{money(symbol, a.cost)}</span>
        </div>
      ))}
      {!acts.length && <div className="muted">Nothing left.</div>}
    </div>
  );
}

export default function ReplanModal({ state, trip, onChoose, onSave, onDiscard }) {
  const { proposal: p, loading, saving, error } = state;
  const symbol = trip.budget.symbol;
  const center = trip.city;

  if (!p) {
    return (
      <div className="modal-back">
        <div className="modal modal-sm"><div className="modal-body center">
          {error ? <><p className="field-error">{error}</p><button className="btn btn-primary" onClick={onDiscard}>Close</button></>
            : <><div className="spinner" /><p>Analysing your remaining plan, checking opening hours, distances and budget...</p></>}
        </div></div>
      </div>
    );
  }

  const changedBefore = new Set(p.changes.map((c) => c.fromId).concat(p.shifted.map((s) => s.id)));
  const changedAfter = new Set(p.after.filter((a) => a.replacedFrom).map((a) => a.id).concat(p.shifted.map((s) => s.id)));
  const ghosts = p.before.filter((a) => p.changes.some((c) => c.fromId === a.id));
  const over = p.budgetAfter.projected > p.budgetAfter.total;

  return (
    <div className="modal-back">
      <div className="modal modal-xl">
        <div className="modal-head">
          <div>
            <h3>{p.disruption.icon} {p.disruption.label} detected <SourceBadge source={p.disruption.source} /></h3>
            {p.disruption.detail && <div className="muted tiny">{p.disruption.detail}</div>}
          </div>
          <button className="x" onClick={onDiscard}>✕</button>
        </div>

        <div className="modal-body scroll">
          <div className={`banner ${p.noImpact ? 'banner-ok' : 'banner-warning'}`}>
            <b>{p.noImpact ? '✓ ' : '⚠ '}{p.impactSummary}</b>
            {!p.noImpact && ' Review the new plan below. Nothing changes until you save it.'}
          </div>

          {p.affected.map((af) => {
            const alts = p.alternatives[af.id] || [];
            return (
              <section key={af.id} className="card inner">
                <div className="affected">
                  <span className="status status-affected">AFFECTED</span>
                  <b>{af.name}</b> <span className="muted">({fmtTime(af.start)}). {af.reason}</span>
                </div>
                {alts.length ? (
                  <>
                    <p className="muted tiny">{alts.length} replacements evaluated with real distances, opening hours and your remaining budget. Pick another if you prefer.</p>
                    {alts.map((alt) => (
                      <Alt key={alt.placeId} alt={alt} symbol={symbol} weights={p.weights} chosen={p.chosen[af.id] === alt.placeId} onPick={() => onChoose(af.id, alt.placeId)} />
                    ))}
                  </>
                ) : <div className="banner banner-info">No suitable replacement is open, in budget and reachable in time. This stop will be removed.</div>}
                {alts.length > 0 && (
                  <button className={`link ${p.chosen[af.id] === null ? 'link-on' : ''}`} onClick={() => onChoose(af.id, null)}>
                    {p.chosen[af.id] === null ? '✓ Removing this stop (no replacement)' : 'Or just remove it without a replacement'}
                  </button>
                )}
              </section>
            );
          })}

          <section className="card inner">
            <h4>Before vs after (today)</h4>
            <div className="ba-grid">
              <Column title="Before" acts={p.before} changedIds={changedBefore} symbol={symbol} />
              <Column title="After" acts={p.after} changedIds={changedAfter} symbol={symbol} />
            </div>
            {p.shifted.length > 0 && <p className="muted tiny">Re-timed: {p.shifted.map((s) => `${s.name} ${s.from} → ${s.to}`).join(', ')}</p>}
          </section>

          {!p.noImpact && (
            <section className="card inner">
              <h4>Why was the plan changed?</h4>
              <ul className="why">
                {p.changes.map((c) => (
                  <li key={c.fromId}>
                    {c.type === 'replaced'
                      ? <><b>{c.fromName}</b> → <b>{c.toName}</b> (score {c.score}/100). {c.reason}</>
                      : <><b>{c.fromName}</b> removed. {c.reason}</>}
                  </li>
                ))}
              </ul>
              <p className="muted tiny">Constraints checked: ✓ weather ✓ preferences ✓ time left today ✓ budget ✓ distance ✓ opening hours. Completed stops are never changed.</p>
            </section>
          )}

          <section className="card inner">
            <h4>Budget impact</h4>
            <div className="bi">
              <div><span>Projected before</span><b>{money(symbol, p.budgetBefore.projected)}</b></div>
              <div className="arrow">→</div>
              <div><span>Projected after</span><b className={over ? 'neg' : ''}>{money(symbol, p.budgetAfter.projected)}</b></div>
              <div><span>Budget</span><b>{money(symbol, p.budgetAfter.total)}</b></div>
            </div>
            {p.warnings.map((w, i) => <div key={i} className={`banner banner-${w.level}`}>{w.level === 'danger' ? '🚨' : w.level === 'warning' ? '⚠️' : 'ℹ️'} {w.message}</div>)}
          </section>

          <section className="card inner">
            <h4>Updated route</h4>
            <div className="map-mini"><MapView center={center} activities={p.after} ghosts={ghosts} selectedId={null} /></div>
          </section>
          {error && <div className="field-error">{error}</div>}
        </div>

        <div className="modal-foot">
          {loading && <span className="muted"><span className="spinner-sm" /> Updating preview...</span>}
          <button className="btn btn-ghost" onClick={onDiscard}>{p.noImpact ? 'Close' : 'Discard, keep my plan'}</button>
          {!p.noImpact && (
            <button className="btn btn-primary" disabled={loading || saving} onClick={onSave}>
              {saving ? 'Saving...' : '💾 Save updated plan & continue trip'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
