import { useState } from 'react';
import { money } from '../utils.js';

export default function BudgetPanel({ summary, onLogExpense, disabled }) {
  const [showBreakdown, setShowBreakdown] = useState(false);
  const s = summary;
  const spent = Math.min(100, s.pctSpent);
  const planned = Math.max(0, Math.min(100 - spent, s.pctProjected - s.pctSpent));
  const over = s.projected > s.total;
  const b = s.breakdown || {};
  const p = s.perPerson || {};

  return (
    <section className={`card budget budget-${s.level}`}>
      <div className="budget-head">
        <div>
          <h3>Budget Overview</h3>
          <span className="muted tiny">
            {s.travelers > 1 ? `${s.travelers} Travelers (Total Group Budget)` : 'Solo Traveler'}
          </span>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onLogExpense} disabled={disabled}>＋ Log expense</button>
      </div>

      <div className="budget-bar" role="progressbar" aria-valuenow={Math.round(s.pctProjected)} aria-valuemin="0" aria-valuemax="100">
        <div className="bar-spent" style={{ width: `${spent}%` }} title={`Spent: ${s.pctSpent}%`} />
        <div className={`bar-planned${over ? ' bar-over' : ''}`} style={{ width: `${planned}%` }} title={`Planned: ${s.pctProjected}%`} />
      </div>

      <div className="budget-stats">
        <div><span>Budget</span><b>{money(s.symbol, s.total)}</b></div>
        <div><span>Spent</span><b>{money(s.symbol, s.spent)}</b></div>
        <div><span>Still planned</span><b>{money(s.symbol, s.planned)}</b></div>
        <div><span>{s.remaining >= 0 ? 'Left' : 'Over'}</span><b className={s.remaining < 0 ? 'neg' : ''}>{money(s.symbol, Math.abs(s.remaining))}</b></div>
      </div>

      {s.travelers > 1 && p.total != null && (
        <div className="per-person-bar muted tiny">
          <span>Per person: <b>{money(s.symbol, p.projected)}</b> projected of <b>{money(s.symbol, p.total)}</b> share ({money(s.symbol, p.remaining)} left)</span>
        </div>
      )}

      {s.alerts.map((a) => (
        <div key={a.code} className={`banner banner-${a.level}`}>
          <span>{a.level === 'danger' ? '🚨' : '⚠️'}</span> {a.message}
        </div>
      ))}

      <div className="budget-breakdown-toggle">
        <button
          type="button"
          className="link tiny"
          onClick={() => setShowBreakdown((v) => !v)}
        >
          {showBreakdown ? '▲ Hide expense breakdown' : '▼ View cost breakdown by category'}
        </button>
      </div>

      {showBreakdown && b.activities != null && (
        <div className="budget-breakdown-card">
          <div className="bb-row">
            <span>🏛️ Sights & Attractions:</span>
            <b>{money(s.symbol, b.activities)}</b>
          </div>
          <div className="bb-row">
            <span>🍽️ Food & Dining:</span>
            <b>{money(s.symbol, b.food)}</b>
          </div>
          <div className="bb-row">
            <span>🚗 Local Travel & Transit:</span>
            <b>{money(s.symbol, b.transport)}</b>
          </div>
          {b.extras > 0 && (
            <div className="bb-row">
              <span>🛍️ Extra Logged Expenses:</span>
              <b>{money(s.symbol, b.extras)}</b>
            </div>
          )}
          <div className="bb-row bb-total">
            <span>Total Projected Cost:</span>
            <b className={over ? 'neg' : ''}>{money(s.symbol, s.projected)}</b>
          </div>
        </div>
      )}

      <p className="muted tiny">
        All costs are realistic estimates based on entry tickets, meal costs per person, and local transit distances. Log real spending to keep your balance accurate.
      </p>
    </section>
  );
}
