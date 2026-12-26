/**
 * Live queue state subscription.
 *
 * Returns the current { state, tokens } and updates automatically whenever
 * Firebase pushes a change. `error` is set when the database refuses the read
 * or never answers, so screens can fall back to the REST API.
 */
import { useEffect, useState } from 'react';
import { db, ref, onValue } from '../firebase.js';
import { apiTokenStatus } from '../services/api.js';

const CONNECT_TIMEOUT_MS = 6000;

export function useQueueState() {
  const [data, setData] = useState({ state: null, tokens: {}, announcement: null, loading: true, error: null });

  useEffect(() => {
    const fail = (err) => setData(d => ({ ...d, error: err.message, loading: false }));
    // Firebase retries silently when it cannot connect: no data and no error.
    const timer = setTimeout(
      () => setData(d => (d.loading ? { ...d, loading: false, error: 'No connection to live updates.' } : d)),
      CONNECT_TIMEOUT_MS
    );

    const unsubs = [
      onValue(ref(db, 'queue/state'), (snap) => {
        clearTimeout(timer);
        setData(d => ({ ...d, state: snap.val(), loading: false, error: null }));
      }, fail),
      onValue(ref(db, 'queue/tokens'), (snap) => setData(d => ({ ...d, tokens: snap.val() || {} })), fail),
      onValue(ref(db, 'queue/announcement'), (snap) => setData(d => ({ ...d, announcement: snap.val() })), () => {}),
    ];

    return () => { clearTimeout(timer); unsubs.forEach(fn => fn()); };
  }, []);

  return data;
}

/**
 * One token, live. The REST copy arrives first and keeps the page working when
 * the live connection is unavailable. `error` is 'missing' or 'offline'.
 */
export function useTokenLive(tokenId) {
  const [entry, setEntry] = useState({ id: tokenId, token: null, error: null });

  useEffect(() => {
    if (!tokenId) return undefined;
    let active = true;
    let live = false;
    setEntry({ id: tokenId, token: null, error: null });

    const load = () => apiTokenStatus(tokenId)
      .then(token => { if (active && !live) setEntry({ id: tokenId, token, error: null }); })
      .catch(e => {
        if (!active || live) return;
        const error = [400, 404].includes(e.response?.status) ? 'missing' : 'offline';
        setEntry(prev => (prev.token && error === 'offline' ? prev : { id: tokenId, token: null, error }));
      });

    let unsub = () => {};
    // Characters the database does not accept would throw here, not report back.
    if (!/[.#$[\]/]/.test(tokenId)) {
      unsub = onValue(ref(db, `queue/tokens/${tokenId}`), (snap) => {
        const token = snap.val();
        if (!active) return;
        if (!token) {
          // Removed while on screen (queue reset): ask the server what happened.
          if (live) { live = false; load(); }
          return;
        }
        live = true;
        setEntry({ id: tokenId, token, error: null });
      }, () => { live = false; });
    }

    load();
    const poll = setInterval(() => { if (!live) load(); }, 10_000);
    return () => { active = false; unsub(); clearInterval(poll); };
  }, [tokenId]);

  // Right after the id changes, state still describes the previous token.
  return entry.id === tokenId ? entry : { id: tokenId, token: null, error: null };
}
