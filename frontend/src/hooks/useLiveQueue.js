import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueueState } from './useQueueState.js';

const POLL_MS = 4000;
const SAFETY_POLL_MS = 30_000;
// Calling a customer changes several values at once; ask once for all of them.
const SETTLE_MS = 120;

/**
 * The full queue for admin and staff screens, names and notes included. It is
 * fetched with the signed-in session. The public board says when to fetch
 * again; without a live connection this polls instead.
 */
export function useLiveQueue(fetchQueue, enabled = true) {
  const live = useQueueState();
  const [rest, setRest] = useState(null);
  const latest = useRef(0);
  // An empty state means the rules hide it or the queue was never started.
  const isLive = live.loading || (!live.error && live.state !== null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const turn = ++latest.current;
    try {
      const data = await fetchQueue();
      // A slow older answer must not replace a newer one.
      if (turn === latest.current) setRest(data);
    } catch { /* the next change or poll tries again */ }
  }, [enabled, fetchQueue]);

  useEffect(() => {
    if (!enabled) return undefined;
    const id = setTimeout(refresh, SETTLE_MS);
    return () => clearTimeout(id);
  }, [enabled, refresh, live.tokens, live.state]);

  useEffect(() => {
    if (!enabled) return undefined;
    const id = setInterval(refresh, isLive ? SAFETY_POLL_MS : POLL_MS);
    return () => clearInterval(id);
  }, [enabled, isLive, refresh]);

  return {
    state: (isLive && live.state) || rest?.state || null,
    tokens: rest ? [...rest.waiting, ...(rest.called || Object.values(rest.nowServing)), ...(rest.finished || [])] : [],
    announcement: live.announcement,
    metrics: rest?.metrics ?? null,
    loading: !rest,
    isLive,
    refresh,
  };
}
