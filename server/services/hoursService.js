/**
 * Opening-hours handling.
 * Parses the common subset of the OpenStreetMap `opening_hours` syntax
 * ("24/7", "Mo-Sa 10:00-17:00; Su off", ...). If a value cannot be parsed we
 * fall back to typical hours for the category and mark them as `known:false`
 * so the UI can say "typical hours".
 */
const { CATEGORIES } = require('../config/constants');

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function weekdayIndex(dateStr) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  return (d.getUTCDay() + 6) % 7; // Monday = 0
}

function toMin(s) {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

function expandDays(spec) {
  const out = new Set();
  for (const part of spec.split(',')) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/);
    if (!m) return null;
    const a = DAYS.indexOf(m[1]);
    const b = m[2] ? DAYS.indexOf(m[2]) : a;
    let i = a;
    for (let guard = 0; guard < 8; guard++) {
      out.add(i);
      if (i === b) break;
      i = (i + 1) % 7;
    }
  }
  return out;
}

/** Returns rules [{days:Set|null, intervals:[[s,e]...]}] or null if unparseable. */
function parseOpeningHours(str) {
  if (!str || typeof str !== 'string') return null;
  const s = str.trim();
  if (/^24\/7$/i.test(s)) return [{ days: null, intervals: [[0, 1440]] }];
  const rules = [];
  for (const raw of s.split(';')) {
    const r = raw.trim();
    if (!r) continue;
    if (/\bPH\b|\bSH\b|sunrise|sunset|\[|week|easter/i.test(r)) continue; // skip complex rules
    const m = r.match(/^([A-Za-z,\-]+)?\s*(.*)$/);
    let daySpec = m[1];
    let rest = m[2];
    // a bare "off" / "closed" / "24/7" has no day spec and lands in group 1
    if (daySpec && !/^(Mo|Tu|We|Th|Fr|Sa|Su)/.test(daySpec)) {
      rest = `${daySpec} ${rest}`.trim();
      daySpec = null;
    }
    const days = daySpec ? expandDays(daySpec) : null;
    if (daySpec && !days) return null;
    if (/^(off|closed)$/i.test(rest.trim())) {
      rules.push({ days, intervals: [] });
      continue;
    }
    if (/24\/7/.test(rest)) {
      rules.push({ days, intervals: [[0, 1440]] });
      continue;
    }
    const intervals = [];
    const re = /(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/g;
    let t;
    while ((t = re.exec(rest))) {
      const a = toMin(t[1]);
      let b = toMin(t[2]);
      if (b <= a) b += 1440;
      intervals.push([a, b]);
    }
    if (!intervals.length) return null;
    rules.push({ days, intervals });
  }
  return rules.length ? rules : null;
}

/**
 * Opening window for a place on a date.
 * @returns {{open:number, close:number, known:boolean, raw:string}|null}  null = closed that day
 */
function getOpenWindow(place, dateStr) {
  const cat = CATEGORIES[place.category] || CATEGORIES.attraction;
  const rules = parseOpeningHours(place.hoursRaw);
  if (rules) {
    const wd = weekdayIndex(dateStr);
    let intervals = null;
    for (const rule of rules) {
      if (!rule.days || rule.days.has(wd)) intervals = rule.intervals; // later rules override
    }
    if (intervals === null) {
      // No rule covers this weekday: treat as typical hours rather than "closed"
      return { open: cat.hours[0], close: cat.hours[1], known: false, raw: place.hoursRaw };
    }
    if (!intervals.length) return null;
    return {
      open: intervals[0][0],
      close: intervals[intervals.length - 1][1],
      known: true,
      raw: place.hoursRaw,
    };
  }
  return { open: cat.hours[0], close: cat.hours[1], known: false, raw: null };
}

function fmtMin(m) {
  const mm = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
}

function describeWindow(w) {
  if (!w) return 'Closed on this day';
  if (w.open === 0 && w.close >= 1440) return `Open 24 hours${w.known ? '' : ' (typical)'}`;
  return `${fmtMin(w.open)}–${fmtMin(w.close)}${w.known ? '' : ' (typical)'}`;
}

module.exports = { parseOpeningHours, getOpenWindow, describeWindow, weekdayIndex, fmtMin };
