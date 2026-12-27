/**
 * The public side of the queue.
 *
 * `queue/tokens` holds customer names, staff notes and the ids that open each
 * ticket, so browsers may not read it. `queue/board` is the copy everyone can
 * read: only what a wall display shows, keyed by number and never by id.
 */
const { refs, db } = require('../config/firebase');

const ACTIVE = ['waiting', 'called'];
const keyOf = (token) => `n${token.number}`;

/** What the public may know about a token, or null once it has left the queue. */
function entryFor(token) {
  if (!token || !ACTIVE.includes(token.status)) return null;
  return {
    number: token.number,
    // Set when someone running late let others go first.
    place: token.place ?? null,
    service: token.service,
    // Codes keep the letters of the counter that issued the token.
    issuedService: token.referralHistory?.[0]?.fromService || token.service,
    status: token.status,
    priority: token.priority || 'normal',
    referred: token.referred === true,
    issuedAt: token.issuedAt,
    calledAt: token.calledAt || null,
    // Which desk to walk to, and when the number was announced again.
    desk: token.desk || null,
    recalledAt: token.recalledAt || null,
  };
}

/** Paths to merge into an update of `queue`, so both copies change together. */
const boardUpdate = (token) => ({ [`board/${keyOf(token)}`]: entryFor(token) });

/** Update a token and its public copy in one write. */
async function updateToken(token, patch) {
  const updates = boardUpdate({ ...token, ...patch });
  for (const [k, v] of Object.entries(patch)) updates[`tokens/${token.id}/${k}`] = v;
  await db.ref('queue').update(updates);
}

const same = (a, b) => Object.keys({ ...a, ...b }).every(k => (a[k] ?? null) === (b[k] ?? null));

/**
 * Bring the board in line with the tokens. Runs at boot and after each sweep.
 * The board is read first and only differences are written, so a token issued
 * while this runs is never dropped.
 */
async function rebuildBoard() {
  const board = (await refs.board().once('value')).val() || {};
  const tokens = Object.values((await refs.tokens().once('value')).val() || {});
  const wanted = {};
  for (const token of tokens) {
    const entry = entryFor(token);
    if (entry) wanted[keyOf(token)] = entry;
  }
  const updates = {};
  for (const key of new Set([...Object.keys(board), ...Object.keys(wanted)])) {
    if (!wanted[key]) updates[key] = null;
    else if (!board[key] || !same(board[key], wanted[key])) updates[key] = wanted[key];
  }
  if (Object.keys(updates).length) await refs.board().update(updates);
}

module.exports = { entryFor, boardUpdate, updateToken, rebuildBoard };
