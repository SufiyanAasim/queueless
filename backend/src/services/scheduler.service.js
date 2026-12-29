const { refs } = require('../config/firebase');
const queueService = require('./queue.service');
const autoModeService = require('./autoMode.service');
const summaryService = require('./summary.service');
const { localDate, localTime } = require('../utils/localTime');

const INTERVAL_MS = 60 * 1000;
let timer = null;
let lastAutoResetDate = null;

async function tick() {
  await summaryService.sendIfDue().catch(err => console.error('[summary] send failed, trying again later:', err.message));
  try {
    const cfgSnap = await refs.appConfig().once('value');
    const cfg = cfgSnap.val() || {};
    const autoResetTime = cfg.autoResetTime;
    if (!autoResetTime) return;

    const currentTime = localTime();
    const today = localDate();

    if (currentTime === autoResetTime && lastAutoResetDate !== today) {
      console.log(`[scheduler] Auto-reset triggered at ${currentTime} on ${today}.`);
      lastAutoResetDate = today;
      // Same order as a manual reset, so auto mode does not keep calling
      // tokens from the new day's queue while the dashboard shows it as off.
      await autoModeService.stopAutoMode();
      await summaryService.sendIfDue({ beforeReset: true }).catch(err => console.error('[summary]', err.message));
      await queueService.resetQueue();
      console.log('[scheduler] Auto-reset completed.');
    }
  } catch (err) {
    console.error('[scheduler] tick error (non-fatal):', err.message);
  }
}

function startScheduler() {
  if (timer) return;
  timer = setInterval(tick, INTERVAL_MS);
  tick();
  console.log('[scheduler] Daily reset and summary scheduler started (checks every minute).');
}

function stopScheduler() {
  if (timer) { clearInterval(timer); timer = null; }
}

module.exports = { startScheduler, stopScheduler, tick };
