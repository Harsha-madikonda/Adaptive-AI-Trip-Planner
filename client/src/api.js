const BASE = '/api';

async function request(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    err.remaining = data.remaining;
    throw err;
  }
  return data;
}

export const api = {
  searchCities: (q) => request(`/geo/search?q=${encodeURIComponent(q)}`),
  meta: () => request('/meta'),
  listTrips: () => request('/trips'),
  createTrip: (input) => request('/trips', { method: 'POST', body: input }),
  getTrip: (id) => request(`/trips/${id}`),
  deleteTrip: (id) => request(`/trips/${id}`, { method: 'DELETE' }),
  history: (id) => request(`/trips/${id}/history`),
  setStatus: (id, day, aid, status, actualCost) =>
    request(`/trips/${id}/days/${day}/activities/${aid}/status`, { method: 'POST', body: { status, actualCost } }),
  completeDay: (id, day, skipRemaining) =>
    request(`/trips/${id}/days/${day}/complete`, { method: 'POST', body: { skipRemaining } }),
  addExpense: (id, amount, note) => request(`/trips/${id}/expenses`, { method: 'POST', body: { amount, note } }),
  checkWeather: (id) => request(`/trips/${id}/weather/check`, { method: 'POST' }),
  previewReplan: (id, disruption, choices) =>
    request(`/trips/${id}/replan/preview`, { method: 'POST', body: { disruption, choices } }),
  applyReplan: (id, disruption, choices) =>
    request(`/trips/${id}/replan/apply`, { method: 'POST', body: { disruption, choices } }),
};
