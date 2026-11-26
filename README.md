# Adaptive AI Trip Planner (V2)

### A Context-Aware Real-Time Itinerary Optimization and Re-Planning System

**B.Tech CSE (AI/ML) – Capstone Project | Academic Year 2026–2027**

---

## Project Overview

The **Adaptive AI Trip Planner** is an intelligent, context-aware travel planning system designed to generate, monitor, and dynamically optimize multi-day travel itineraries.

Unlike traditional trip planners that generate a fixed itinerary, this system adapts to changing real-world conditions during a trip. When unexpected situations such as rain, extreme heat, attraction closures, traffic delays, or budget changes occur, the system evaluates the remaining itinerary and proposes an optimized alternative plan.

Users can review the proposed modifications, understand why changes are recommended, and decide whether to save or discard them. Once a travel day is completed, the next day's itinerary is automatically refreshed using the remaining budget and the latest available weather forecast.

The application supports trip planning for different cities, displays real places on an interactive map, provides available place photographs, and estimates travel and activity expenses.

### Core Workflow

```text
GENERATE
    ↓
MONITOR
    ↓
DETECT DISRUPTION
    ↓
ANALYSE IMPACT
    ↓
RE-OPTIMISE ITINERARY
    ↓
USER REVIEWS PROPOSAL
    ↓
SAVE OR DISCARD
    ↓
CONTINUE TRIP
    ↓
REFRESH NEXT DAY
```

---

## 1. Key Features

### 1.1 Intelligent Multi-Day Trip Planning

- Generate travel itineraries for different cities.
- Select the number of travel days and total budget.
- Choose interests such as history, food, nature, shopping, and sightseeing.
- Discover real attractions, museums, parks, malls, and restaurants.
- Organize activities into day-wise schedules.

### 1.2 Interactive Live Map

- Display selected destinations using Leaflet and OpenStreetMap.
- Show numbered markers for itinerary locations.
- Display road routes using the OSRM routing service when available.
- Fall back to straight-line routes when road routing is unavailable.
- Highlight corresponding map markers and activity cards when selected.
- Display place information through map popups.

### 1.3 Adaptive Itinerary Re-Planning

The main feature of this project is its ability to adapt an existing itinerary when travel conditions change.

Supported disruption scenarios include:

- Heavy rain
- Extreme heat
- Attraction closure
- Fully booked places
- Traffic delays
- Running late
- Budget reduction

When a disruption is detected, the system:

1. Identifies affected activities in the remaining itinerary.
2. Finds suitable alternative destinations.
3. Evaluates alternatives using multiple scoring factors.
4. Recalculates the remaining schedule.
5. Estimates the updated budget.
6. Presents the proposed changes for user review.
7. Applies the changes only after the user saves the proposal.

**Important:** Completed, in-progress, and skipped activities are protected from automatic replacement.

### 1.4 Multi-Day Trip Progression

- Complete activities using the Done option.
- Unlock subsequent travel days after finishing the current day.
- Refresh the next day's itinerary based on remaining budget and the latest forecast.
- Avoid repeating previously visited destinations.
- Continue until all planned days are completed.
- Generate a final trip summary.

### 1.5 Budget Management

- Display total trip budget and current spending.
- Estimate expenses for activities and meals.
- Show projected expenses for the itinerary.
- Warn when planned expenses reach 80% or more of the budget.
- Display alerts when spending reaches 90% or 100%.
- Notify users when the budget is exceeded.
- Allow users to record actual expenses during the trip.

### 1.6 Weather Monitoring

- Retrieve weather forecasts using Open-Meteo.
- Display available temperature and precipitation information.
- Support live-weather-based disruption assessment.
- Allow users to report simulated disruptions when testing the adaptive functionality.

### 1.7 Place Photos and Information

- Retrieve available destination photographs from Wikipedia/Wikimedia.
- Display attraction details and available opening hours.
- Use typical category-based opening hours when actual opening-hour information is unavailable.

### 1.8 Adaptation History

- Maintain a history of itinerary adaptations.
- Record disruption details and proposed decisions.
- Help users understand how and why their travel plans changed.

### 1.9 Responsive User Interface

- Modern and user-friendly interface.
- Day-wise activity cards and itinerary timeline.
- Interactive map and destination photographs.
- Weather indicators and budget panels.
- Responsive design for desktop and mobile devices.

### 1.10 Free and Anonymous Usage

- No login or registration required.
- No paid API keys required for the listed public data sources.
- Trips are stored locally using the configured backend repository.

---

## 2. Real Data Sources and Estimated Information

The application integrates multiple public services to retrieve geographical, weather, routing, and destination information.

| Feature                | Technology / Data Source   | API Key Required |
| ---------------------- | -------------------------- | ---------------- |
| City search            | OpenStreetMap Nominatim    | No               |
| Places and coordinates | OpenStreetMap Overpass API | No               |
| Place opening hours    | OpenStreetMap data         | No               |
| Interactive map        | Leaflet                    | No               |
| Map tiles              | OpenStreetMap              | No               |
| Road routes            | OSRM public demo server    | No               |
| Weather forecasts      | Open-Meteo                 | No               |
| Place photographs      | Wikipedia / Wikimedia      | No               |
| Ticket and meal prices | Category-based estimates   | Not applicable   |
| Reported disruptions   | Prototype simulation       | Not applicable   |

### Real Data vs Simulation

The project distinguishes between actual external information, estimated values, and simulated testing scenarios.

**Real external data:**

- City coordinates and geographical information.
- Available attractions and destination details.
- Weather forecasts.
- Available map information and road routes.
- Available Wikipedia/Wikimedia photographs.

**Estimated information:**

- Ticket prices.
- Meal costs.
- Some typical opening hours.
- Travel expenses where exact pricing is unavailable.

Estimated costs are displayed as estimates and should not be treated as confirmed ticket or meal prices.

**Simulated information:**

- Disruptions submitted through the Report Disruption dialog, such as heavy rain, heat, or traffic.
- These scenarios are labelled as Prototype Simulation.

The Check Live Weather functionality uses Open-Meteo data and is distinguished from manually simulated disruptions.

**The system does not intentionally present simulated disruption reports as live external events.**

---

## 3. Adaptive Re-Planning Engine

The adaptive engine is the core component of this project.

**Main file:** `server/services/adaptiveEngine.js`

The engine uses the `buildProposal()` function to generate an optimized itinerary proposal without directly modifying the saved trip.

Changes are applied only after the user confirms and saves the proposal.

### 3.1 Disruption Detection

The system identifies different situations that may affect the existing itinerary:

- Rain and extreme heat.
- Attraction closures.
- Fully booked destinations.
- Traffic delays.
- Running behind schedule.
- Changes in the available budget.

### 3.2 Identifying Affected Activities

The engine evaluates only the remaining activities of the current day.

Examples:

- Rain affects outdoor activities scheduled during the affected weather period.
- Extreme heat can affect outdoor destinations.
- Delays can affect activities that may miss their opening hours.
- Activities that would extend beyond the supported daily schedule can be reconsidered.

Completed, in-progress, and skipped activities remain protected.

### 3.3 Alternative Destination Selection

The system searches for alternative destinations using available places from the selected city.

Alternative selection considers:

- Previously visited destinations.
- Blocked or unavailable destinations.
- Destination category.
- User interests.
- Weather suitability.
- Available time.
- Budget constraints.

For rain and heat disruptions, suitable indoor alternatives are preferred.

### 3.4 Six-Factor Alternative Scoring

Each alternative destination is evaluated using six factors.

| Factor              |   Weight | Description                                       |
| ------------------- | -------: | ------------------------------------------------- |
| Preference Match    |      25% | Matches user interests and destination importance |
| Weather Suitability |      20% | Suitable for current weather conditions           |
| Time Feasibility    |      15% | Fits within the available schedule                |
| Budget Feasibility  |      15% | Fits the activity cost and remaining budget       |
| Distance            |      15% | Distance from the previous destination            |
| Opening Hours       |      10% | Available during the planned visiting time        |
| **Total**           | **100%** |                                                   |

Each factor contributes to an overall alternative score out of 100.

The highest-scoring suitable alternatives can then be presented to the user.

### 3.5 Itinerary Re-Timing

After selecting alternatives, the system recalculates the remaining schedule by considering:

- Estimated travel time.
- Destination opening hours.
- Meal windows.
- Remaining visit durations.
- Daily schedule constraints.

Activities that cannot reasonably fit into the remaining schedule may be replaced or removed.

### 3.6 Budget Impact Analysis

The engine compares the projected expenses before and after re-planning.

It considers:

- Existing planned expenses.
- Estimated alternative costs.
- Actual expenses already recorded.
- Remaining available budget.
- Budget warning thresholds.

### 3.7 User Approval

The proposed changes are displayed before they are applied.

Users can:

- Review affected activities.
- Compare original and proposed itineraries.
- View alternative scores.
- Understand budget changes.
- Select a different alternative when available.
- Save the updated plan.
- Discard the proposal and retain the existing itinerary.

This ensures that the user remains in control of itinerary modifications.

---

## 4. Technology Stack

### Frontend

- React.js
- JavaScript
- HTML5
- CSS3
- Vite
- Leaflet
- React Leaflet

### Backend

- Node.js
- Express.js
- REST API

### External Data Services

- OpenStreetMap Nominatim
- OpenStreetMap Overpass API
- Open-Meteo
- OSRM
- Wikipedia / Wikimedia

### Data Storage

- JSON file-based storage by default.
- Optional MongoDB integration.

### Development and Testing

- Visual Studio Code
- npm
- Git
- GitHub
- Node.js test runner

---

## 5. Project Installation and Execution

### Prerequisites

Install the following:

- Node.js version 18 or newer.
- npm (included with Node.js).
- Git.
- Internet connection.

Verify your Node.js installation:

```bash
node -v
npm -v
```

### Step 1: Clone the Repository

```bash
git clone https://github.com/Harsha-madikonda/Adaptive-AI-Trip-Planner.git
```

Navigate into the project directory:

```bash
cd Adaptive-AI-Trip-Planner
```

### Step 2: Install Dependencies

Open a terminal in the project root.

Install the root dependencies if required:

```bash
npm install
```

Install backend dependencies:

```bash
cd server
npm install
```

### Step 3: Start the Backend

From the `server` directory, run:

```bash
npm start
```

Expected startup message:

```text
Adaptive AI Trip Planner API running on http://localhost:5000
```

Keep this terminal running.

### Step 4: Start the Frontend

Open a second terminal in the project root:

```bash
cd client
npm install
npm run dev
```

The Vite development server should start.

Open the application in your browser:

```text
http://localhost:5173
```

### Optional: Root-Level Scripts

The project may also support the following root-level commands:

```bash
npm run setup
```

Start the backend and frontend in separate terminals:

```bash
npm run server
```

```bash
npm run client
```

### Data Storage

By default, trips are stored in:

```text
server/data/trips.json
```

To use MongoDB instead:

1. Copy `server/.env.example`.
2. Create a file named `server/.env`.
3. Configure the `MONGO_URI` value with your MongoDB connection string.
4. Restart the backend.

Do not upload real database credentials or other secrets to GitHub.

---

## 6. Five-Minute Project Demonstration

The following demonstration showcases the main functionality of the application.

| Step | Demonstration                                                      | Expected Result                                                                              |
| ---- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 1    | Search for Hyderabad or another supported city                     | City and available destinations are retrieved                                                |
| 2    | Select 3 days, budget 9000, and interests such as History and Food | Trip preferences are configured                                                              |
| 3    | Click Generate My Trip                                             | A multi-day itinerary is generated                                                           |
| 4    | Explore the map and activity cards                                 | Destinations, available photos, hours, travel information, and estimated costs are displayed |
| 5    | Mark the first two Day 1 activities as Done                        | Trip progress is updated                                                                     |
| 6    | Click Check Live Weather                                           | Weather-based disruption assessment is performed                                             |
| 7    | If appropriate, use Report Disruption → Heavy Rain                 | A clearly labelled simulated disruption is submitted                                         |
| 8    | Review the proposed changes                                        | Affected stops, alternatives, scoring, budget impact, and updated route are displayed        |
| 9    | Save Updated Plan & Continue Trip                                  | The updated itinerary is applied                                                             |
| 10   | Open History                                                       | Previous adaptation decisions are displayed                                                  |
| 11   | Record an expense                                                  | The budget summary and warnings are updated                                                  |
| 12   | Finish Day 1                                                       | The next day becomes available and is refreshed                                              |
| 13   | Complete the remaining days                                        | A final trip summary is generated                                                            |

**Note:** The live-weather demonstration depends on the actual forecast at the selected location and date. If suitable rain conditions are unavailable, the simulated disruption option can be used for demonstration.

---

## 7. Testing

The project includes automated backend tests to validate the main trip-planning and adaptive re-planning workflows.

### Run Tests

Open a terminal:

```bash
cd server
npm test
```

### Test Coverage

The test suite is designed to cover the following scenarios:

1. Creating a new trip.
2. Retrieving and updating trip progress.
3. Handling live-weather-based rain conditions.
4. Generating an adaptation proposal.
5. Saving an updated itinerary.
6. Testing other disruption scenarios.
7. Completing a travel day.
8. Triggering budget alerts.
9. Handling budget changes.
10. Completing a multi-day trip.

### Testing Approach

The end-to-end tests exercise the backend API and its main trip-management workflows.

External internet services are stubbed during testing so that the automated tests can run without depending on live third-party API availability.

**Note:** Actual test results should be reported based on the output produced when `npm test` is executed.

---

## 8. Project Structure

```text
Adaptive-AI-Trip-Planner/
│
├── client/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   │
│   └── src/
│       ├── App.jsx
│       ├── api.js
│       ├── main.jsx
│       ├── styles.css
│       ├── utils.js
│       │
│       ├── pages/
│       │   ├── Home.jsx
│       │   └── Trip.jsx
│       │
│       └── components/
│           ├── ActivityCard.jsx
│           ├── BudgetPanel.jsx
│           ├── CitySearch.jsx
│           ├── DisruptionModal.jsx
│           ├── ExpenseModal.jsx
│           ├── HistoryDrawer.jsx
│           ├── MapView.jsx
│           ├── ReplanModal.jsx
│           ├── TripSummary.jsx
│           └── WeatherChip.jsx
│
├── server/
│   ├── app.js
│   ├── server.js
│   ├── package.json
│   ├── .env.example
│   │
│   ├── config/
│   │   └── constants.js
│   │
│   ├── routes/
│   │   └── api.js
│   │
│   ├── services/
│   │   ├── tripService.js
│   │   ├── adaptiveEngine.js
│   │   ├── planner.js
│   │   ├── placesService.js
│   │   ├── geoService.js
│   │   ├── weatherService.js
│   │   ├── photoService.js
│   │   ├── hoursService.js
│   │   ├── budgetService.js
│   │   └── http.js
│   │
│   ├── repository/
│   │   └── tripRepository.js
│   │
│   ├── data/
│   │   ├── samplePlaces.js
│   │   └── placesCache.json
│   │
│   └── test/
│       ├── capstone-validation.test.js
│       ├── e2e.test.js
│       ├── mock-server.js
│       └── stubs.js
│
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

### Important Backend Modules

| Module              | Responsibility                                                      |
| ------------------- | ------------------------------------------------------------------- |
| `tripService.js`    | Trip creation, progress, and multi-day progression                  |
| `adaptiveEngine.js` | Disruption detection, alternative scoring, and adaptation proposals |
| `planner.js`        | Itinerary generation, scheduling, and re-timing                     |
| `placesService.js`  | Retrieving real destinations using Overpass                         |
| `geoService.js`     | City search using Nominatim                                         |
| `weatherService.js` | Weather forecasts and disruption assessment                         |
| `photoService.js`   | Retrieving available destination photographs                        |
| `hoursService.js`   | Processing destination opening hours                                |
| `budgetService.js`  | Budget calculations and warnings                                    |
| `tripRepository.js` | Saving and retrieving trip data                                     |

---

## 9. Known Limitations

Although the application integrates real public data services, some limitations should be considered.

1. **Estimated Expenses:** Ticket prices, meal costs, and some travel expenses are estimated. They are not confirmed prices from service providers.

2. **Opening Hours:** Actual opening hours depend on OpenStreetMap data availability. When information is unavailable, typical category-based hours may be used and labelled accordingly.

3. **OpenStreetMap Coverage:** Destination quality and availability depend on the geographical coverage and completeness of OpenStreetMap data. Larger cities generally have more available information than smaller towns.

4. **Place Photographs:** Photographs are available only when suitable Wikipedia/Wikimedia information exists for a destination.

5. **Public API Limitations:** Nominatim, Overpass, and OSRM public services may be rate-limited or temporarily unavailable. Initial trip generation can take approximately 10–30 seconds depending on service response times.

6. **Offline Sample Data:** If live place lookup fails for Hyderabad, the application may use a small built-in sample dataset labelled OFFLINE SAMPLE DATA. Other cities may display an error instead of using fabricated live results.

7. **Weather Forecast Availability:** Open-Meteo forecasts cover approximately the next 16 days. Forecast information may be unavailable for later dates.

8. **Virtual Trip Clock:** The current trip time advances according to completed itinerary activities rather than the user's actual GPS location or device clock.

9. **Current-Day Re-Planning:** Adaptive re-planning is focused on the current day. Future days are refreshed when the previous day is completed or when the budget changes.

10. **Routing Availability:** OSRM public demo routing may occasionally fail. The application can fall back to straight-line route visualization.

---

## 10. Future Enhancements

The following improvements could be considered in future versions:

- Real-time GPS tracking and location-aware recommendations.
- Live traffic information from dedicated traffic services.
- Verified ticket prices and online booking integration.
- User accounts and cloud-based trip synchronization.
- More advanced machine learning-based destination recommendations.
- Personalized travel preferences using historical trip data.
- Collaborative trip planning for groups.
- Improved offline support.
- Notifications for weather changes and attraction closures.
- Integration with additional travel and accommodation services.

---

## 11. Conclusion

The Adaptive AI Trip Planner demonstrates how intelligent planning and context-aware optimization can improve the travel planning experience.

Instead of generating a fixed itinerary, the system continuously evaluates changing travel conditions and provides suitable alternatives for the remaining activities.

By combining real geographical information, weather forecasts, interactive maps, budget management, alternative destination scoring, and user-controlled re-planning, the project provides a more flexible and adaptive approach to multi-day travel planning.

The key objective is to make travel planning more responsive, transparent, and convenient while ensuring that users remain in control of their itinerary decisions.

---

## 12. Project Information and Team Members

**Project Title:** Adaptive AI Trip Planner (V2)

**Project Subtitle:** A Context-Aware Real-Time Itinerary Optimization and Re-Planning System

**Degree:** Bachelor of Technology (B.Tech)

**Department:** Computer Science and Engineering – Artificial Intelligence and Machine Learning (CSE-AIML)

**University:** SR University, Warangal, Telangana, India

**Academic Year:** 2026–2027

**Team Number:** 94

### Project Team

| S. No. | Team Member Name     |
| ------ | -------------------- |
| 1      | **M. Harshavardhan Rao** |
| 2      | B. Shivamani         |
| 3      | V. Asmitha           |
| 4      | N. Chandhana Priya   |
| 5      | V. Deekshitha        |

### Repository

**GitHub:** [https://github.com/Harsha-madikonda/Adaptive-AI-Trip-Planner](https://github.com/Harsha-madikonda/Adaptive-AI-Trip-Planner)

---

**Developed as a B.Tech CSE (AI/ML) Capstone Project at SR University.**

*Adaptive AI Trip Planner – Plan Smart. Adapt Instantly. Travel Better.*
