require('dotenv').config();
const app = require('./app');
const repo = require('./repository/tripRepository');

const PORT = process.env.PORT || 5000;
repo.init({ mongoUri: process.env.MONGO_URI }).finally(() => {
  app.listen(PORT, () => {
    console.log(`Adaptive AI Trip Planner API running on http://localhost:${PORT}`);
    console.log('Data sources: OpenStreetMap (places, search), Open-Meteo (weather), Wikipedia (photos)');
  });
});
