/**
 * The day in one email: how many came, how many were served, how long they
 * waited. Counted from the live tokens. When the queue is cleared during the
 * day, the figures so far are kept, so the email still covers all of it.
 */
const { refs } = require('../config/firebase');
const { MAIN, currentBranch, perBranch } = require('../config/branch');
const { listBranches } = require('./branch.service');
const config = require('../config/env');
const { localDate, localTime, localHour } = require('../utils/localTime');

const RETRY_MS = 15 * 60 * 1000;
const retry = perBranch(() => ({ at: 0 }));

const EMPTY = { issued: 0, served: 0, missed: 0, waitSeconds: 0, waits: 0, longestWaitSeconds: 0, byService: {}, byHour: {} };

/** Totals for one local day. All of them can be added to another count. */
function measure(tokens, date) {
  const t = structuredClone(EMPTY);
  const onDay = (ms) => ms && localDate(new Date(ms)) === date;
  for (const token of tokens) {
    if (onDay(token.issuedAt)) {
      // Firebase turns whole-number keys into a list, so hours carry a letter.
      const hour = `h${localHour(new Date(token.issuedAt))}`;
      t.issued += 1;
      t.byService[token.service] = (t.byService[token.service] || 0) + 1;
      t.byHour[hour] = (t.byHour[hour] || 0) + 1;
    }
    if (token.status === 'served' && onDay(token.servedAt)) t.served += 1;
    if (token.status === 'expired' && onDay(token.expiredAt)) t.missed += 1;
    if (onDay(token.calledAt)) {
      const wait = Math.max(0, Math.round((token.calledAt - token.issuedAt) / 1000));
      t.waits += 1;
      t.waitSeconds += wait;
      t.longestWaitSeconds = Math.max(t.longestWaitSeconds, wait);
    }
  }
  return t;
}

const addCounts = (a = {}, b = {}) =>
  Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => [k, (a[k] || 0) + (b[k] || 0)]));

function add(a, b) {
  const sum = { ...EMPTY };
  for (const k of ['issued', 'served', 'missed', 'waitSeconds', 'waits']) sum[k] = (a[k] || 0) + (b[k] || 0);
  sum.longestWaitSeconds = Math.max(a.longestWaitSeconds || 0, b.longestWaitSeconds || 0);
  sum.byService = addCounts(a.byService, b.byService);
  sum.byHour = addCounts(a.byHour, b.byHour);
  return sum;
}

async function keptFor(date) {
  const kept = (await refs.dayCount().once('value')).val();
  return kept?.date === date ? { ...EMPTY, ...kept.totals } : EMPTY;
}

/** Called just before the queue is cleared. */
async function keepToday(tokens) {
  const date = localDate();
  const totals = add(await keptFor(date), measure(tokens, date));
  await refs.dayCount().set({ date, totals });
}

const busiest = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || null;

async function buildSummary() {
  const date = localDate();
  const [tokensSnap, cfgSnap, queuesSnap, feedbackSnap, kept] = await Promise.all([
    refs.tokens().once('value'), refs.appConfig().once('value'), refs.queues().once('value'), refs.feedback().once('value'), keptFor(date),
  ]);
  const tokens = Object.values(tokensSnap.val() || {});
  const totals = add(kept, measure(tokens, date));
  const ratings = Object.values(feedbackSnap.val() || {}).filter(f => f.submittedAt && localDate(new Date(f.submittedAt)) === date).map(f => f.rating);
  const labels = Object.fromEntries(Object.values(queuesSnap.val() || {}).map(q => [q.key, q.label]));
  const name = (key) => labels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const top = busiest(totals.byService);
  const hour = busiest(totals.byHour);
  return {
    date,
    orgName: cfgSnap.val()?.orgName || 'QueueLess',
    issued: totals.issued,
    served: totals.served,
    missed: totals.missed,
    waiting: tokens.filter(t => t.status === 'waiting').length,
    averageWaitSeconds: totals.waits ? Math.round(totals.waitSeconds / totals.waits) : null,
    longestWaitSeconds: totals.waits ? totals.longestWaitSeconds : null,
    busiestCounter: top ? { name: name(top[0]), tokens: top[1] } : null,
    busiestHour: hour ? { hour: Number(hour[0].slice(1)), tokens: hour[1] } : null,
    rating: ratings.length ? { average: Number((ratings.reduce((s, r) => s + r, 0) / ratings.length).toFixed(1)), count: ratings.length } : null,
  };
}

async function sendSummary() {
  if (!config.email.host) throw Object.assign(new Error('Email is not set up on the server. Add the SMTP settings first.'), { statusCode: 409 });
  const cfg = (await refs.appConfig().once('value')).val() || {};
  const to = cfg.summaryEmails || [];
  if (!to.length) throw Object.assign(new Error('Add at least one email address for the daily summary.'), { statusCode: 400 });
  const summary = await buildSummary();
  // With several branches, the email says which one it is about.
  const branches = await listBranches();
  const branch = currentBranch();
  if (branches.length > 1) summary.orgName += `, ${branches.find(b => b.id === branch)?.name}`;
  if (branch !== MAIN) summary.branch = branch;
  await require('./email.service').sendSummaryEmail({ to, summary });
  return { sentTo: to.length, summary };
}

/**
 * Runs every minute. Sends once a day, at the chosen time or as soon after it
 * as the server is awake. `beforeReset` sends early, while the day is complete.
 */
async function sendIfDue({ beforeReset = false } = {}) {
  const cfg = (await refs.appConfig().once('value')).val() || {};
  if (!config.email.host || !cfg.summaryTime || !cfg.summaryEmails?.length) return false;
  if (!beforeReset && (localTime() < cfg.summaryTime || Date.now() < retry().at)) return false;

  // Claimed before sending, so two servers cannot both send it.
  const today = localDate();
  const claim = await refs.summarySentOn().transaction(on => (on === today ? undefined : today));
  if (!claim.committed) return false;
  try {
    await sendSummary();
    return true;
  } catch (err) {
    retry().at = Date.now() + RETRY_MS;
    await refs.summarySentOn().set(cfg.summarySentOn || null);
    throw err;
  }
}

module.exports = { measure, add, keepToday, buildSummary, sendSummary, sendIfDue };
