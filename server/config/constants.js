/**
 * Static configuration: currencies, place categories, planning limits.
 * Costs are ESTIMATES (OpenStreetMap does not carry ticket prices); they are
 * derived from the category and a per-currency price level, and labelled
 * "estimated" in the UI.
 */
const CURRENCIES = {
  INR: { symbol: '₹', meal: 300, entry: 100, perKm: 12, label: 'Indian Rupee (₹)' },
  USD: { symbol: '$', meal: 18, entry: 12, perKm: 1.6, label: 'US Dollar ($)' },
  EUR: { symbol: '€', meal: 17, entry: 10, perKm: 1.5, label: 'Euro (€)' },
  GBP: { symbol: '£', meal: 15, entry: 9, perKm: 1.4, label: 'British Pound (£)' },
};

const h = (a, b) => [a * 60, b * 60];

// fee = multiple of the currency's "entry" price; hours = typical opening window (minutes)
const CATEGORIES = {
  museum:     { label: 'Museum',           interests: ['History', 'Culture'],                   indoor: true,  duration: 90,  fee: 1,   hours: h(10, 17),  icon: '🏛️' },
  gallery:    { label: 'Art Gallery',      interests: ['Culture'],                              indoor: true,  duration: 60,  fee: 0.6, hours: h(11, 18),  icon: '🖼️' },
  historic:   { label: 'Historic Site',    interests: ['History', 'Culture'],                   indoor: false, duration: 75,  fee: 0.6, hours: h(9, 17.5), icon: '🏰' },
  worship:    { label: 'Place of Worship', interests: ['Culture', 'History'],                   indoor: false, duration: 45,  fee: 0,   hours: h(6, 20),   icon: '🛕' },
  park:       { label: 'Park / Garden',    interests: ['Nature'],                               indoor: false, duration: 60,  fee: 0.2, hours: h(6, 20),   icon: '🌳' },
  viewpoint:  { label: 'Viewpoint',        interests: ['Nature', 'Adventure'],                  indoor: false, duration: 40,  fee: 0,   hours: h(0, 24),   icon: '🌅' },
  zoo:        { label: 'Zoo / Wildlife',   interests: ['Nature', 'Entertainment', 'Adventure'], indoor: false, duration: 150, fee: 2,   hours: h(9, 17),   icon: '🦁' },
  themepark:  { label: 'Theme Park',       interests: ['Entertainment', 'Adventure'],           indoor: false, duration: 240, fee: 6,   hours: h(10, 18),  icon: '🎢' },
  aquarium:   { label: 'Aquarium',         interests: ['Entertainment', 'Nature'],              indoor: true,  duration: 90,  fee: 2,   hours: h(10, 18),  icon: '🐠' },
  mall:       { label: 'Shopping',         interests: ['Shopping', 'Entertainment'],            indoor: true,  duration: 90,  fee: 0,   hours: h(10, 22),  icon: '🛍️' },
  attraction: { label: 'Attraction',       interests: ['Culture', 'Entertainment'],             indoor: false, duration: 60,  fee: 0.5, hours: h(9, 18),   icon: '📍' },
  restaurant: { label: 'Restaurant',       interests: ['Food'],                                 indoor: true,  duration: 60,  fee: 0,   hours: h(11, 23),  icon: '🍽️', meal: true, mealCost: 1 },
  cafe:       { label: 'Café',             interests: ['Food'],                                 indoor: true,  duration: 45,  fee: 0,   hours: h(8, 22),   icon: '☕', meal: true, mealCost: 0.5 },
};

const LIMITS = {
  DAY_START: 9 * 60,
  DAY_PLAN_END: 20 * 60 + 30, // planner does not start new sights after this
  DAY_HARD_END: 22 * 60,      // nothing may end after this
  LUNCH_FROM: 12 * 60,
  DINNER_FROM: 18 * 60 + 30,
  ROAD_FACTOR: 1.3,           // straight-line -> approximate road distance
  CITY_SPEED_KMH: 22,
};

// Transparent scoring weights used by the adaptive engine (shown in the UI)
const WEIGHTS = { preference: 0.25, weather: 0.2, time: 0.15, budget: 0.15, distance: 0.15, hours: 0.1 };

module.exports = { CURRENCIES, CATEGORIES, LIMITS, WEIGHTS };
