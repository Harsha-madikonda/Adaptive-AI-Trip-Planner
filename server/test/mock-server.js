/** Dev helper: runs the real API with stubbed internet, for UI testing without network. */
const stubs = require('./stubs');
const app = require('../app');
const repo = require('../repository/tripRepository');
stubs.state.rain = process.env.RAIN === '1';
repo.init({ persistToDisk: false }).then(() => app.listen(5000, () => console.log('mock API on 5000')));
