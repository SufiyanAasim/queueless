const queueService = require('./queue.service');
const analytics = require('./analytics.service');
const config = require('../config/env');
const { localHour } = require('../utils/localTime');
const { refs } = require('../config/firebase');

let autoInterval = null;
let activeServices = [];
// Bumped on every start and stop. A tick that was already running when auto mode
// was stopped sees a different value and must not start it again.
let generation = 0;

async function getOptimalIntervalSeconds() {
  const stats = await analytics.getTrafficStats();
  const base = stats.avgServiceSeconds || config.queue.avgServiceTimeSeconds;

  // Time-of-day weighting: during peak hours call faster, off-peak call slower.
  const hour = localHour();
  const peakLoad = stats.peakHours[hour] || 0;
  const maxLoad = Math.max(...Object.values(stats.peakHours || {}), 1);
  const factor = 1 - 0.3 * (peakLoad / maxLoad); // 0.7–1.0 range

  return Math.max(20, Math.round(base * factor));
}

async function tick() {
  for (const service of activeServices) {
    try {
      await queueService.callNextToken(service);
    } catch {
      // Queue paused or empty — not an error, just skip this tick.
    }
  }
}

async function startAutoMode(services) {
  stop();
  const run = ++generation;

  const intervalSeconds = await getOptimalIntervalSeconds();

  // If no services passed, derive from the configured industry profile in Firebase.
  if (!services || services.length === 0) {
    try {
      const snap = await refs.appConfig().once('value');
      const cfg = snap.val() || {};
      const PROFILES = {
        general:    ['general', 'consultation', 'transaction'],
        bank:       ['new_account', 'loan', 'forex', 'card_services', 'general'],
        medical:    ['opd', 'lab', 'pharmacy', 'radiology', 'emergency'],
        restaurant: ['table_small', 'table_medium', 'table_large', 'takeaway'],
      };
      services = PROFILES[cfg.industry] || PROFILES.general;
    } catch {
      services = ['general', 'consultation', 'transaction'];
    }
  }
  // Another start or a stop came in while the interval was being worked out.
  if (run !== generation) return { intervalSeconds, services };
  activeServices = services;

  await refs.queueState().update({
    autoMode: { enabled: true, intervalSeconds, startedAt: Date.now(), services: activeServices },
  });
  if (run !== generation) return { intervalSeconds, services };

  autoInterval = setInterval(async () => {
    await tick();
    // Dynamically recalculate interval each cycle and restart if it changed significantly.
    const newInterval = await getOptimalIntervalSeconds();
    if (run === generation && Math.abs(newInterval - intervalSeconds) > 10) {
      await startAutoMode(activeServices);
    }
  }, intervalSeconds * 1000);

  console.log(`[autoMode] Started — interval ${intervalSeconds}s, services: ${activeServices.join(', ')}`);
  return { intervalSeconds, services: activeServices };
}

function stop() {
  if (autoInterval) {
    clearInterval(autoInterval);
    autoInterval = null;
  }
}

async function stopAutoMode() {
  generation++;
  stop();
  await refs.queueState().update({
    autoMode: { enabled: false, intervalSeconds: 0, startedAt: null },
  });
  console.log('[autoMode] Stopped.');
}

/**
 * Timers do not survive a restart, but the saved state still says auto mode is
 * on. Pick it up again at boot so the dashboard and the server agree.
 */
async function resumeAutoMode() {
  const state = (await refs.queueState().once('value')).val();
  if (!state?.autoMode?.enabled) return false;
  await startAutoMode(state.autoMode.services);
  return true;
}

function isRunning() {
  return autoInterval !== null;
}

module.exports = { startAutoMode, stopAutoMode, resumeAutoMode, isRunning, getOptimalIntervalSeconds };
