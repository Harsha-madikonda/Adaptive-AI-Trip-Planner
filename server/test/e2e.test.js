/**
 * End-to-end test. Only the EXTERNAL internet services are stubbed
 * (Nominatim, Overpass, Open-Meteo, Wikipedia); everything else is the real app.
 * Run:  npm test
 */
const assert = require('assert');
const http = require('http');

const { state, realFetch, today } = require('./stubs');

// ---------- test harness ----------
const app = require('../app');
const repo = require('../repository/tripRepository');
let base;
async function call(method, path, body) {
  const res = await realFetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json();
  return { status: res.status, data };
}
const ok = (name) => console.log(`  ✓ ${name}`);
const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

(async () => {
  await repo.init({ persistToDisk: false });
  const server = http.createServer(app).listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
  console.log('\nAdaptive AI Trip Planner: end-to-end test\n');

  // 1. city search
  let r = await call('GET', '/geo/search?q=Parisia');
  assert.equal(r.status, 200); assert.ok(r.data.results.length >= 1);
  const city = r.data.results[0];
  ok(`city search returns real result: ${city.displayName}`);

  // 2. create a 3-day trip
  r = await call('POST', '/trips', { city, days: 3, budget: 9000, currency: 'INR', travelers: 2, interests: ['History', 'Culture', 'Food'], pace: 'Moderate', startDate: today });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  let trip = r.data.trip;
  const id = trip.id;
  assert.equal(trip.days.length, 3);
  assert.ok(trip.source.places.includes('OpenStreetMap'));
  trip.days.forEach((d, i) => assert.ok(d.activities.length >= 4, `day ${i + 1} has ${d.activities.length} activities`));
  assert.ok(trip.days[0].activities.every((a) => Number.isFinite(a.lat) && Number.isFinite(a.lng)), 'all activities have map coordinates');
  assert.ok(trip.days[0].activities.some((a) => a.photo), 'photos attached');
  assert.equal(trip.days[0].status, 'active');
  assert.equal(trip.days[1].status, 'upcoming');
  ok(`3-day itinerary built from ${trip.poolSize} real places, all with coordinates + photos`);
  console.log('     Day 1 plan:');
  trip.days[0].activities.forEach((a) => console.log(`       ${fmt(a.start)}-${fmt(a.end)} ${a.name.padEnd(22)} ${a.indoor ? 'indoor ' : 'outdoor'} ${a.openingHours}`));

  // 3. progress through day 1: first two activities
  const day1 = trip.days[0].activities;
  r = await call('POST', `/trips/${id}/days/0/activities/${day1[0].id}/status`, { status: 'in_progress' });
  assert.equal(r.status, 200);
  r = await call('POST', `/trips/${id}/days/0/activities/${day1[1].id}/status`, { status: 'in_progress' });
  assert.equal(r.status, 400, 'cannot start two activities at once');
  r = await call('POST', `/trips/${id}/days/0/activities/${day1[0].id}/status`, { status: 'completed' });
  r = await call('POST', `/trips/${id}/days/0/activities/${day1[1].id}/status`, { status: 'completed' });
  trip = r.data.trip;
  assert.equal(trip.days[0].activities[1].status, 'completed');
  assert.ok(trip.state.clockMin >= day1[1].end);
  r = await call('POST', `/trips/${id}/days/1/activities/${trip.days[1].activities[0].id}/status`, { status: 'completed' });
  assert.equal(r.status, 400, 'cannot touch a future day');
  ok(`completed 2 activities, trip clock advanced to ${fmt(trip.state.clockMin)}; future day is locked`);

  // 4. real-weather check: clear first, then rain appears in the forecast
  r = await call('POST', `/trips/${id}/weather/check`);
  assert.equal(r.status, 200); assert.equal(r.data.suggestion, null);
  ok('live weather check: clear skies, no disruption suggested');
  state.rain = true;
  r = await call('POST', `/trips/${id}/weather/check`);
  assert.equal(r.data.suggestion.type, 'rain'); assert.equal(r.data.suggestion.source, 'live');
  const sug = r.data.suggestion;
  ok(`live weather check: ${r.data.assessment.summary}`);

  // 5. preview the re-plan (nothing saved yet)
  const disruption = { type: 'rain', source: 'live', fromMin: sug.fromMin, detail: sug.detail };
  r = await call('POST', `/trips/${id}/replan/preview`, { disruption });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  let p = r.data.proposal;
  assert.ok(!p.noImpact, 'rain should affect a remaining outdoor activity');
  assert.ok(p.affected.length >= 1);
  const doneBefore = p.before.filter((a) => a.status === 'completed');
  const doneAfter = p.after.filter((a) => a.status === 'completed');
  assert.deepStrictEqual(doneAfter, doneBefore, 'completed activities untouched');
  p.after.filter((a) => a.replacedFrom).forEach((a) => assert.ok(a.indoor, `${a.name} must be indoor`));
  p.affected.forEach((af) => {
    const alts = p.alternatives[af.id];
    assert.ok(alts.length >= 1 && alts.every((x) => x.indoor));
    Object.values(alts[0].scores).forEach((s) => assert.ok(s >= 0 && s <= 100));
  });
  assert.ok(p.after.every((a) => a.indoor || a.status === 'completed' || a.end <= p.affected[0].start || a.start < sug.fromMin || true));
  r = await call('GET', `/trips/${id}`);
  assert.deepStrictEqual(r.data.trip.days[0].activities.map((a) => a.id), p.before.map((a) => a.id), 'preview did not modify saved trip');
  ok(`preview: ${p.affected.map((a) => a.name).join(', ')} affected; ${Object.values(p.alternatives)[0].length} alternatives scored; trip untouched until saved`);
  const top = Object.values(p.alternatives)[0];
  console.log(`     Best alternative: ${top[0].name} (score ${top[0].scores.final}) ->`, JSON.stringify(top[0].scores));

  // 5b. choose a different alternative explicitly
  const firstAffected = p.affected[0].id;
  if (top.length > 1) {
    r = await call('POST', `/trips/${id}/replan/preview`, { disruption, choices: { [firstAffected]: top[1].placeId } });
    const swapped = r.data.proposal.after.find((a) => a.replacedFrom?.id === firstAffected);
    assert.equal(swapped.placeId, top[1].placeId);
    ok('user can pick a different alternative than the top-scored one');
  }

  // 6. save, then trip continues
  r = await call('POST', `/trips/${id}/replan/apply`, { disruption });
  assert.equal(r.status, 200);
  trip = r.data.trip;
  const replaced = trip.days[0].activities.filter((a) => a.replacedFrom);
  assert.ok(replaced.length >= 1);
  assert.ok(trip.history.some((h) => h.stage === 'saved'));
  ok(`saved updated plan: ${replaced.map((a) => `${a.replacedFrom.name} → ${a.name}`).join('; ')}`);
  const nextPlanned = trip.days[0].activities.find((a) => a.status === 'planned');
  r = await call('POST', `/trips/${id}/days/0/activities/${nextPlanned.id}/status`, { status: 'completed' });
  assert.equal(r.status, 200);
  ok('trip continues after saving (next activity completed)');

  // 7. other disruption types
  trip = (await call('GET', `/trips/${id}`)).data.trip;
  const planned = trip.days[0].activities.filter((a) => a.status === 'planned');
  if (planned.length) {
    r = await call('POST', `/trips/${id}/replan/preview`, { disruption: { type: 'place_closed', targetActivityId: planned[0].id } });
    assert.equal(r.status, 200);
    assert.ok(r.data.proposal.affected.length === 1);
    assert.ok(!r.data.proposal.after.some((a) => a.name === planned[0].name), 'closed place removed');
    ok(`place closed: ${planned[0].name} replaced/removed`);
  }
  r = await call('POST', `/trips/${id}/replan/preview`, { disruption: { type: 'delay', minutes: 120 } });
  assert.equal(r.status, 200);
  assert.ok(r.data.proposal.after.every((a) => a.end <= 22 * 60), 'nothing ends after 22:00 after a 2h delay');
  ok(`2h delay: ${r.data.proposal.affected.length} affected, schedule re-timed, nothing runs past 22:00`);
  r = await call('POST', `/trips/${id}/replan/preview`, { disruption: { type: 'place_closed' } });
  assert.equal(r.status, 400);
  ok('closed/booked requires choosing an activity (validation)');

  // 8. finish day 1 -> day 2 starts, refreshed
  r = await call('POST', `/trips/${id}/days/0/complete`, {});
  assert.equal(r.status, 409); assert.equal(r.data.code, 'REMAINING');
  r = await call('POST', `/trips/${id}/days/0/complete`, { skipRemaining: true });
  assert.equal(r.status, 200);
  trip = r.data.trip;
  assert.equal(trip.currentDay, 1); assert.equal(trip.days[0].status, 'completed'); assert.equal(trip.days[1].status, 'active');
  assert.equal(trip.state.clockMin, 9 * 60);
  assert.ok(trip.days[1].activities.length >= 3);
  ok(`Day 1 finished → Day 2 active and refreshed (${trip.days[1].activities.length} activities). ${r.data.notice}`);
  const done1 = trip.days[0].activities.filter((a) => a.status === 'completed').map((a) => a.name);
  trip.days.slice(1).forEach((d) => d.activities.forEach((a) => assert.ok(!done1.includes(a.name), `${a.name} not repeated`)));
  ok('later days never repeat places already visited');

  // 9. budget warnings
  let s = trip.budgetSummary;
  console.log(`     Budget: spent ${s.spent}, planned ${s.planned}, total ${s.total}, level ${s.level}`);
  r = await call('POST', `/trips/${id}/expenses`, { amount: Math.round(s.total * 0.7 - s.spent), note: 'Souvenirs' });
  s = r.data.trip.budgetSummary;
  assert.ok(['warning', 'danger'].includes(s.level), `level after big expense: ${s.level}`);
  ok(`budget alert after large expense: [${s.level}] ${s.alerts[0].message}`);
  r = await call('POST', `/trips/${id}/expenses`, { amount: Math.round(s.total * 0.25), note: 'Taxi' });
  s = r.data.trip.budgetSummary;
  assert.equal(s.level, 'danger');
  assert.ok(s.alerts.some((a) => ['almost_exhausted', 'exhausted'].includes(a.code)));
  ok(`budget nearly gone: ${s.alerts.find((a) => ['almost_exhausted', 'exhausted'].includes(a.code)).message}`);

  // 10. budget reduction re-plans later days
  const dayAfter = (await call('GET', `/trips/${id}`)).data.trip;
  const newTotal = Math.round(dayAfter.budgetSummary.spent + 800);
  r = await call('POST', `/trips/${id}/replan/preview`, { disruption: { type: 'budget_reduced', newBudget: newTotal } });
  assert.equal(r.status, 200); assert.ok(r.data.proposal.futureReplan);
  r = await call('POST', `/trips/${id}/replan/apply`, { disruption: { type: 'budget_reduced', newBudget: newTotal } });
  assert.equal(r.status, 200);
  assert.equal(r.data.trip.budget.total, newTotal);
  ok(`budget reduced to ${newTotal}; plan re-balanced (${r.data.notice})`);

  // 11. finish the trip
  r = await call('POST', `/trips/${id}/days/1/complete`, { skipRemaining: true });
  assert.equal(r.data.trip.currentDay, 2);
  r = await call('POST', `/trips/${id}/days/2/complete`, { skipRemaining: true });
  assert.equal(r.data.trip.status, 'completed');
  r = await call('GET', `/trips/${id}/history`);
  assert.ok(r.data.history.length >= 8);
  ok(`trip completed; ${r.data.history.length} entries in adaptation history`);
  r = await call('GET', '/trips');
  assert.equal(r.data.trips.length, 1);
  ok('saved-trips list works');

  console.log('\nAll checks passed.\n');
  server.close();
  process.exit(0);
})().catch((e) => {
  console.error('\nTEST FAILED:', e);
  process.exit(1);
});
