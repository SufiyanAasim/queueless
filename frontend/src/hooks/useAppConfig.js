import { useEffect, useSyncExternalStore } from 'react';
import { apiPublicConfig } from '../services/api.js';
import { currentBranch, MAIN } from '../utils/branch.js';
import { setCustomQueues } from '../utils/queueRegistry.js';

/**
 * Organisation settings, shared by every component that asks for them. They
 * used to be fetched once per component, which meant up to ten identical
 * requests for a single page.
 */
const KEY = currentBranch() === MAIN ? 'queueless.appConfig' : `queueless.appConfig.${currentBranch()}`;
const FALLBACK = Object.freeze({ industry: 'general', orgName: 'QueueLess' });
const MAX_AGE_MS = 60_000;

const listeners = new Set();
let current = readCache();
let answered = false;
let fetchedAt = 0;
let inFlight = null;

function readCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!cached) return null;
    setCustomQueues(cached.queues);
    return cached;
  } catch { return null; }
}

export function publishAppConfig(data) {
  current = data;
  answered = true;
  setCustomQueues(data.queues);
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ }
  listeners.forEach(fn => fn());
}

export function refreshAppConfig(force = false) {
  if (inFlight) return inFlight;
  if (!force && Date.now() - fetchedAt < MAX_AGE_MS) return Promise.resolve();
  inFlight = apiPublicConfig()
    .then(data => { fetchedAt = Date.now(); publishAppConfig(data); })
    .catch(() => { answered = true; listeners.forEach(fn => fn()); }) // keep the last known settings
    .finally(() => { inFlight = null; });
  return inFlight;
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export function useAppConfig() {
  const cfg = useSyncExternalStore(subscribe, () => current);
  useEffect(() => { refreshAppConfig(); }, []);
  return cfg || FALLBACK;
}

/** False only while the very first request on this device is still running. */
export function useAppConfigReady() {
  return useSyncExternalStore(subscribe, () => current !== null || answered);
}
