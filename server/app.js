const express = require('express');
const cors = require('cors');
const api = require('./routes/api');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use('/api', api);

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || 'Server error', code: err.code, remaining: err.remaining });
});

module.exports = app;
