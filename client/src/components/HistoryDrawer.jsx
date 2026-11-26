import { useEffect, useState } from 'react';
import { api } from '../api.js';

const ICON = { generation: '🧭', detection: '⚠️', analysis: '🔎', alternatives: '📊', selection: '🔄', saved: '💾', day_complete: '✅', budget: '💰', update: '🛠️' };

export default function HistoryDrawer({ tripId, onClose, refreshKey }) {
  const [items, setItems] = useState(null);
  useEffect(() => { api.history(tripId).then((r) => setItems(r.history)); }, [tripId, refreshKey]);
  return (
    <div className="modal-back" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h3>Adaptation history</h3><button className="x" onClick={onClose}>✕</button></div>
        <div className="modal-body">
          <p className="muted">Every automatic decision the system made, newest first.</p>
          {!items && <div className="spinner" />}
          <ol className="timeline">
            {(items || []).map((h) => (
              <li key={h.id} className={`tl tl-${h.stage}`}>
                <div className="tl-dot">{ICON[h.stage] || '•'}</div>
                <div>
                  <div className="tl-time">{new Date(h.ts).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</div>
                  <div className="tl-title">{h.title}</div>
                  {h.detail && <div className="tl-detail">{h.detail}</div>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </div>
  );
}
