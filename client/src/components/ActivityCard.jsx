import { useState } from 'react';
import { fmtTime, money, CATEGORY_ICONS, STATUS_LABEL } from '../utils.js';

export default function ActivityCard({ a, index, symbol, selected, canAct, onSelect, onStatus, onReport }) {
  const [imgOk, setImgOk] = useState(true);
  const showImg = a.photo?.url && imgOk;
  const done = a.status === 'completed' || a.status === 'skipped';
  return (
    <article
      id={`act-${a.id}`}
      className={`act ${selected ? 'act-selected' : ''} act-${a.status}`}
      onClick={() => onSelect(a.id)}
    >
      <div className="act-photo">
        {showImg ? (
          <img src={a.photo.url} alt={a.name} loading="lazy" onError={() => setImgOk(false)} />
        ) : (
          <div className={`act-ph ph-${a.category}`}><span>{CATEGORY_ICONS[a.category] || '📍'}</span></div>
        )}
        <div className={`act-num pin-${a.status}`}>{index + 1}</div>
      </div>
      <div className="act-body">
        <div className="act-top">
          <span className="act-time">{fmtTime(a.start)} – {fmtTime(a.end)}</span>
          <span className={`status status-${a.status}`}>{STATUS_LABEL[a.status]}</span>
        </div>
        <h4>{a.name}</h4>
        <div className="act-tags">
          <span className="tag">{CATEGORY_ICONS[a.category]} {a.type}</span>
          <span className="tag">{a.indoor ? 'Indoor' : 'Outdoor'}</span>
          <span className="tag tag-cost">{money(symbol, a.cost)} <i>est.</i></span>
        </div>
        <div className="act-meta">
          {a.travelKm > 0 && <span>🚗 {a.travelKm} km · {a.travelMin} min · {money(symbol, a.travelCost)}</span>}
          <span>🕒 {a.openingHours}</span>
        </div>
        {a.replacedFrom && (
          <div className="replaced-note">🔄 Replaced <b>{a.replacedFrom.name}</b>: {a.replacedFrom.reason}{a.score ? ` (score ${a.score}/100)` : ''}</div>
        )}
        {a.note && !a.replacedFrom && <div className="muted tiny">{a.note}</div>}
        {canAct && !done && (
          <div className="act-actions" onClick={(e) => e.stopPropagation()}>
            {a.status === 'planned' && <button className="btn btn-sm btn-outline" onClick={() => onStatus(a.id, 'in_progress')}>▶ I'm here</button>}
            <button className="btn btn-sm btn-primary" onClick={() => onStatus(a.id, 'completed')}>✓ Done</button>
            <button className="btn btn-sm btn-ghost" onClick={() => onStatus(a.id, 'skipped')}>Skip</button>
            {a.status === 'planned' && <button className="btn btn-sm btn-ghost warn" onClick={() => onReport(a)}>⚠ Problem here</button>}
          </div>
        )}
        {a.photo?.url && imgOk && <div className="photo-credit">Photo: {a.photo.source}</div>}
      </div>
    </article>
  );
}
