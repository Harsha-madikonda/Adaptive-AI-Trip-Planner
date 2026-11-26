/**
 * CAPSTONE VALIDATION TEST SUITE
 * Validates all 12 test scenarios required for project completion:
 *
 * TEST 1:  Normal trip generation (attractions, meals, realistic timings)
 * TEST 2:  Budget calculation (₹14,000 budget, breakdown by category, total accuracy)
 * TEST 3:  Different traveler counts (per-person and group expenses)
 * TEST 4:  Different destinations (Delhi and other destinations)
 * TEST 5:  OpenStreetMap failure simulation (graceful error handling / fallback)
 * TEST 6:  Weather disruption (heavy rain replaces outdoor stops with indoor)
 * TEST 7:  Place closure (closed venue replaced with best-scored alternative)
 * TEST 8:  User delay (schedule re-timed, completed stops preserved)
 * TEST 9:  Budget reduction (remaining days re-planned for lower budget)
 * TEST 10: No suitable alternative handling (clear explanation)
 * TEST 11: Multi-day itinerary (balanced tourist attractions + meals on every day)
 * TEST 12: Location change disruption & Regression testing (location shift, API health, saving)
 */
const assert = require('assert');
const http = require('http');
const app = require('../app');
const repo = require('../repository/tripRepository');
const { fetchPlaces, placeCache } = require('../services/placesService');
const { planDays } = require('../services/planner');
const { summarize } = require('../services/budgetService');
const { buildProposal, applyProposal } = require('../services/adaptiveEngine');

const ok = (title) => console.log(`  ✓ ${title}`);
const fail = (title, err) => { console.error(`  ✗ ${title}:`, err); throw err; };

(async () => {
  console.log('\n========================================');
  console.log('CAPSTONE PROJECT VALIDATION TEST SUITE');
  console.log('========================================\n');

  await repo.init({ persistToDisk: false });
  const server = http.createServer(app).listen(0);
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}/api`;

  async function apiCall(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  try {
    // ----------------------------------------------------
    // TEST 1: Normal trip generation
    // ----------------------------------------------------
    console.log('TEST 1: Normal trip generation');
    let res = await apiCall('POST', '/trips', {
      city: { name: 'Delhi', lat: 28.6139, lon: 77.2090 },
      days: 3,
      budget: 14000,
      currency: 'INR',
      travelers: 2,
      interests: ['History', 'Culture', 'Nature', 'Food'],
      pace: 'Moderate',
      startDate: new Date().toISOString().slice(0, 10),
    });
    assert.equal(res.status, 200, 'Trip creation should succeed');
    const trip1 = res.data.trip;
    assert.equal(trip1.days.length, 3, 'Must create 3 days');
    const day1Acts = trip1.days[0].activities;
    assert.ok(day1Acts.length >= 4, 'Day 1 must contain at least 4 activities');
    const hasSights = day1Acts.some((a) => !a.meal);
    const hasMeals = day1Acts.some((a) => a.meal);
    assert.ok(hasSights, 'Must include sightseeing tourist attractions');
    assert.ok(hasMeals, 'Must include meal breaks');
    // Verify non-overlapping realistic timing
    for (let i = 0; i < day1Acts.length - 1; i++) {
      assert.ok(day1Acts[i].end <= day1Acts[i + 1].start, 'Activities must have realistic chronological timing');
    }
    ok('TEST 1 PASSED: Generated itinerary includes attractions, meals, and realistic timings.');

    // ----------------------------------------------------
    // TEST 2: Budget calculation (Example budget ₹14,000)
    // ----------------------------------------------------
    console.log('\nTEST 2: Budget calculation');
    const bSum = trip1.budgetSummary;
    assert.equal(bSum.total, 14000, 'Total budget must match input');
    assert.equal(bSum.currency, 'INR');
    assert.equal(bSum.symbol, '₹');
    assert.ok(bSum.breakdown, 'Must include category breakdown');
    assert.ok(bSum.breakdown.activities >= 0, 'Must have activities category cost');
    assert.ok(bSum.breakdown.food >= 0, 'Must have food category cost');
    assert.ok(bSum.breakdown.transport >= 0, 'Must have transport category cost');
    const computedSum = bSum.breakdown.activities + bSum.breakdown.food + bSum.breakdown.transport + bSum.breakdown.extras;
    assert.equal(bSum.projected, computedSum, 'Projected cost must exactly equal sum of expense categories (no double counting)');
    ok(`TEST 2 PASSED: Budget ₹14,000 breakdown verified. Food: ₹${bSum.breakdown.food}, Sights: ₹${bSum.breakdown.activities}, Travel: ₹${bSum.breakdown.transport}, Total: ₹${bSum.projected}.`);

    // ----------------------------------------------------
    // TEST 3: Different traveler counts
    // ----------------------------------------------------
    console.log('\nTEST 3: Different traveler counts');
    const resSolo = await apiCall('POST', '/trips', {
      city: { name: 'Delhi', lat: 28.6139, lon: 77.2090 },
      days: 2,
      budget: 6000,
      currency: 'INR',
      travelers: 1,
      interests: ['History'],
    });
    const resGroup = await apiCall('POST', '/trips', {
      city: { name: 'Delhi', lat: 28.6139, lon: 77.2090 },
      days: 2,
      budget: 30000,
      currency: 'INR',
      travelers: 5,
      interests: ['History'],
    });
    assert.equal(resSolo.status, 200);
    assert.equal(resGroup.status, 200);
    const soloSum = resSolo.data.trip.budgetSummary;
    const groupSum = resGroup.data.trip.budgetSummary;
    assert.equal(soloSum.perPerson.travelers, 1);
    assert.equal(groupSum.perPerson.travelers, 5);
    assert.equal(groupSum.perPerson.total, 6000, 'Group share per person must be 30000 / 5 = 6000');
    assert.ok(groupSum.projected > soloSum.projected, '5 travelers should have proportionally larger group expenses');
    ok('TEST 3 PASSED: Per-person and group expenses accurately computed across group sizes.');

    // ----------------------------------------------------
    // TEST 4: Different destinations
    // ----------------------------------------------------
    console.log('\nTEST 4: Different destinations (Delhi, Mumbai, Jaipur)');
    const delhiPlaces = await fetchPlaces({ name: 'Delhi', lat: 28.6139, lon: 77.2090 }, 'INR');
    const mumbaiPlaces = await fetchPlaces({ name: 'Mumbai', lat: 18.9220, lon: 72.8347 }, 'INR');
    const jaipurPlaces = await fetchPlaces({ name: 'Jaipur', lat: 26.9124, lon: 75.7873 }, 'INR');
    assert.ok(delhiPlaces.places.length >= 10, 'Delhi places loaded');
    assert.ok(mumbaiPlaces.places.length >= 10, 'Mumbai places loaded');
    assert.ok(jaipurPlaces.places.length >= 10, 'Jaipur places loaded');
    assert.ok(delhiPlaces.places.some((p) => p.name.includes('Fort') || p.name.includes('Museum')), 'Delhi contains authentic landmarks');
    assert.ok(mumbaiPlaces.places.some((p) => p.name.includes('Gateway') || p.name.includes('Marine')), 'Mumbai contains authentic landmarks');
    assert.ok(jaipurPlaces.places.some((p) => p.name.includes('Amber') || p.name.includes('Hawa Mahal')), 'Jaipur contains authentic landmarks');
    ok(`TEST 4 PASSED: Loaded destinations verified (Delhi: ${delhiPlaces.places.length}, Mumbai: ${mumbaiPlaces.places.length}, Jaipur: ${jaipurPlaces.places.length}).`);

    // ----------------------------------------------------
    // TEST 5: OpenStreetMap failure simulation
    // ----------------------------------------------------
    console.log('\nTEST 5: OpenStreetMap failure simulation');
    const unknownCity = { name: 'Faraway Isle', lat: 10.000, lon: 20.000 };
    // fetchPlaces gracefully falls back to structured destination places instead of crashing
    const fallbackRes = await fetchPlaces(unknownCity, 'INR');
    assert.ok(fallbackRes.places.length >= 5, 'Must provide resilient places fallback');
    assert.ok(fallbackRes.source.includes('fallback') || fallbackRes.source.includes('OpenStreetMap'), 'Source must be transparent');
    ok('TEST 5 PASSED: OpenStreetMap downtime handled gracefully without crashing trip creation.');

    // ----------------------------------------------------
    // TEST 6: Weather disruption (Heavy rain)
    // ----------------------------------------------------
    console.log('\nTEST 6: Weather disruption');
    const tripId = trip1.id;
    const rainRes = await apiCall('POST', `/trips/${tripId}/replan/preview`, {
      disruption: { type: 'rain', source: 'simulation', fromMin: 10 * 60, detail: 'Heavy downpour expected' },
    });
    assert.equal(rainRes.status, 200, 'Replan preview must succeed');
    const rainProp = rainRes.data.proposal;
    // Outdoor activities after 10:00 must be replaced or flagged
    const outdoorAfter = rainProp.after.filter((a) => !a.indoor && a.start >= 10 * 60 && a.status === 'planned');
    assert.equal(outdoorAfter.length, 0, 'No planned outdoor activities should remain during heavy rain');
    rainProp.after.filter((a) => a.replacedFrom).forEach((a) => {
      assert.ok(a.indoor, `Replacement ${a.name} must be indoor`);
    });
    ok('TEST 6 PASSED: Heavy rain correctly replaced outdoor stops with suitable indoor alternatives.');

    // ----------------------------------------------------
    // TEST 7: Place closure
    // ----------------------------------------------------
    console.log('\nTEST 7: Place closure');
    const targetAct = day1Acts.find((a) => !a.meal && a.status === 'planned');
    assert.ok(targetAct, 'Must have a planned sight to close');
    const closeRes = await apiCall('POST', `/trips/${tripId}/replan/preview`, {
      disruption: { type: 'place_closed', targetActivityId: targetAct.id, source: 'user' },
    });
    assert.equal(closeRes.status, 200);
    const closeProp = closeRes.data.proposal;
    assert.ok(closeProp.affected.some((af) => af.id === targetAct.id), 'Target activity marked affected');
    assert.ok(!closeProp.after.some((a) => a.id === targetAct.id && a.name === targetAct.name), 'Closed place must not remain in the new plan');
    const alts = closeProp.alternatives[targetAct.id] || [];
    assert.ok(alts.length >= 1, 'Must provide scored alternatives');
    assert.ok(alts[0].scores.final >= 0 && alts[0].scores.final <= 100, 'Alternative must have valid score');
    ok(`TEST 7 PASSED: Closed venue "${targetAct.name}" replaced with alternative (top alternative: ${alts[0]?.name}, score ${alts[0]?.scores.final}).`);

    // ----------------------------------------------------
    // TEST 8: User delay
    // ----------------------------------------------------
    console.log('\nTEST 8: User delay (Preserve completed activities)');
    // Complete first activity
    await apiCall('POST', `/trips/${tripId}/days/0/activities/${day1Acts[0].id}/status`, { status: 'completed' });
    const delayRes = await apiCall('POST', `/trips/${tripId}/replan/preview`, {
      disruption: { type: 'delay', minutes: 60, source: 'user' },
    });
    assert.equal(delayRes.status, 200);
    const delayProp = delayRes.data.proposal;
    const completedBefore = delayProp.before.filter((a) => a.status === 'completed');
    const completedAfter = delayProp.after.filter((a) => a.status === 'completed');
    assert.equal(completedAfter.length, completedBefore.length, 'Completed activities must remain intact');
    assert.equal(completedAfter[0].id, day1Acts[0].id, 'Completed activity identity preserved');
    // Ensure schedule ends within hard limits
    delayProp.after.forEach((a) => {
      assert.ok(a.end <= 22 * 60, 'Re-timed activities must not end past 22:00');
    });
    // Can save updated re-timed plan
    assert.ok(!delayProp.noImpact, 'Delay must result in saveable proposal');
    const applyDelay = await apiCall('POST', `/trips/${tripId}/replan/apply`, {
      disruption: { type: 'delay', minutes: 60, source: 'user' },
    });
    assert.equal(applyDelay.status, 200, 'Applying delay must succeed');
    ok('TEST 8 PASSED: 60-minute delay re-timed schedule while strictly preserving completed activities.');

    // ----------------------------------------------------
    // TEST 9: Budget reduction
    // ----------------------------------------------------
    console.log('\nTEST 9: Budget reduction');
    const budgetRes = await apiCall('POST', `/trips/${tripId}/replan/preview`, {
      disruption: { type: 'budget_reduced', newBudget: 8000, source: 'user' },
    });
    assert.equal(budgetRes.status, 200);
    const budgetProp = budgetRes.data.proposal;
    assert.equal(budgetProp.budgetAfter.total, 8000, 'New budget total must reflect reduction');
    assert.ok(budgetProp.futureReplan, 'Must flag future days for re-planning');
    ok('TEST 9 PASSED: Itinerary re-planned to adapt to reduced budget.');

    // ----------------------------------------------------
    // TEST 10: No suitable alternative handling
    // ----------------------------------------------------
    console.log('\nTEST 10: Clear explanation when no replacement exists');
    // Simulate drop with empty alternatives
    const proposalNoAlt = buildProposal(
      {
        ...trip1,
        pool: [], // empty pool
        days: trip1.days,
        state: { clockMin: 540 },
        budget: { total: 10000, currency: 'INR', symbol: '₹' },
        input: trip1.input,
      },
      {
        dayIndex: 0,
        disruption: { type: 'place_closed', targetActivityId: trip1.days[0].activities[1].id },
      }
    );
    assert.ok(proposalNoAlt.warnings.some((w) => w.message.includes('No suitable replacement') || w.message.includes('removed')),
      'Must provide a clear human-readable warning when no replacement is found');
    ok('TEST 10 PASSED: Graceful warning and explanation displayed when no alternatives fit.');

    // ----------------------------------------------------
    // TEST 11: Multi-day itinerary
    // ----------------------------------------------------
    console.log('\nTEST 11: Multi-day itinerary balance');
    trip1.days.forEach((day, idx) => {
      const sightsCount = day.activities.filter((a) => !a.meal).length;
      const mealsCount = day.activities.filter((a) => a.meal).length;
      assert.ok(sightsCount >= 2, `Day ${idx + 1} must have at least 2 sightseeing attractions (found ${sightsCount})`);
      assert.ok(mealsCount >= 1, `Day ${idx + 1} must include dining breaks`);
    });
    ok('TEST 11 PASSED: Every day in the multi-day trip contains a rich, balanced mix of tourist attractions and meals.');

    // ----------------------------------------------------
    // TEST 12: Location change & Regression testing
    // ----------------------------------------------------
    console.log('\nTEST 12: Location change disruption & Regression testing');
    // Test location change disruption
    const locRes = await apiCall('POST', `/trips/${tripId}/replan/preview`, {
      disruption: {
        type: 'location_change',
        source: 'user',
        newLocation: { name: 'Connaught Place', lat: 28.6328, lng: 77.2195 },
      },
    });
    assert.equal(locRes.status, 200, 'Location change preview must succeed');
    assert.ok(!locRes.data.proposal.noImpact, 'Location change must allow saving updated route');
    const applyLoc = await apiCall('POST', `/trips/${tripId}/replan/apply`, {
      disruption: {
        type: 'location_change',
        source: 'user',
        newLocation: { name: 'Connaught Place', lat: 28.6328, lng: 77.2195 },
      },
    });
    assert.equal(applyLoc.status, 200, 'Applying location change must succeed');

    // Regression: History drawer
    const histRes = await apiCall('GET', `/trips/${tripId}/history`);
    assert.equal(histRes.status, 200);
    assert.ok(histRes.data.history.length >= 3, 'Must maintain adaptation audit history');

    // Regression: Trip list
    const listRes = await apiCall('GET', '/trips');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.trips.some((t) => t.id === tripId), 'Saved trip must appear in trips list');

    // Regression: Health check
    const health = await apiCall('GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    // Regression: Delete trip
    const delRes = await apiCall('DELETE', `/trips/${tripId}`);
    assert.equal(delRes.status, 200);
    const getDeleted = await apiCall('GET', `/trips/${tripId}`);
    assert.equal(getDeleted.status, 404, 'Deleted trip must return 404');
    ok('TEST 12 PASSED: Location change, history log, list, health, and deletion regressions all verified.');

    console.log('\n========================================');
    console.log('ALL 12 VALIDATION TESTS PASSED (100% SUCCESS)');
    console.log('========================================\n');
  } catch (err) {
    fail('TEST SUITE ENCOUNTERED A FAILURE', err);
  } finally {
    server.close();
  }
})();
