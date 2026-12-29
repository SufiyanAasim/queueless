const crypto = require('crypto');
const router = require('express').Router();
const asyncHandler = require('../utils/asyncHandler');
const config = require('../config/env');
const { exportTrainingEvents } = require('../services/training.service');

const digest = (text) => crypto.createHash('sha256').update(text).digest();

/** Only the weekly retraining has this key. It opens nothing else. */
function requireTrainingKey(req, res, next) {
  if (!config.training.key || !config.analytics.mongo.uri) {
    return res.status(404).json({ error: 'The training export is not set up on this server.' });
  }
  const given = (req.headers.authorization || '').replace(/^Bearer /, '');
  // Hashes have one length, so the comparison takes the same time for any guess.
  if (!crypto.timingSafeEqual(digest(given), digest(config.training.key))) {
    return res.status(401).json({ error: 'Wrong training key.' });
  }
  next();
}

router.get('/events', requireTrainingKey, asyncHandler(async (req, res) => {
  let result;
  try {
    result = await exportTrainingEvents();
  } catch (err) {
    // The driver's own message names the servers, and the job log is public.
    console.error('[training] export failed:', err.message);
    return res.status(503).json({ error: 'The database did not answer.' });
  }
  res.set('X-Left-Out', String(result.leftOut)).type('text/csv').send(result.csv);
}));

module.exports = router;
