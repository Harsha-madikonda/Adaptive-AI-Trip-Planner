/**
 * Storage layer.
 *   MONGO_URI set & reachable -> MongoDB (Mongoose)
 *   otherwise                 -> JSON file (server/data/trips.json) + in-memory cache
 * Same async interface either way, so the rest of the app never knows which.
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'trips.json');
let mode = 'file';
let Model = null;
let cache = new Map();
let persist = true; // tests can disable disk writes

async function init({ mongoUri, persistToDisk = true } = {}) {
  persist = persistToDisk;
  if (mongoUri) {
    try {
      const mongoose = require('mongoose');
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 4000 });
      Model = mongoose.model(
        'Trip',
        new mongoose.Schema({ _id: String, data: mongoose.Schema.Types.Mixed }, { minimize: false, versionKey: false })
      );
      mode = 'mongodb';
      console.log('[storage] Connected to MongoDB');
      return;
    } catch (e) {
      console.warn('[storage] MongoDB unavailable, using JSON file instead:', e.message);
    }
  }
  mode = 'file';
  try {
    if (persist && fs.existsSync(FILE)) {
      const arr = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      cache = new Map(arr.map((t) => [t.id, t]));
    }
  } catch (e) {
    console.warn('[storage] Could not read trips.json, starting empty:', e.message);
  }
  console.log(`[storage] Using JSON file storage (${cache.size} saved trips)`);
}

function flush() {
  if (!persist) return;
  try {
    fs.writeFileSync(FILE, JSON.stringify([...cache.values()]));
  } catch (e) {
    console.warn('[storage] Could not write trips.json:', e.message);
  }
}

async function save(trip) {
  trip.updatedAt = new Date().toISOString();
  if (mode === 'mongodb') {
    await Model.replaceOne({ _id: trip.id }, { _id: trip.id, data: trip }, { upsert: true });
    return trip;
  }
  cache.set(trip.id, trip);
  flush();
  return trip;
}

async function get(id) {
  if (mode === 'mongodb') {
    const doc = await Model.findById(id).lean();
    return doc ? doc.data : null;
  }
  const t = cache.get(id);
  return t ? JSON.parse(JSON.stringify(t)) : null; // copy: callers mutate freely, then save()
}

async function list() {
  if (mode === 'mongodb') return (await Model.find({}).lean()).map((d) => d.data);
  return [...cache.values()];
}

async function remove(id) {
  if (mode === 'mongodb') return Model.deleteOne({ _id: id });
  cache.delete(id);
  flush();
}

const getMode = () => mode;

module.exports = { init, save, get, list, remove, getMode };
