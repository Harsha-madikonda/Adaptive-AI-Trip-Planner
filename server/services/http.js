/** Small fetch helper with timeout, error discrimination, and required User-Agent. */
const UA = 'AdaptiveAITripPlanner/2.0 (university capstone project)';

async function fetchJson(url, { method = 'GET', body, headers = {}, timeout = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const host = (() => {
    try { return new URL(url).host; } catch { return url; }
  })();
  try {
    const res = await fetch(url, {
      method,
      body,
      headers: { 'User-Agent': UA, Accept: 'application/json', ...headers },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status} from ${host}`);
      err.status = res.status;
      err.host = host;
      throw err;
    }
    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      const abortErr = new Error(`Request timed out after ${Math.round(timeout / 1000)}s from ${host}`);
      abortErr.code = 'ETIMEDOUT';
      abortErr.host = host;
      throw abortErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { fetchJson, UA };
