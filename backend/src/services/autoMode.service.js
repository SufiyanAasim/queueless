const queueService = require('./queue.service');
const analytics = require('./analytics.service');
const config = require('../config/env');
const { localHour } = require('../utils/localTime');
const { refs } = require('../config/firebase');
const { perBranch } = require('../config/branch');
const { BUILT_IN_SERVICES } = require('../config/services');

// `generation` is bumped on every start and stop. A tick that was already running
// when auto mode was stopped sees a different value and must not start it again.
const modes = perBranch(() => ({ interval: null, services: [], generation: 0 }));

async function getOptimalIntervalSeconds() {
  const stats = await analytics.getTrafficStats();
  const base = stats.avgServiceSeconds || config.queue.avgServiceTimeSeconds;

  // Time-of-day weighting: during peak hours call faster, off-peak call slower.
  const hour = localHour();
  const load = stats.arrivalsPerHour || {};
  const peakLoad = load[hour] || 0;
  const maxLoad = Math.max(...Object.values(load), 1);
  const factor = 1 - 0.3 * (peakLoad / maxLoad); // 0.7–1.0 range

  return Math.max(20, Math.round(base * factor));
}

async function tick() {
  for (const service of modes().services) {
    try {
      const { called } = await queueService.getActiveQueue();
      const desks = [...new Set(called.filter(t => t.service === service).map(t => t.desk ?? null))];
      for (const desk of desks.length ? desks : [null]) await queueService.callNextToken(service, null, { auto: true, desk });
    } catch {
      // Queue paused or empty — not an error, just skip this tick.
    }
  }
}

async function startAutoMode(services) {
  const mode = modes();
  stop();
  const run = ++mode.generation;

  const intervalSeconds = await getOptimalIntervalSeconds();

  // If no services passed, derive from the configured industry profile in Firebase.
  if (!services || services.length === 0) {
    try {
      const snap = await refs.appConfig().once('value');
      const cfg = snap.val() || {};
      services = BUILT_IN_SERVICES[cfg.industry] || BUILT_IN_SERVICES.general;
    } catch {
      services = ['general', 'consultation', 'transaction'];
    }
  }
  // Another start or a stop came in while the interval was being worked out.
  if (run !== mode.generation) return { intervalSeconds, services };
  mode.services = services;

  await refs.queueState().update({
    autoMode: { enabled: true, intervalSeconds, startedAt: Date.now(), services },
  });
  if (run !== mode.generation) return { intervalSeconds, services };

  mode.interval = setInterval(async () => {
    await tick();
    // Dynamically recalculate interval each cycle and restart if it changed significantly.
    const newInterval = await getOptimalIntervalSeconds();
    if (run === mode.generation && Math.abs(newInterval - intervalSeconds) > 10) {
      await startAutoMode(services);
    }
  }, intervalSeconds * 1000);

  console.log(`[autoMode] Started — interval ${intervalSeconds}s, services: ${services.join(', ')}`);
  return { intervalSeconds, services };
}

function stop() {
  const mode = modes();
  if (mode.interval) {
    clearInterval(mode.interval);
    mode.interval = null;
  }
}

async function stopAutoMode() {
  modes().generation++;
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
  return modes().interval !== null;
}

module.exports = { startAutoMode, stopAutoMode, resumeAutoMode, isRunning, getOptimalIntervalSeconds };
