export function fmtTime(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m % 60).padStart(2, '0')} ${ampm}`;
}

export function money(symbol, n) {
  return `${symbol}${Math.round(n || 0).toLocaleString('en-IN')}`;
}

export function fmtDate(dateStr, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-GB', opts);
}

export const CATEGORY_ICONS = {
  museum: '🏛️', gallery: '🖼️', historic: '🏰', worship: '🛕', park: '🌳', viewpoint: '🌅', zoo: '🦁',
  themepark: '🎢', aquarium: '🐠', mall: '🛍️', attraction: '📍', restaurant: '🍽️', cafe: '☕',
};

export const STATUS_LABEL = { planned: 'Planned', in_progress: 'In progress', completed: 'Completed', skipped: 'Skipped' };

export const INTERESTS = ['History', 'Food', 'Culture', 'Nature', 'Shopping', 'Adventure', 'Entertainment'];
export const PACES = ['Relaxed', 'Moderate', 'Fast-paced'];

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
