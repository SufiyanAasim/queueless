/**
 * Live queue state subscription.
 *
 * Returns the current { state, tokens } and updates automatically whenever
 * Firebase pushes a change. `tokens` is the public board: active tokens with
 * their number, counter and status, and no names or ticket ids. `error` is set
 * when the database refuses the read or never answers, so screens can fall back
 * to the REST API.
 */
import { useEffect, useState } from 'react';
import { db, ref, onValue } from '../firebase.js';
import { apiTokenStatus } from '../services/api.js';
import { branchPath } from '../utils/branch.js';

const CONNECT_TIMEOUT_MS = 6000;

/** The board key doubles as an id for lists. It is not the ticket's own id. */
const withKeys = (board) => Object.fromEntries(Object.entries(board || {}).map(([key, t]) => [key, { ...t, id: key }]));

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
      onValue(ref(db, branchPath('queue/state')), (snap) => {
        clearTimeout(timer);
        setData(d => ({ ...d, state: snap.val(), loading: false, error: null }));
      }, fail),
      onValue(ref(db, branchPath('queue/board')), (snap) => setData(d => ({ ...d, tokens: withKeys(snap.val()) })), fail),
      onValue(ref(db, branchPath('queue/announcement')), (snap) => setData(d => ({ ...d, announcement: snap.val() })), () => {}),
    ];

    return () => { clearTimeout(timer); unsubs.forEach(fn => fn()); };
  }, []);

  return data;
}

/**
 * One ticket, live. Its details come from the server, which needs the ticket's
 * private id. The public board only says when it is time to ask again. `error`
 * is 'missing' or 'offline'.
 */
export function useTokenLive(tokenId) {
  const [entry, setEntry] = useState({ id: tokenId, token: null, error: null });
  const number = entry.id === tokenId ? entry.token?.number : undefined;

  useEffect(() => {
    if (!tokenId) return undefined;
    let active = true;
    let live = false;
    let ticks = 0;

    const load = () => apiTokenStatus(tokenId)
      .then(token => { if (active) setEntry({ id: tokenId, token, error: null }); })
      .catch(e => {
        if (!active) return;
        const error = [400, 404].includes(e.response?.status) ? 'missing' : 'offline';
        setEntry(prev => (prev.token && error === 'offline' ? prev : { id: tokenId, token: null, error }));
      });

    let unsub = () => {};
    if (number === undefined) load();
    else unsub = onValue(ref(db, branchPath(`queue/board/n${number}`)), () => { live = true; load(); }, () => { live = false; });

    // Every 10 seconds without live updates, and once a minute as a safety net.
    const poll = setInterval(() => { ticks += 1; if (!live || ticks % 6 === 0) load(); }, 10_000);
    return () => { active = false; unsub(); clearInterval(poll); };
  }, [tokenId, number]);

  // Right after the id changes, state still describes the previous token.
  const current = entry.id === tokenId ? entry : { id: tokenId, token: null, error: null };
  return { ...current, update: (token) => setEntry({ id: tokenId, token, error: null }) };
}
