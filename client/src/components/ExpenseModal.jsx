import { useState } from 'react';

export default function ExpenseModal({ symbol, onClose, onSubmit }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h3>Log an expense</h3><button className="x" onClick={onClose}>✕</button></div>
        <div className="modal-body">
          <p className="muted">Record money you actually spent outside the plan (shopping, taxi, tips...). The budget bar and warnings update straight away.</p>
          <label>Amount ({symbol})</label>
          <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          <label>What was it for?</label>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Souvenirs" />
        </div>
        <div className="modal-foot">
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!(Number(amount) > 0) || busy} onClick={async () => { setBusy(true); await onSubmit(Number(amount), note); }}>Add expense</button>
        </div>
      </div>
    </div>
  );
}
