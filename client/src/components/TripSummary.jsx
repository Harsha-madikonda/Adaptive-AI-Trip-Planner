import { Link } from 'react-router-dom';
import { money } from '../utils.js';

export default function TripSummary({ trip }) {
  const acts = trip.days.flatMap((d) => d.activities);
  const done = acts.filter((a) => a.status === 'completed').length;
  const skipped = acts.filter((a) => a.status === 'skipped').length;
  const adapts = trip.history.filter((h) => h.stage === 'saved').length;
  const s = trip.budgetSummary;
  return (
    <section className="card summary">
      <h2>🎉 Trip complete: {trip.city.name}</h2>
      <div className="summary-grid">
        <div><b>{trip.days.length}</b><span>days</span></div>
        <div><b>{done}</b><span>stops visited</span></div>
        <div><b>{skipped}</b><span>skipped</span></div>
        <div><b>{adapts}</b><span>plan adaptations</span></div>
        <div><b>{money(s.symbol, s.spent)}</b><span>of {money(s.symbol, s.total)} spent</span></div>
      </div>
      <Link className="btn btn-primary" to="/">Plan another trip</Link>
    </section>
  );
}
