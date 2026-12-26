import { useCallback, useEffect, useState } from 'react';
import { useQueueState } from './useQueueState.js';

const POLL_MS = 4000;

/**
 * Live queue for the admin and staff screens. When the live connection is
 * refused or unreachable it polls `fetchQueue` instead, so calling tokens
 * keeps working.
 */
export function useLiveQueue(fetchQueue, enabled = true) {
  const live = useQueueState();
  const [rest, setRest] = useState(null);
  // An empty state means the rules hide it or the queue was never started.
  const isLive = live.loading || (!live.error && live.state !== null);

  const refresh = useCallback(async () => {
    if (isLive || !enabled) return;
    try { setRest(await fetchQueue()); } catch { /* next poll tries again */ }
  }, [isLive, enabled, fetchQueue]);

  useEffect(() => {
    if (isLive || !enabled) return undefined;
    refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [isLive, enabled, refresh]);

  if (isLive) return { ...live, tokens: Object.values(live.tokens || {}), isLive, metrics: null, refresh };
  return {
    state: rest?.state ?? null,
    tokens: rest ? [...rest.waiting, ...Object.values(rest.nowServing)] : [],
    announcement: live.announcement,
    metrics: rest?.metrics ?? null,
    loading: !rest,
    isLive,
    refresh,
  };
}
