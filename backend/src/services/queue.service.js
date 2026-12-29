const crypto = require('crypto');
const { refs } = require('../config/firebase');
const { perBranch, withBranch } = require('../config/branch');
const config = require('../config/env');
const { isBuiltIn } = require('../config/services');
const analytics = require('./analytics.service');
const emailService = require('./email.service');
const { boardUpdate, updateToken } = require('./board.service');
const { compareTokens, isPriorityTier, orderLine, placeBehind } = require('./line.service');
const { unavailable, REASONS } = require('./availability.service');
const { readAnswers } = require('./questions.service');
const { emit, EVENTS } = require('../events/bus');

const { localDate } = require('../utils/localTime');

const FINISHED_SHOWN = 100;
const LATE_PLACES = 3;
const LATE_LIMIT = 2;
// How long a customer who missed the call can come back with the same number.
const RETURN_MS = 30 * 60 * 1000;
const DESK_RE = /^[\p{L}\p{N}][\p{L}\p{N} -]{0,11}$/u;

const fail = (statusCode, message, code) => Object.assign(new Error(message), { statusCode, ...(code && { code }) });

/**
 * Calls run one after another. Two desks that press the button together must
 * not both be given the person at the front.
 */
const calls = perBranch(() => ({ last: Promise.resolve() }));
const oneAtATime = (fn) => (...args) => {
  const line = calls();
  const run = line.last.then(() => fn(...args));
  line.last = run.catch(() => {});
  return run;
};

const TOKEN_STATUS = Object.freeze({
  WAITING: 'waiting',
  CALLED: 'called',
  SERVED: 'served',
  EXPIRED: 'expired',
});

const QUEUE_STATUS = Object.freeze({
  RUNNING: 'running',
  PAUSED: 'paused',
});

const TOKEN_PRIORITY = Object.freeze({
  NORMAL: 'normal',
  PRIORITY: 'priority',
});

async function ensureInitialized() {
  const stateSnap = await refs.queueState().once('value');
  if (!stateSnap.exists()) {
    await refs.queueState().set({
      status: QUEUE_STATUS.RUNNING,
      currentTokenNumber: 0,
      lastCalledAt: null,
      pausedAt: null,
      pausedServices: [],
      autoMode: { enabled: false, intervalSeconds: 0 },
    });
  }
  const counterSnap = await refs.counter().once('value');
  if (!counterSnap.exists()) {
    await refs.counter().set({ value: 0 });
  }
  const cfgSnap = await refs.appConfig().once('value');
  if (!cfgSnap.exists()) {
    await refs.appConfig().set({ industry: 'general', orgName: 'QueueLess' });
  }
}

async function pauseService(service) {
  const stateSnap = await refs.queueState().once('value');
  const state = stateSnap.val() || {};
  const paused = Array.isArray(state.pausedServices) ? state.pausedServices : [];
  if (!paused.includes(service)) {
    paused.push(service);
    await refs.queueState().update({ pausedServices: paused });
  }
  analytics.logEvent({ event_type: 'service_paused', service, timestamp: Date.now() })
    .catch(err => console.error('[analytics]', err.message));
}

async function resumeService(service) {
  const stateSnap = await refs.queueState().once('value');
  const state = stateSnap.val() || {};
  const paused = Array.isArray(state.pausedServices) ? state.pausedServices : [];
  const updated = paused.filter(s => s !== service);
  await refs.queueState().update({ pausedServices: updated });
  analytics.logEvent({ event_type: 'service_resumed', service, timestamp: Date.now() })
    .catch(err => console.error('[analytics]', err.message));
}

/**
 * The admin's definition of a counter, null for a built-in one. `closed` is set
 * when every definition has been turned off or archived.
 */
async function findQueue(service) {
  const snap = await refs.queues().once('value');
  const defs = Object.values(snap.val() || {}).filter(q => q.key === service);
  // Anyone can call the API, so a made-up counter must not start a queue.
  if (defs.length === 0 && !isBuiltIn(service)) throw fail(400, 'There is no counter with that name.');
  const open = defs.find(q => !q.archived && q.enabled !== false) || null;
  return { queue: open, closed: defs.length > 0 && !open };
}

/** Every token, the live state and the rules an admin chose for the line. */
async function readLine() {
  const [tokens, state, cfg] = await Promise.all([
    refs.tokens().once('value'), refs.queueState().once('value'), refs.appConfig().once('value'),
  ]);
  const { priorityRatio = null, lastTokens = false, holidays = null } = cfg.val() || {};
  return { tokens: Object.values(tokens.val() || {}), state: state.val() || {}, priorityRatio, lastTokens, holidays };
}

const waitingAt = (tokens, service) => tokens.filter(t => t.status === TOKEN_STATUS.WAITING && t.service === service);
const calledAt = (tokens, service) => tokens.filter(t => t.status === TOKEN_STATUS.CALLED && t.service === service);
/** Desks sharing one line: everyone who is serving someone, and at least one. */
const desksAt = (tokens, service) => Math.max(1, calledAt(tokens, service).length);

async function issueToken({ service = 'general', email = null, priority = 'normal', groupSize = 1, patientName = null, note = null, booked = false, answers = null, answered = null } = {}) {
  const { tokens, state, lastTokens, holidays } = await readLine();
  const isPriorityToken = priority === 'priority';

  if (state.status === QUEUE_STATUS.PAUSED && !isPriorityToken) {
    const err = new Error('Queue is currently paused. Please try again later.');
    err.statusCode = 423;
    throw err;
  }

  if (!isPriorityToken) {
    const pausedServices = Array.isArray(state.pausedServices) ? state.pausedServices : [];
    if (pausedServices.includes(service)) {
      throw Object.assign(
        new Error(`Service "${service}" is currently paused. Please try again later.`),
        { statusCode: 423 }
      );
    }
  }

  const { queue, closed } = await findQueue(service);
  if (closed) throw fail(423, 'This counter is closed right now. Please choose another one.');
  // A confirmed booking was already accepted for this time.
  const reason = !booked && unavailable({
    // A built-in counter has no settings of its own, and emergencies never wait for a holiday to end.
    queue: queue || (service === 'emergency' ? { openOnHolidays: true } : null),
    lastTokens, holidays, priority: isPriorityToken,
    waiting: waitingAt(tokens, service).length,
    desks: desksAt(tokens, service),
    perPerson: await analytics.serviceSecondsFor(service),
  });
  if (reason) throw fail(423, REASONS[reason], reason.toUpperCase());
  // Bookings and people who rejoin have answered already.
  const saidBefore = booked || answered !== null;
  const savedAnswers = saidBefore ? (answered?.length ? answered : null) : readAnswers(queue?.questions, answers);

  const parsedGroupSize = parseInt(groupSize, 10);
  const safeGroupSize = (!isNaN(parsedGroupSize) && parsedGroupSize >= 1 && parsedGroupSize <= 10)
    ? parsedGroupSize
    : 1;

  const txResult = await refs.counter().transaction((current) => {
    if (current === null) return { value: 1 };
    return { value: (current.value || 0) + 1 };
  });
  if (!txResult.committed) throw new Error('Failed to allocate token number. Please retry.');
  const number = txResult.snapshot.val().value;

  const id = withBranch(crypto.randomUUID());
  const issuedAt = Date.now();
  const tokenRecord = {
    id,
    number,
    service,
    priority: priority === 'priority' ? TOKEN_PRIORITY.PRIORITY : TOKEN_PRIORITY.NORMAL,
    status: TOKEN_STATUS.WAITING,
    issuedAt,
    calledAt: null,
    servedAt: null,
    expiresAt: issuedAt + (config.queue.tokenExpirySeconds * 1000),
    groupSize: safeGroupSize,
    patientName: patientName ? String(patientName).trim().slice(0, 100) : null,
    note: note ? String(note).trim().slice(0, 500) : null,
    answers: savedAnswers,
    referred: false,
  };
  await refs.queue().update({ [`tokens/${id}`]: tokenRecord, ...boardUpdate(tokenRecord) });

  analytics.logEvent({
    event_type: 'token_issued',
    token_id: id,
    token_number: number,
    service,
    timestamp: issuedAt,
    queue_length: await getWaitingCount(),
  }).catch(err => console.error('[analytics] log failure (non-fatal):', err.message));
  analytics.upsertTokenRecord(tokenRecord).catch(() => {});

  if (email) {
    const trackingUrl = `${config.frontendUrl}/token/${id}`;
    emailService.sendTokenEmail({ to: email, token: tokenRecord, trackingUrl })
      .catch(err => console.error('[email] send failure (non-fatal):', err.message));
  }

  return tokenRecord;
}

/** Missed the call a short while ago, and has not come back once already. */
const canReturn = (t) => t.status === TOKEN_STATUS.EXPIRED && !t.returned && !t.requeued && Date.now() - (t.skippedAt || 0) < RETURN_MS;

/**
 * A ticket as its holder sees it. Staff notes, referral reasons and staff names
 * stay with the staff.
 */
function publicToken(t) {
  return {
    id: t.id,
    number: t.number,
    service: t.service,
    issuedService: t.referralHistory?.[0]?.fromService || t.service,
    status: t.status,
    priority: t.priority,
    referred: t.referred === true,
    groupSize: t.groupSize || 1,
    issuedAt: t.issuedAt,
    calledAt: t.calledAt || null,
    servedAt: t.servedAt || null,
    expiresAt: t.expiresAt,
    expiredAt: t.expiredAt || null,
    delaysLeft: Math.max(0, LATE_LIMIT - (t.delays || 0)),
    desk: t.desk || null,
    recalledAt: t.recalledAt || null,
    missed: t.status === TOKEN_STATUS.EXPIRED && Boolean(t.skippedAt),
    canReturn: canReturn(t),
  };
}

async function getTokenStatus(tokenId) {
  const tokenSnap = await refs.token(tokenId).once('value');
  if (!tokenSnap.exists()) {
    const err = new Error('Token not found.');
    err.statusCode = 404;
    throw err;
  }
  const token = tokenSnap.val();

  const { tokens, state, priorityRatio } = await readLine();
  const line = orderLine(waitingAt(tokens, token.service), priorityRatio, state.turns?.[token.service]);
  const ahead = Math.max(0, line.findIndex(t => t.id === token.id));

  const perPerson = await analytics.serviceSecondsFor(token.service);

  return {
    ...publicToken(token),
    positionInQueue: token.status === TOKEN_STATUS.WAITING ? ahead + 1 : 0,
    peopleAhead: token.status === TOKEN_STATUS.WAITING ? ahead : 0,
    estimatedWaitSeconds: Math.round((ahead * perPerson) / desksAt(tokens, token.service)),
    queueStatus: state.status,
  };
}

/** Everyone waiting at the same counter in the same tier, in order. */
const tierLine = (tokens, token) => waitingAt(tokens, token.service)
  .filter(t => isPriorityTier(t) === isPriorityTier(token))
  .sort(compareTokens);

/**
 * "I am running late": let the next few people go first and keep the token.
 * Only people of the same tier are passed, and only while waiting.
 */
async function delayToken(tokenId) {
  const token = (await refs.token(tokenId).once('value')).val();
  if (!token) throw Object.assign(new Error('Token not found.'), { statusCode: 404 });
  if (token.status !== TOKEN_STATUS.WAITING) {
    throw Object.assign(new Error('Only a waiting token can be moved back.'), { statusCode: 400 });
  }
  const line = tierLine(Object.values((await refs.tokens().once('value')).val() || {}), token);
  const behind = line.slice(line.findIndex(t => t.id === tokenId) + 1);
  if (!behind.length) {
    throw Object.assign(new Error('Nobody is behind you, so your place stays the same.'), { statusCode: 409 });
  }

  // Counted first, so a double tap cannot move the token twice past the limit.
  const claim = await refs.tokenField(tokenId, 'delays').transaction(n => ((n || 0) >= LATE_LIMIT ? undefined : (n || 0) + 1));
  if (!claim.committed) {
    throw Object.assign(new Error('You have already moved back twice. Please speak to the staff.'), { statusCode: 409 });
  }

  const passed = Math.min(LATE_PLACES, behind.length);
  const place = placeBehind(behind, passed);
  await updateToken(token, { place });
  analytics.logEvent({ event_type: 'token_delayed', token_id: tokenId, token_number: token.number, service: token.service, timestamp: Date.now() })
    .catch(err => console.error('[analytics]', err.message));
  return { passed };
}

/** A desk name as staff type it: "2" or "Room 4". Null when it is left empty. */
function parseDesk(value) {
  const desk = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!desk) return null;
  if (!DESK_RE.test(desk)) throw fail(400, 'Use up to 12 letters or digits for the desk.');
  return desk;
}

/**
 * Whoever is at this desk now. Several desks can share one line, and each only
 * ever finishes its own customer. Callers that name no desk act for the counter
 * as a whole, which is clear only while one customer is there.
 */
function deskFor(tokens, service, desk) {
  const here = calledAt(tokens, service);
  if (desk !== undefined) return { desk, current: here.find(t => (t.desk ?? null) === desk) || null };
  if (here.length > 1) throw fail(409, 'Several desks are serving at this counter. Choose the desk that is calling.', 'CHOOSE_DESK');
  return { desk: here[0]?.desk ?? null, current: here[0] || null };
}

/** Adds "this visit is over" to an update, and returns what to log once it is saved. */
function finishInto(updates, token, staffUsername) {
  const servedAt = Date.now();
  updates[`tokens/${token.id}/status`] = TOKEN_STATUS.SERVED;
  updates[`tokens/${token.id}/servedAt`] = servedAt;
  Object.assign(updates, boardUpdate({ ...token, status: TOKEN_STATUS.SERVED }));
  return () => {
    analytics.logEvent({
      event_type: 'token_served',
      token_id: token.id,
      token_number: token.number,
      service: token.service,
      timestamp: servedAt,
      service_duration_seconds: Math.round((servedAt - token.calledAt) / 1000),
      staff_username: staffUsername || null,
    }).catch(err => console.error('[analytics]', err.message));
    analytics.upsertTokenRecord({ ...token, status: TOKEN_STATUS.SERVED, servedAt }).catch(() => {});
  };
}

/** Finish the customer at a desk and call the next one there, in one write. */
async function advance({ next, current, desk, staffUsername, auto = false, turns }) {
  const updates = {};
  const logServed = current ? finishInto(updates, current, staffUsername) : null;
  let called = null;
  if (next) {
    const now = Date.now();
    const patch = {
      status: TOKEN_STATUS.CALLED, calledAt: now, desk, calledBy: staffUsername || null, recalledAt: null,
      // Auto mode finishes visits on a timer, so their length says nothing.
      ...(auto && { autoCalled: true }),
    };
    called = { ...next, ...patch };
    for (const [k, v] of Object.entries(patch)) updates[`tokens/${next.id}/${k}`] = v;
    Object.assign(updates, boardUpdate(called));
    updates['state/currentTokenNumber'] = next.number;
    updates['state/lastCalledAt'] = now;
    updates[`state/turns/${next.service}`] = turns || null;
  }
  if (Object.keys(updates).length) await refs.queue().update(updates);
  logServed?.();
  if (called) {
    analytics.logEvent({
      event_type: 'token_called',
      token_id: called.id,
      token_number: called.number,
      service: called.service,
      timestamp: called.calledAt,
      wait_duration_seconds: Math.round((called.calledAt - called.issuedAt) / 1000),
      staff_username: staffUsername || null,
    }).catch(err => console.error('[analytics]', err.message));
    analytics.upsertTokenRecord(called).catch(() => {});
  }
  return called;
}

/** Priority calls in a row after this one, while someone regular waits. */
const turnsAfter = (next, line, run) => (isPriorityTier(next) && line.some(t => !isPriorityTier(t)) ? (run || 0) + 1 : 0);

const callNextToken = oneAtATime(async (service = 'general', staffUsername = null, { auto = false, desk: wanted } = {}) => {
  const { tokens, state, priorityRatio } = await readLine();
  if (state.status === QUEUE_STATUS.PAUSED) throw fail(423, 'Cannot advance queue while paused. Resume first.');
  if (Array.isArray(state.pausedServices) && state.pausedServices.includes(service)) {
    throw fail(423, `Service "${service}" is currently paused. Resume it before calling tokens.`);
  }

  const { desk, current } = deskFor(tokens, service, wanted);
  const run = state.turns?.[service];
  const line = orderLine(waitingAt(tokens, service), priorityRatio, run);
  const next = line[0] || null;

  // Taking turns is settled at each counter. Without it, priority customers
  // anywhere in the building are called before anyone else.
  if (!priorityRatio && next && !isPriorityTier(next) && tokens.some(t => t.status === TOKEN_STATUS.WAITING && isPriorityTier(t))) {
    throw fail(409, 'Priority customers are waiting. Please serve all priority tokens first before calling regular queue.', 'PRIORITY_BLOCKING');
  }

  const called = await advance({ next, current, desk, staffUsername, auto, turns: next && turnsAfter(next, line, run) });
  return called ? { called } : { called: null, message: `No tokens waiting for ${service}.` };
});

const callNextPriorityToken = oneAtATime(async (staffUsername = null) => {
  const { tokens, state } = await readLine();
  if (state.status === QUEUE_STATUS.PAUSED) throw fail(423, 'Cannot advance queue while paused. Resume first.');
  const next = tokens.filter(t => t.status === TOKEN_STATUS.WAITING && isPriorityTier(t)).sort(compareTokens)[0];
  if (!next) return { called: null, message: 'No priority tokens waiting.' };

  const { desk, current } = deskFor(tokens, next.service);
  const turns = turnsAfter(next, waitingAt(tokens, next.service), state.turns?.[next.service]);
  return { called: await advance({ next, current, desk, staffUsername, turns }) };
});

async function getCalledToken(tokenId) {
  const token = (await refs.token(tokenId).once('value')).val();
  if (!token) throw fail(404, 'Token not found.');
  if (token.status !== TOKEN_STATUS.CALLED) throw fail(400, 'This customer is not at a counter.');
  return token;
}

/** End a visit without calling anyone, for a break or the end of a shift. */
const finishToken = oneAtATime(async (tokenId, staffUsername = null) => {
  const token = await getCalledToken(tokenId);
  await advance({ current: token, staffUsername });
  return { served: token.number };
});

/** Announce the same number once more on every screen and on the customer's phone. */
async function recallToken(tokenId) {
  const token = await getCalledToken(tokenId);
  const recalls = (token.recalls || 0) + 1;
  await updateToken(token, { recalledAt: Date.now(), recalls });
  return { recalls };
}

/** Someone who changes desk takes the customer in front of them along. */
async function moveDesk(username, desk) {
  const tokens = Object.values((await refs.tokens().once('value')).val() || {});
  const mine = tokens.filter(t => t.status === TOKEN_STATUS.CALLED && t.calledBy === username);
  for (const token of mine) await updateToken(token, { desk });
}

/**
 * Put someone who missed the call back in line with the same number. Staff send
 * them to the front, because the person is standing there. Customers who do it
 * from their phone get one try and let the next few people go first.
 */
const returnToken = oneAtATime(async (tokenId, { byStaff = false } = {}) => {
  const { tokens } = await readLine();
  const token = tokens.find(t => t.id === tokenId);
  if (!token) throw fail(404, 'Token not found.');
  if (token.status !== TOKEN_STATUS.EXPIRED || !token.skippedAt) throw fail(400, 'Only a missed token can come back.');
  if (token.requeued) throw fail(409, 'This token has already been put back in the queue.');
  if (!byStaff && !canReturn(token)) throw fail(409, 'This token can no longer come back. Please speak to the staff.');

  const now = Date.now();
  const line = tierLine(tokens, token);
  const patch = {
    status: TOKEN_STATUS.WAITING,
    place: placeBehind(line, byStaff ? 0 : LATE_PLACES),
    calledAt: null, calledBy: null, desk: null, recalledAt: null, recalls: null, expiredAt: null, skippedAt: null,
    expiresAt: now + (config.queue.tokenExpirySeconds * 1000),
    ...(!byStaff && { returned: true }),
  };
  await updateToken(token, patch);
  analytics.logEvent({ event_type: 'token_returned', token_id: tokenId, token_number: token.number, service: token.service, timestamp: now })
    .catch(err => console.error('[analytics]', err.message));
  analytics.upsertTokenRecord({ ...token, ...patch }).catch(() => {});
  return { returned: token.number, ahead: byStaff ? 0 : Math.min(LATE_PLACES, line.length) };
});

async function skipToken(tokenId) {
  const tokenSnap = await refs.token(tokenId).once('value');
  if (!tokenSnap.exists()) {
    throw Object.assign(new Error('Token not found.'), { statusCode: 404 });
  }
  const token = tokenSnap.val();
  if (token.status !== TOKEN_STATUS.CALLED && token.status !== TOKEN_STATUS.WAITING) {
    throw Object.assign(new Error('Only waiting or called tokens can be skipped.'), { statusCode: 400 });
  }
  const now = Date.now();
  await updateToken(token, { status: TOKEN_STATUS.EXPIRED, expiredAt: now, skippedAt: now });
  analytics.logEvent({
    event_type: 'token_skipped',
    token_id: tokenId,
    token_number: token.number,
    service: token.service,
    timestamp: now,
  }).catch(() => {});
  analytics.upsertTokenRecord({ ...token, status: TOKEN_STATUS.EXPIRED, expiredAt: now, skippedAt: now }).catch(() => {});
  return { skipped: token };
}

/**
 * Refer (transfer) an active token to a different counter/service.
 *
 * Use case: a hospital patient takes a token at the OPD counter; the OPD doctor
 * decides they need the eye specialist. Referring the token moves it into the eye
 * specialist's queue (merged with that counter's waiting list), keeping the SAME
 * token number so the patient is traceable end-to-end. The token is flagged
 * `referred` so it is served ahead of fresh walk-ins, and its expiry clock is
 * reset so an in-facility patient is never auto-expired mid-transfer.
 */
async function referToken(tokenId, { toService, reason = null, byStaff = null } = {}) {
  const target = (toService || '').toString().trim();
  if (!target) {
    throw Object.assign(new Error('Destination service is required.'), { statusCode: 400 });
  }

  const tokenSnap = await refs.token(tokenId).once('value');
  if (!tokenSnap.exists()) {
    throw Object.assign(new Error('Token not found.'), { statusCode: 404 });
  }
  const token = tokenSnap.val();

  if (token.status !== TOKEN_STATUS.CALLED && token.status !== TOKEN_STATUS.WAITING) {
    throw Object.assign(
      new Error('Only an active (waiting or being-served) token can be referred.'),
      { statusCode: 400 }
    );
  }
  if (token.service === target) {
    throw Object.assign(new Error('Token is already at that counter.'), { statusCode: 400 });
  }

  if ((await findQueue(target)).closed) {
    throw Object.assign(new Error('That counter is closed right now.'), { statusCode: 400 });
  }

  const now = Date.now();
  const entry = {
    fromService: token.service,
    toService: target,
    reason: reason ? String(reason).trim().slice(0, 300) : null,
    byStaff: byStaff || null,
    at: now,
  };
  const history = Array.isArray(token.referralHistory) ? token.referralHistory : [];
  history.push(entry);

  const patch = {
    service: target,
    status: TOKEN_STATUS.WAITING,
    referred: true,
    referralReason: entry.reason,
    referralHistory: history,
    referredAt: now,
    calledAt: null,
    servedAt: null,
    calledBy: null,
    desk: null,
    recalledAt: null,
    recalls: null,
    // A place given up at one counter does not follow the token to the next.
    place: null,
    // Fresh expiry window so a referred (physically present) patient is never swept.
    expiresAt: now + (config.queue.tokenExpirySeconds * 1000),
  };
  await updateToken(token, patch);

  const merged = { ...token, ...patch };

  analytics.logEvent({
    event_type: 'token_referred',
    token_id: tokenId,
    token_number: token.number,
    service: target,
    from_service: entry.fromService,
    timestamp: now,
    staff_username: byStaff || null,
  }).catch(err => console.error('[analytics]', err.message));
  analytics.upsertTokenRecord(merged).catch(() => {});
  emit(EVENTS.TOKEN_REFERRED, { number: token.number, from: entry.fromService, to: target });

  return { referred: merged, from: entry.fromService, to: target };
}

async function pauseQueue() {
  const now = Date.now();
  await refs.queueState().update({ status: QUEUE_STATUS.PAUSED, pausedAt: now });
  analytics.logEvent({ event_type: 'queue_paused', timestamp: now })
    .catch(err => console.error('[analytics]', err.message));
}

async function resumeQueue() {
  const now = Date.now();
  await refs.queueState().update({ status: QUEUE_STATUS.RUNNING, pausedAt: null });
  analytics.logEvent({ event_type: 'queue_resumed', timestamp: now })
    .catch(err => console.error('[analytics]', err.message));
}

async function getActiveQueue() {
  const [tokensSnap, stateSnap] = await Promise.all([
    refs.tokens().once('value'),
    refs.queueState().once('value'),
  ]);
  const all = Object.values(tokensSnap.val() || {});
  const waiting = all.filter(t => t.status === TOKEN_STATUS.WAITING).sort(compareTokens);
  const calledTokens = all.filter(t => t.status === TOKEN_STATUS.CALLED);

  const nowServing = {};
  // The latest at each counter. `called` lists everyone, one per desk.
  calledTokens.sort((a, b) => a.calledAt - b.calledAt).forEach(t => { nowServing[t.service] = t; });

  const state = stateSnap.val();
  const today = localDate();
  const closed = all.filter(t => t.status === TOKEN_STATUS.SERVED || t.status === TOKEN_STATUS.EXPIRED);
  const closedAt = (t) => t.servedAt || t.expiredAt || t.issuedAt;

  return {
    // Recently finished tokens, so staff can still look one up.
    finished: closed.sort((a, b) => closedAt(b) - closedAt(a)).slice(0, FINISHED_SHOWN),
    state: {
      ...state,
      pausedServices: Array.isArray(state.pausedServices) ? state.pausedServices : [],
    },
    nowServing,
    called: calledTokens,
    waiting,
    metrics: {
      totalIssued: all.length,
      waitingCount: waiting.length,
      servedCount: all.filter(t => t.status === TOKEN_STATUS.SERVED).length,
      servedToday: all.filter(t => t.status === TOKEN_STATUS.SERVED && t.servedAt && localDate(new Date(t.servedAt)) === today).length,
      expiredCount: all.filter(t => t.status === TOKEN_STATUS.EXPIRED).length,
      priorityWaiting: waiting.filter(t => t.priority === 'priority').length,
    },
  };
}

async function getWaitingCount() {
  const tokensSnap = await refs.tokens().once('value');
  const all = Object.values(tokensSnap.val() || {});
  return all.filter(t => t.status === TOKEN_STATUS.WAITING).length;
}

async function resetQueue() {
  const tokens = Object.values((await refs.tokens().once('value')).val() || {});
  if (tokens.length) await require('./summary.service').keepToday(tokens);
  // One write, so no screen sees half of a cleared queue.
  await refs.queue().update({
    tokens: null,
    board: null,
    counter: { value: 0 },
    state: {
      status: QUEUE_STATUS.RUNNING,
      currentTokenNumber: 0,
      autoMode: { enabled: false, intervalSeconds: 0 },
    },
  });
  analytics.logEvent({ event_type: 'queue_reset', timestamp: Date.now() })
    .catch(err => console.error('[analytics]', err.message));
}

async function requeueToken(tokenId) {
  const tokenSnap = await refs.token(tokenId).once('value');
  if (!tokenSnap.exists()) {
    throw Object.assign(new Error('Token not found.'), { statusCode: 404 });
  }
  const token = tokenSnap.val();

  if (token.status !== TOKEN_STATUS.EXPIRED) {
    throw Object.assign(
      new Error('Only expired tokens can be re-queued.'),
      { statusCode: 400 }
    );
  }

  const twoHoursMs = 2 * 60 * 60 * 1000;
  if (Date.now() - token.issuedAt > twoHoursMs) {
    throw Object.assign(
      new Error('Token was issued more than 2 hours ago and cannot be re-queued.'),
      { statusCode: 400 }
    );
  }

  // One rejoin per ticket. Claimed first, so a double tap cannot take two places.
  const claim = await refs.tokenField(tokenId, 'requeued').transaction(done => (done ? undefined : true));
  if (!claim.committed) {
    throw Object.assign(new Error('This token has already been put back in the queue.'), { statusCode: 409 });
  }

  let newToken;
  try {
    newToken = await issueToken({
      service: token.service,
      priority: token.priority || 'normal',
      groupSize: token.groupSize || 1,
      patientName: token.patientName || null,
      answered: token.answers || [],
    });
  } catch (err) {
    await refs.tokenField(tokenId, 'requeued').remove();
    throw err;
  }

  analytics.logEvent({
    event_type: 'token_requeued',
    token_id: newToken.id,
    token_number: newToken.number,
    service: newToken.service,
    timestamp: Date.now(),
    original_token_id: tokenId,
  }).catch(err => console.error('[analytics]', err.message));

  return newToken;
}

module.exports = {
  TOKEN_STATUS, QUEUE_STATUS, TOKEN_PRIORITY,
  ensureInitialized,
  issueToken, getTokenStatus, publicToken,
  callNextToken, callNextPriorityToken, skipToken,
  finishToken, recallToken, returnToken, moveDesk, parseDesk, desksAt,
  referToken, delayToken,
  pauseQueue, resumeQueue,
  pauseService, resumeService,
  requeueToken,
  getActiveQueue, resetQueue,
};
