/**
 * What the admin's Model training page shows: the model in use, the MongoDB
 * cluster, how close the visits are to a retraining, and the last runs of the
 * weekly workflow on GitHub.
 *
 * It also hands the weekly workflow its data, so that GitHub needs no access to
 * the database.
 *
 * Read only. Each part answers for itself, so one that is down does not hide
 * the others, and no error text reaches the page: the driver's names servers.
 */
const config = require('../config/env');
const analytics = require('./analytics.service');
const { loadModel } = require('./prediction.service');

// The rules of analytics/models/retrain.py. A test compares them, so change both
// together. The window is only set here.
const RULES = { visits: 100, days: 5, newVisits: 30, windowDays: 180, maxVisitSeconds: 2 * 60 * 60 };
const WORKFLOW = 'model-retraining.yml';
const SCHEDULE = { weekday: 0, hour: 22, minute: 17 }; // UTC, as in the workflow
const BRANCH_PREFIX = 'model/retrained-';

// Step names in the workflow, in the order they run.
const STAGES = [
  ['fetch', 'Fetch the events'],
  ['compare', 'Train and compare with the live model'],
  ['test', 'Test the backend with the new model'],
  ['propose', 'Open the pull request'],
];

const DAY_MS = 86_400_000;

// All that leaves the database for training. No names, notes, staff or ticket ids.
const EXPORT_COLUMNS = ['event_type', 'service', 'timestamp', 'wait_duration_seconds', 'service_duration_seconds', 'branch'];
const EXPORT_EVENTS = ['token_issued', 'token_called', 'token_served'];

/** Keeps an answer for a while, and shares one request between callers. */
function cached(ttlMs, load) {
  let value;
  let at = 0;
  let pending = null;
  return () => {
    if (at && Date.now() - at < ttlMs) return value;
    pending ||= load()
      .then((v) => { value = v; at = Date.now(); return v; })
      .finally(() => { pending = null; });
    return pending;
  };
}

function modelStatus() {
  const model = loadModel();
  if (!model) return null;
  return {
    source: model.source,
    trainedAt: model.trainedAt,
    visits: model.sampleSize,
    confidence: model.confidence,
    counters: Object.entries(model.serviceTime?.byService || {})
      .map(([key, c]) => ({ key, seconds: Math.round(c.typicalSeconds), visits: c.samples })),
  };
}

async function readCluster() {
  const db = await analytics.getMongoDb();
  const started = Date.now();
  await db.command({ ping: 1 });
  const pingMs = Date.now() - started;
  const { collection, tokensCollection } = config.analytics.mongo;
  const [stats, info, events, tokens] = await Promise.all([
    db.command({ dbStats: 1 }),
    db.command({ buildInfo: 1 }),
    db.collection(collection).estimatedDocumentCount(),
    db.collection(tokensCollection).estimatedDocumentCount(),
  ]);
  return {
    state: 'ok', pingMs, version: info.version, database: config.analytics.mongo.db,
    dataBytes: stats.dataSize, storageBytes: stats.storageSize,
    collections: [{ name: collection, documents: events }, { name: tokensCollection, documents: tokens }],
  };
}

/** The finished visits the trainer would accept, per local day. */
async function readVisits(model) {
  const db = await analytics.getMongoDb();
  // A model trained on simulated visits has seen none of the real ones.
  const learnedUntil = model && model.source !== 'simulated' ? Date.parse(model.trainedAt) : 0;
  const days = await db.collection(config.analytics.mongo.collection).aggregate([
    { $match: { event_type: 'token_served', timestamp: { $gte: Date.now() - RULES.windowDays * DAY_MS } } },
    { $lookup: { from: config.analytics.mongo.tokensCollection, localField: 'token_id', foreignField: '_id', as: 'token' } },
    { $project: {
      timestamp: 1,
      auto: { $in: [true, '$token.autoCalled'] },
      usable: { $and: [
        { $gte: ['$service_duration_seconds', 1] },
        { $lte: ['$service_duration_seconds', RULES.maxVisitSeconds] },
      ] },
    } },
    { $group: {
      _id: { $dateToString: { date: { $toDate: '$timestamp' }, format: '%Y-%m-%d', timezone: '+05:00' } },
      auto: { $sum: { $cond: ['$auto', 1, 0] } },
      visits: { $sum: { $cond: [{ $and: ['$usable', { $not: ['$auto'] }] }, 1, 0] } },
      fresh: { $sum: { $cond: [{ $and: ['$usable', { $not: ['$auto'] }, { $gt: ['$timestamp', learnedUntil] }] }, 1, 0] } },
      last: { $max: '$timestamp' },
    } },
  ]).toArray();

  const sum = (key) => days.reduce((n, d) => n + d[key], 0);
  const found = { visits: sum('visits'), days: days.filter(d => d.visits > 0).length, newVisits: sum('fresh') };
  return {
    state: ['visits', 'days', 'newVisits'].every(k => found[k] >= RULES[k]) ? 'ready' : 'collecting',
    ...found,
    autoVisits: sum('auto'),
    lastVisitAt: days.length ? Math.max(...days.map(d => d.last)) : null,
    needs: { visits: RULES.visits, days: RULES.days, newVisits: RULES.newVisits },
    windowDays: RULES.windowDays,
  };
}

/**
 * Recent events of every branch as CSV. Visits that auto mode ended are left
 * out: they end on a timer, so their length says nothing about the work.
 */
async function exportTrainingEvents() {
  const db = await analytics.getMongoDb();
  const { collection, tokensCollection } = config.analytics.mongo;
  const [events, byTimer] = await Promise.all([
    db.collection(collection).find(
      { event_type: { $in: EXPORT_EVENTS }, timestamp: { $gte: Date.now() - RULES.windowDays * DAY_MS } },
      { projection: { _id: 0, token_id: 1, ...Object.fromEntries(EXPORT_COLUMNS.map(c => [c, 1])) } },
    ).toArray(),
    db.collection(tokensCollection).find({ autoCalled: true }, { projection: { _id: 1 } }).toArray(),
  ]);
  const auto = new Set(byTimer.map(t => t._id));
  const kept = events.filter(e => !(e.event_type === 'token_served' && auto.has(e.token_id)));
  const rows = kept.map(e => EXPORT_COLUMNS.map(c => analytics.csvEscape(e[c])).join(','));
  return { csv: `${[EXPORT_COLUMNS.join(','), ...rows].join('\n')}\n`, leftOut: events.length - kept.length };
}

/** Any failure reads as "down". The reason goes to the server's log only. */
const orDown = (what, load) => async () => {
  if (!config.analytics.mongo.uri) return { state: 'off' };
  try {
    return await load();
  } catch (err) {
    console.error(`[training] ${what} unavailable:`, err.message);
    return { state: 'down' };
  }
};

const clusterStatus = cached(15_000, orDown('cluster', readCluster));
const visitStatus = cached(60_000, orDown('visits', () => readVisits(loadModel())));

function nextRun(now = new Date()) {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), SCHEDULE.hour, SCHEDULE.minute));
  next.setUTCDate(next.getUTCDate() + ((SCHEDULE.weekday - next.getUTCDay() + 7) % 7));
  if (next <= now) next.setUTCDate(next.getUTCDate() + 7);
  return next.getTime();
}

function stagesOf(jobs) {
  const steps = jobs.flatMap(j => j.steps || []);
  return STAGES.map(([id, name]) => {
    const step = steps.find(s => s.name === name);
    if (!step || step.conclusion === 'skipped') return { id, state: 'skipped' };
    if (step.status !== 'completed') return { id, state: step.status === 'in_progress' ? 'running' : 'waiting' };
    return { id, state: step.conclusion === 'success' ? 'done' : 'failed' };
  });
}

/** One word for how a run ended, read from which steps ran. */
function resultOf(run, stages) {
  if (run.status !== 'completed') return 'running';
  if (run.conclusion !== 'success') return 'failed';
  const did = (id) => stages.find(s => s.id === id).state === 'done';
  if (!did('fetch')) return 'no_secret';
  if (did('propose')) return 'proposed';
  return did('test') ? 'dry_run' : 'kept';
}

async function github(path) {
  const res = await fetch(`https://api.github.com/repos/${config.training.repo}${path}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'queueless-backend' },
    signal: AbortSignal.timeout(6000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return res.json();
}

async function readPipeline() {
  const url = `https://github.com/${config.training.repo}/actions/workflows/${WORKFLOW}`;
  const list = await github(`/actions/workflows/${WORKFLOW}/runs?per_page=5`);
  if (!list) return { state: 'missing', url };
  const runs = list.workflow_runs || [];
  const [jobs, pulls] = await Promise.all([
    runs.length ? github(`/actions/runs/${runs[0].id}/jobs`) : null,
    github('/pulls?state=open&per_page=50'),
  ]);
  const stages = stagesOf(jobs?.jobs || []);
  const waiting = (pulls || []).find(p => p.head.ref.startsWith(BRANCH_PREFIX));
  return {
    state: runs.length ? resultOf(runs[0], stages) : 'never',
    url,
    stages,
    waiting: waiting ? { url: waiting.html_url, openedAt: Date.parse(waiting.created_at) } : null,
    runs: runs.map(r => ({
      id: r.id, startedAt: Date.parse(r.run_started_at || r.created_at), byHand: r.event !== 'schedule', url: r.html_url,
      result: r.status !== 'completed' ? 'running' : r.conclusion === 'success' ? 'finished' : 'failed',
    })),
  };
}

// GitHub allows 60 anonymous requests an hour, and this takes three.
const pipelineStatus = cached(5 * 60_000, async () => {
  if (!config.training.repo) return { state: 'off' };
  try {
    return await readPipeline();
  } catch (err) {
    console.error('[training] GitHub unavailable:', err.message);
    return { state: 'down' };
  }
});

async function getTrainingStatus() {
  const [cluster, visits, pipeline] = await Promise.all([clusterStatus(), visitStatus(), pipelineStatus()]);
  return {
    checkedAt: Date.now(),
    model: modelStatus(),
    cluster,
    visits,
    pipeline: { ...pipeline, nextRunAt: nextRun() },
  };
}

module.exports = { getTrainingStatus, exportTrainingEvents, EXPORT_COLUMNS, nextRun, RULES, STAGES, SCHEDULE, WORKFLOW, BRANCH_PREFIX };
