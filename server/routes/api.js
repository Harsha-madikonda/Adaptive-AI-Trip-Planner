const express = require('express');
const svc = require('../services/tripService');
const { searchCities } = require('../services/geoService');
const { CURRENCIES, WEIGHTS } = require('../config/constants');
const { DISRUPTIONS } = require('../services/adaptiveEngine');
const repo = require('../repository/tripRepository');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).then((r) => r !== undefined && res.json(r)).catch(next);

router.get('/health', wrap(async () => ({ status: 'ok', storage: repo.getMode() })));
router.get('/meta', wrap(async () => ({
  currencies: Object.entries(CURRENCIES).map(([code, c]) => ({ code, symbol: c.symbol, label: c.label })),
  disruptions: DISRUPTIONS, weights: WEIGHTS,
})));

router.get('/geo/search', wrap(async (req) => {
  try { return { results: await searchCities(req.query.q) }; }
  catch (e) { throw svc.httpError(503, 'City search is unavailable right now (could not reach OpenStreetMap).'); }
}));

router.get('/trips', wrap(async () => ({ trips: await svc.listTrips() })));
router.post('/trips', wrap(async (req) => ({ trip: await svc.createTrip(req.body) })));
router.get('/trips/:id', wrap(async (req) => ({ trip: await svc.getTrip(req.params.id) })));
router.delete('/trips/:id', wrap(async (req) => { await svc.deleteTrip(req.params.id); return { ok: true }; }));
router.get('/trips/:id/history', wrap(async (req) => ({ history: await svc.getHistory(req.params.id) })));

router.post('/trips/:id/days/:day/activities/:aid/status', wrap(async (req) => ({
  trip: await svc.setActivityStatus(req.params.id, Number(req.params.day), req.params.aid, req.body.status, req.body.actualCost),
})));
router.post('/trips/:id/days/:day/complete', wrap((req) => svc.completeDay(req.params.id, Number(req.params.day), !!req.body.skipRemaining)));
router.post('/trips/:id/expenses', wrap(async (req) => ({ trip: await svc.addExpense(req.params.id, req.body) })));
router.post('/trips/:id/weather/check', wrap((req) => svc.checkWeather(req.params.id)));
router.post('/trips/:id/replan/preview', wrap(async (req) => ({ proposal: await svc.previewReplan(req.params.id, req.body) })));
router.post('/trips/:id/replan/apply', wrap((req) => svc.applyReplan(req.params.id, req.body)));

module.exports = router;
