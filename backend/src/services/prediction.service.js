/**
 * Predictive queue assistance (v1.3.0).
 *
 * Deliberately practical and *explainable* rather than a black-box deep model:
 * every number it returns can be traced to observed data, and it falls back to
 * rule-based defaults during cold-start (insufficient history). This avoids
 * fabricated/hallucinated predictions and keeps behaviour deterministic.
 *
 * Signals used (all already collected by the analytics layer):
 *   - per-queue waiting counts + configured/observed average service time
 *   - historical hourly volume (peakHours) for short-horizon arrival forecasting
 *   - live capacity / load for actionable, explained recommendations
 *
 * The heavier statistical/ML models (gradient boosting, time-series forecasting,
 * isolation-forest anomaly detection) live in the Python `analytics/` pipeline,
 * which trains offline on the same event log and exports artefacts; this service
 * is the always-on, low-latency layer that serves predictions to the UI.
 */
const fs = require('fs');
const path = require('path');
const analytics = require('./analytics.service');
const queueAdmin = require('./queueAdmin.service');
const config = require('../config/env');
const { localHour } = require('../utils/localTime');

// ---- Trained-model artefact loader (exported by analytics/models/train_predictor.py) ----
// Loaded lazily and cached by file mtime so a freshly trained artefact is picked
// up without a restart. Absent/invalid artefact => null => heuristic fallback.
let _modelCache = { path: null, mtimeMs: 0, data: null };

function modelCandidatePaths() {
  return [
    // Freshly trained artefact from the analytics pipeline (dev / CI).
    path.resolve(__dirname, '..', '..', config.analytics.modelPath),
    // Artefact shipped with the backend for production (Render rootDir=backend).
    path.resolve(__dirname, '..', '..', 'models', 'predictions.json'),
  ];
}

// Older artefacts used UTC hours and guessed at hours nobody had visited.
const MODEL_SCHEMA = 2;

function loadModel() {
  for (const filepath of modelCandidatePaths()) {
    try {
      const stat = fs.statSync(filepath);
      if (_modelCache.path === filepath && stat.mtimeMs === _modelCache.mtimeMs) {
        if (_modelCache.data) return _modelCache.data;
        continue;
      }
      const data = JSON.parse(fs.readFileSync(filepath, 'utf8'));
      if (data.schemaVersion !== MODEL_SCHEMA) continue;
      _modelCache = { path: filepath, mtimeMs: stat.mtimeMs, data };
      return data;
    } catch {
      // try next candidate
    }
  }
  return null; // no usable artefact — work from live figures only
}

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

// How many real visits it takes before they count as much as the model does.
const TRUST_VISITS = 20;

/**
 * Seconds per person at a counter: a weighted blend of what has been observed
 * there and what the model expects. Real visits take over as they build up, and
 * the model can never move the answer by more than half or double.
 */
function blendServiceSeconds({ configured, observed, overall, trained }) {
  if (configured) return { seconds: configured, basis: 'the visit length you set', samples: observed?.samples || 0 };
  const samples = observed?.samples || 0;
  const live = observed?.seconds || overall;
  if (trained == null) return { seconds: live, basis: samples ? 'recent visits at this counter' : 'typical visit length', samples };
  const prior = clamp(trained, live / 2, live * 2);
  const weight = samples / (samples + TRUST_VISITS);
  return {
    seconds: Math.round(weight * live + (1 - weight) * prior),
    basis: samples ? 'recent visits here, adjusted for the time of day' : 'the pattern learned for this counter',
    samples,
  };
}

const MIN_SAMPLES = 5;     // below this we treat the system as cold-start
const HIGH_CONFIDENCE = 50;
const MIN_DAYS = 5;        // days of our own before trusting the hourly pattern
const MIN_RUSH = 5;        // fewer tokens than this in an hour is not a rush
const BUSY_THRESHOLD = 10;
const IMBALANCE_BUSY = 8;

function confidenceFromSamples(n) {
  if (n >= HIGH_CONFIDENCE) return 'high';
  if (n >= MIN_SAMPLES) return 'medium';
  return 'low';
}

async function getPredictions() {
  const [stats, overview] = await Promise.all([
    analytics.getTrafficStats(),
    queueAdmin.getWorkload().catch(() => []),
  ]);

  const model = loadModel();
  const totalSamples = stats.totalIssued || 0;
  const coldStart = totalSamples < MIN_SAMPLES;
  const baseAvg = stats.avgServiceSeconds || config.queue.avgServiceTimeSeconds;
  const currentHour = localHour();

  // The model's figure for this counter now, or for the counter overall when
  // nobody has been seen there at this hour.
  const trainedServiceSeconds = (key) => {
    const st = model && model.serviceTime;
    return st?.byServiceHour?.[key]?.[String(currentHour)] ?? st?.byService?.[key]?.typicalSeconds ?? null;
  };

  // ---- Per-queue wait-time prediction (queue length × service time) ----
  const queues = overview.map(q => {
    const { seconds, basis, samples } = blendServiceSeconds({
      configured: q.configuredServiceSeconds,
      observed: stats.serviceTimes?.[q.key],
      overall: baseAvg,
      trained: trainedServiceSeconds(q.key),
    });
    return {
      key: q.key,
      label: q.label,
      waitingCount: q.waitingCount,
      avgServiceSeconds: Math.round(seconds),
      predictedWaitSeconds: Math.round((q.waitingCount * seconds) / Math.max(1, q.desksServing || 0)),
      confidence: confidenceFromSamples(samples),
      basis,
    };
  });

  // ---- Short-horizon arrival/congestion forecast ----
  // Both sources are tokens per hour on a normal day, so they can be compared.
  // Your own days win as soon as there are enough of them.
  const ownPattern = (stats.daysObserved || 0) >= MIN_DAYS;
  const peak = ownPattern ? stats.arrivalsPerHour : (model?.arrivals?.byHour || {});
  const hourVals = Object.values(peak);
  const avgHourVol = hourVals.length ? hourVals.reduce((a, b) => a + b, 0) / hourVals.length : 0;
  const nextHour = (currentHour + 1) % 24;
  const nextHourVol = peak[String(nextHour)] || 0;

  const congestion = [];
  if (avgHourVol > 0 && nextHourVol >= MIN_RUSH && nextHourVol > avgHourVol * 1.5) {
    congestion.push({
      type: 'high_traffic_forecast',
      horizonHour: nextHour,
      message: `A rush is likely around ${nextHour % 12 || 12} ${nextHour < 12 ? 'am' : 'pm'}: usually about ${Math.round(nextHourVol)} tokens, compared with ${Math.round(avgHourVol)} in an average hour.`,
      recommendation: 'Open another counter or add staff before the rush builds.',
      confidence: ownPattern ? confidenceFromSamples(totalSamples) : 'low',
    });
  }

  // ---- Explainable, live recommendations ----
  const recommendations = [];
  for (const q of overview) {
    if (q.atCapacity) {
      recommendations.push({ queue: q.label, action: 'open_counter', reason: `${q.label} is at capacity, with ${q.waitingCount} waiting and room for ${q.capacity}.` });
    } else if (q.waitingCount >= BUSY_THRESHOLD) {
      recommendations.push({ queue: q.label, action: 'add_staff', reason: `${q.label} has ${q.waitingCount} waiting. ${BUSY_THRESHOLD} or more is a sign it needs another person.` });
    }
  }
  const busy = overview.filter(q => q.waitingCount >= IMBALANCE_BUSY);
  const idle = overview.filter(q => q.waitingCount === 0 && q.enabled !== false);
  if (busy.length && idle.length) {
    recommendations.push({
      action: 'rebalance',
      reason: `${busy[0].label} has ${busy[0].waitingCount} waiting while ${idle[0].label} is free. Consider moving someone across.`,
    });
  }

  return {
    generatedAt: Date.now(),
    coldStart,
    sampleSize: totalSamples,
    baseAvgServiceSeconds: Math.round(baseAvg),
    modelSource: model ? 'trained' : 'heuristic',
    trainedAt: model?.trainedAt || null,
    trainedOn: model?.source || null,
    note: coldStart
      ? 'Not much history yet, so this uses standard estimates. It improves as more people are served.'
      : ownPattern
        ? 'Worked out from your visits over the last four weeks.'
        : 'Visit lengths come from your own visits. Busy hours use a sample pattern until five days are recorded.',
    queues,
    congestion,
    recommendations,
  };
}

module.exports = { getPredictions, blendServiceSeconds, loadModel };
