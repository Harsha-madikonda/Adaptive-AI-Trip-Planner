# Adaptive AI Trip Planner  (v2: complete version)
**A Context-Aware Real-Time Itinerary Optimization and Re-Planning System**
B.Tech CSE (AI/ML) Capstone Project

Plan a multi-day trip for **any city**, see it on a **live map** with **real place photos**, and when something changes
mid-trip (rain, a closed attraction, a delay, a smaller budget) the system **re-plans the rest of your day**, shows you
exactly what it would change and why, and only after **you save it** does the trip continue. Finish the day and the
**next day is refreshed** for what you actually spent and the latest forecast.

```
GENERATE -> MONITOR -> DETECT -> ANALYSE -> RE-OPTIMISE -> YOU REVIEW & SAVE -> CONTINUE -> NEXT DAY
```

## 1. What is real and what is estimated

| Feature | Source | Needs API key? |
|---|---|---|
| City search | OpenStreetMap **Nominatim** | No |
| Real places (attractions, museums, parks, malls, restaurants) with coordinates and opening hours | OpenStreetMap **Overpass API** | No |
| Live map + tiles | **Leaflet** + OpenStreetMap tiles | No |
| Road routes between stops | **OSRM** public demo server (falls back to straight lines) | No |
| Weather forecast (rain probability, temperature) | **Open-Meteo** | No |
| Place photos | **Wikipedia / Wikimedia** | No |
| Ticket / meal prices | **Estimated** from place category and currency (OpenStreetMap has no prices). Always shown as "est." | n/a |
| Disruptions: rain / heat / traffic from the *Report disruption* dialog | **Simulation**, labelled "Prototype Simulation" | n/a |
| Disruption from **Check live weather** | **Live Weather Data** (Open-Meteo), labelled as such | No |

Nothing simulated is ever presented as live data.

## 2. Features checklist (your requirements)

1. **Real places of the selected city**: queried from OpenStreetMap for whichever city you pick.
2. **Visible live map**: numbered markers per day, road route, popups, click a card or a marker to highlight both.
3. **Mid-trip disruption -> accurate adaptation -> save -> continue**: "Report disruption" or "Check live weather" opens a review screen with affected stops, scored alternatives, before/after, budget impact and an updated route. **Save updated plan & continue trip** applies it; **Discard** keeps the old plan.
4. **Multi-day flow**: finish Day 1 and Day 2 unlocks, re-planned using remaining budget + fresh forecast, never repeating visited places. Repeat until the last day, then a trip summary.
5. **Budget warnings**: warning when the plan will use 80%+ of the budget, alert when over budget, alert at 90% / 100% spent, plus a live budget bar. Log real expenses at any time.
6. **Professional UI**: photos, live map, cards, timeline, weather chips, responsive (works on phone).

No login / registration: everything is free and anonymous.

## 3. Run it

Requires **Node.js 18 or newer** (check with `node -v`) and an internet connection.

Open **two terminals** in the project folder (the one that contains `client` and `server`).

**Terminal 1: backend**
```
cd server
npm install
npm start
```
Wait for `Adaptive AI Trip Planner API running on http://localhost:5000`.

**Terminal 2: frontend**
```
cd client
npm install
npm run dev
```
Open **http://localhost:5173**

(Optional shortcut from the project root: `npm run setup`, then `npm run server` and `npm run client` in two terminals.)

Trips are saved automatically in `server/data/trips.json`, so they survive restarts. To use MongoDB instead, copy
`server/.env.example` to `server/.env` and set `MONGO_URI`.

## 4. Demo script (about 5 minutes)

1. Home: search **Hyderabad** (or any city), 3 days, budget 9000, interests History + Food -> **Generate my trip**.
2. Show the map, photos, opening hours, travel time and cost for each stop, and the budget bar.
3. Day 1: press **Done** on the first two stops.
4. Press **Check live weather**. If rain is forecast you get a real, labelled disruption; otherwise use **Report disruption -> Heavy rain** (labelled simulation).
5. In the review screen: the affected outdoor stop, 5 alternatives with the **six-factor score breakdown**, before vs after, budget impact, updated route. Optionally pick a different alternative.
6. **Save updated plan & continue trip**. The plan on the map changes and the trip carries on.
7. Open **History** to show every automatic decision.
8. Log a large expense to trigger the **budget warning**.
9. **Finish Day 1** -> Day 2 unlocks, refreshed for the remaining budget and the latest forecast. Repeat to the end for the summary.

## 5. How the adaptive engine works (`server/services/adaptiveEngine.js`)

`buildProposal()` is a **pure function** (it never modifies the trip until the user saves):

1. **Detect**: rain / heat / place closed / fully booked / traffic / running late / budget change.
2. **Identify affected stops** among the *remaining* ones only (completed, in-progress and skipped stops are locked). Rain: outdoor stops that end after the rain starts. Delay/traffic: stops that would now miss their opening hours or run past 22:00.
3. **Generate alternatives** from the real places of the city (not already used, not blocked, same kind: sight for sight, meal for meal; indoor only for rain/heat).
4. **Score each alternative (0-100 per factor)** using real distances and opening hours:

| Factor | Weight | Meaning |
|---|---|---|
| Preference match | 25% | overlap with your interests + place importance |
| Weather suitability | 20% | indoor vs outdoor for the conditions |
| Time feasibility | 15% | does it fit before the next stop |
| Budget feasibility | 15% | cost vs the stop it replaces and remaining headroom |
| Distance | 15% | distance from the previous stop |
| Opening hours | 10% | open for the whole visit at arrival time |

5. **Re-time** the rest of the day (travel time, opening hours, meal windows). Anything that still does not fit is replaced again or removed.
6. **Budget check**: before/after projected cost and warnings.
7. The user reviews, optionally chooses another alternative, then **saves**. Every step is written to the adaptation history.

Other modules: `planner.js` (day planning, haversine travel time/cost, per-weekday opening hours), `hoursService.js` (parses OSM
`opening_hours`), `budgetService.js` (spent/planned/projected + alerts), `placesService.js`, `weatherService.js`, `photoService.js`.

## 6. Tests

```
cd server
npm test
```
The end-to-end test runs the real API through the whole journey (create trip, progress, live rain, preview, save, other
disruptions, finish day, budget alerts, budget change, multi-day completion). Only the internet services are stubbed in the test,
so it runs offline.

## 7. Known limits (be upfront about these in your report)

* **Costs are estimates**, not real ticket prices. Opening hours come from OpenStreetMap where present; otherwise typical hours for the category are used and labelled "(typical)".
* **Place quality depends on OpenStreetMap coverage**: big cities are rich, small towns have fewer places. Photos exist only for places that have a Wikipedia page.
* The free public services (Overpass, Nominatim, OSRM) are rate-limited and sometimes slow: the **first trip creation can take 10-30 seconds**. If Overpass is busy, wait a minute and retry. If the live lookup fails for **Hyderabad**, a small built-in sample set is used and clearly labelled "OFFLINE SAMPLE DATA". Other cities show an error instead of fake data.
* Weather forecasts cover roughly the next 16 days, so for later dates the forecast chip shows "unavailable" (simulation still works).
* The trip clock is virtual: it advances to the end of the last stop you mark Done. (A production version would use the device clock and GPS.)
* Re-planning is allowed for the **current day**; later days are refreshed automatically when the previous day finishes or the budget changes.

## 8. Project structure

```
adaptive-ai-trip-planner/
├── server/
│   ├── app.js, server.js
│   ├── config/constants.js        currencies, categories, scoring weights
│   ├── routes/api.js
│   ├── services/
│   │   ├── tripService.js         create trip, live actions, multi-day progression
│   │   ├── adaptiveEngine.js      detection, scoring, re-planning proposal  <-- core
│   │   ├── planner.js             itinerary + re-timing (pure functions)
│   │   ├── placesService.js       OpenStreetMap Overpass
│   │   ├── geoService.js          city search (Nominatim)
│   │   ├── weatherService.js      Open-Meteo forecast + rain/heat assessment
│   │   ├── photoService.js        Wikipedia photos
│   │   ├── hoursService.js        opening-hours parser
│   │   └── budgetService.js       budget summary + warnings
│   ├── repository/tripRepository.js   JSON file (default) or MongoDB
│   ├── data/samplePlaces.js       offline fallback (Hyderabad only)
│   └── test/                      e2e test + stubs
└── client/src/
    ├── pages/Home.jsx, Trip.jsx
    └── components/                MapView, ActivityCard, BudgetPanel, ReplanModal, DisruptionModal, ...
```
