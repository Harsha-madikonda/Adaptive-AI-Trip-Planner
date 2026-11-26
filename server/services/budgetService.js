/**
 * BUDGET SERVICE
 * Handles budget accounting, category breakdowns, per-person calculations,
 * and proactive spending alerts.
 *
 * Rules:
 * - spent = completed activities (entry/meal cost + travel) + logged extra expenses
 * - planned = activities still to do (entry/meal cost + travel)
 * - projected = spent + planned (plus optional accommodation estimate for multi-day trips)
 * - Category breakdown strictly matches the total components without double counting.
 */
const { CURRENCIES } = require('../config/constants');

const activityTotal = (a) => (Number(a.actualCost ?? a.cost) || 0) + (Number(a.travelCost) || 0);

function summarize(trip) {
  const budget = Number(trip.budget?.total) || Number(trip.input?.budget) || 0;
  const currency = trip.budget?.currency || trip.input?.currency || 'INR';
  const curMeta = CURRENCIES[currency] || CURRENCIES.INR;
  const symbol = trip.budget?.symbol || curMeta.symbol;
  const travelers = Math.max(1, Number(trip.input?.travelers) || 1);
  const daysCount = Array.isArray(trip.days) ? trip.days.length : 1;

  let spentActivities = 0;
  let spentFood = 0;
  let spentTransport = 0;

  let plannedActivities = 0;
  let plannedFood = 0;
  let plannedTransport = 0;

  (trip.days || []).forEach((d) => {
    (d.activities || []).forEach((a) => {
      const isMeal = !!a.meal;
      const baseCost = Number(a.actualCost ?? a.cost) || 0;
      const travel = Number(a.travelCost) || 0;

      if (a.status === 'completed') {
        if (isMeal) spentFood += baseCost;
        else spentActivities += baseCost;
        spentTransport += travel;
      } else if (a.status === 'planned' || a.status === 'in_progress') {
        if (isMeal) plannedFood += baseCost;
        else plannedActivities += baseCost;
        plannedTransport += travel;
      }
      // skipped activities do not incur costs
    });
  });

  const extra = (trip.expenses || []).reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const spent = spentActivities + spentFood + spentTransport + extra;
  const planned = plannedActivities + plannedFood + plannedTransport;
  const projected = spent + planned;
  const remaining = budget - spent;

  const pctSpent = budget > 0 ? (spent / budget) * 100 : 0;
  const pctProjected = budget > 0 ? (projected / budget) * 100 : 0;

  const fmt = (n) => `${symbol}${Math.round(n).toLocaleString('en-IN')}`;

  const alerts = [];
  if (pctSpent >= 100) {
    alerts.push({
      level: 'danger',
      code: 'exhausted',
      message: `Budget used up: you have spent ${fmt(spent)} of ${fmt(budget)}. Any further spending is over budget.`,
    });
  } else if (pctSpent >= 90) {
    alerts.push({
      level: 'danger',
      code: 'almost_exhausted',
      message: `Only ${fmt(remaining)} left (${Math.round(100 - pctSpent)}% of your budget). Choose free or low-cost activities from here.`,
    });
  }

  if (projected > budget && pctSpent < 100) {
    alerts.push({
      level: 'danger',
      code: 'over_projected',
      message: `The plan is projected to cost ${fmt(projected)}, which is ${fmt(projected - budget)} over your ${fmt(budget)} budget. Skip an activity or switch to cheaper options.`,
    });
  } else if (pctProjected >= 80 && pctSpent < 90) {
    alerts.push({
      level: 'warning',
      code: 'approaching',
      message: `Heads up: the plan will use ${Math.round(pctProjected)}% of your budget (${fmt(projected)} of ${fmt(budget)}).`,
    });
  }

  const level = alerts.some((a) => a.level === 'danger') ? 'danger' : alerts.length ? 'warning' : 'ok';

  // Cost breakdown by category
  const breakdown = {
    activities: Math.round(spentActivities + plannedActivities),
    food: Math.round(spentFood + plannedFood),
    transport: Math.round(spentTransport + plannedTransport),
    extras: Math.round(extra),
    spentActivities: Math.round(spentActivities),
    spentFood: Math.round(spentFood),
    spentTransport: Math.round(spentTransport),
    plannedActivities: Math.round(plannedActivities),
    plannedFood: Math.round(plannedFood),
    plannedTransport: Math.round(plannedTransport),
  };

  // Per-person stats
  const perPerson = {
    total: Math.round(budget / travelers),
    spent: Math.round(spent / travelers),
    planned: Math.round(planned / travelers),
    projected: Math.round(projected / travelers),
    remaining: Math.round(remaining / travelers),
    travelers,
  };

  return {
    total: Math.round(budget),
    symbol,
    currency,
    travelers,
    daysCount,
    spent: Math.round(spent),
    planned: Math.round(planned),
    extra: Math.round(extra),
    projected: Math.round(projected),
    remaining: Math.round(remaining),
    pctSpent: +pctSpent.toFixed(1),
    pctProjected: +pctProjected.toFixed(1),
    level,
    alerts,
    breakdown,
    perPerson,
  };
}

module.exports = { summarize, activityTotal };
