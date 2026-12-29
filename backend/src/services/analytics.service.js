const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const config = require('../config/env');
const { localDate, localHour } = require('../utils/localTime');
const { refs } = require('../config/firebase');
const { MAIN, currentBranch, perBranch } = require('../config/branch');

let mongoClient = null;
let mongoCollection = null;
let mongoTokensCollection = null;

// Column order is the contract with the DM pipeline — keep existing columns
// stable; new fields are appended at the end (org name + serving counter).
const CSV_COLUMNS = [
  'event_type',
  'token_id',
  'token_number',
  'service',
  'timestamp',
  'iso_timestamp',
  'queue_length',
  'wait_duration_seconds',
  'service_duration_seconds',
  'staff_username',   // the counter / operator that served the token
  'org_name',         // organisation name for traceability
  'branch',           // empty in events from before there were branches
];

// Cache the org name (from RTDB config) so each event write doesn't re-read it.
const orgNames = perBranch(() => ({ name: 'QueueLess', ts: 0 }));
async function getOrgName() {
  const kept = orgNames();
  if (Date.now() - kept.ts < 60_000) return kept.name;
  try {
    const snap = await refs.appConfig().once('value');
    Object.assign(kept, { name: snap.val()?.orgName || 'QueueLess', ts: Date.now() });
  } catch { /* keep previous value */ }
  return kept.name;
}

/** This branch's events in MongoDB. Older ones have no branch and belong to the first. */
const ofThisBranch = () => ({ branch: currentBranch() === MAIN ? { $in: [MAIN, null] } : currentBranch() });

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const _csvVerified = new Set();

async function ensureCsvHeader(filepath) {
  if (_csvVerified.has(filepath)) return;
  const dir = path.dirname(filepath);
  await fsp.mkdir(dir, { recursive: true });
  const header = CSV_COLUMNS.join(',');

  let exists = true;
  try { await fsp.access(filepath, fs.constants.F_OK); } catch { exists = false; }

  if (!exists) {
    await fsp.writeFile(filepath, header + '\n', 'utf8');
  } else {
    // If the existing header doesn't match the current schema (e.g. new columns
    // were added), archive the old file and start fresh so rows never go ragged.
    try {
      const fh = await fsp.open(filepath, 'r');
      const { buffer, bytesRead } = await fh.read(Buffer.alloc(4096), 0, 4096, 0);
      await fh.close();
      const firstLine = buffer.toString('utf8', 0, bytesRead).split('\n', 1)[0].trim();
      if (firstLine !== header) {
        await fsp.rename(filepath, `${filepath}.legacy-${Date.now()}`);
        await fsp.writeFile(filepath, header + '\n', 'utf8');
      }
    } catch { /* unreadable — leave it as-is */ }
  }
  _csvVerified.add(filepath);
}

async function appendCsv(event) {
  const filepath = path.resolve(__dirname, '..', '..', config.analytics.csvPath);
  await ensureCsvHeader(filepath);
  const row = CSV_COLUMNS.map(col => csvEscape(event[col])).join(',') + '\n';
  await fsp.appendFile(filepath, row, 'utf8');
}

async function getMongoDb() {
  if (!mongoClient) {
    const { MongoClient } = require('mongodb');
    mongoClient = new MongoClient(config.analytics.mongo.uri, {
      serverSelectionTimeoutMS: 5000,
    });
    await mongoClient.connect();
  }
  return mongoClient.db(config.analytics.mongo.db);
}

async function getMongoCollection() {
  if (mongoCollection) return mongoCollection;
  const db = await getMongoDb();
  mongoCollection = db.collection(config.analytics.mongo.collection);
  return mongoCollection;
}

async function getMongoTokensCollection() {
  if (mongoTokensCollection) return mongoTokensCollection;
  const db = await getMongoDb();
  mongoTokensCollection = db.collection(config.analytics.mongo.tokensCollection);
  return mongoTokensCollection;
}

async function appendMongo(event) {
  const col = await getMongoCollection();
  await col.insertOne(event);
}

/**
 * Mirror a complete token record into MongoDB (the `tokens` collection), keyed by
 * the token's own id. Called at every lifecycle transition (issued / called /
 * served / referred / expired) so Mongo holds the full, current state of every
 * token alongside the append-only `queue_events` log. Firebase RTDB remains the
 * live operational store; this is a durable analytical mirror. Non-fatal on error.
 */
async function upsertTokenRecord(token) {
  if (!config.analytics.mongo.uri || !token || !token.id) return;
  const branch = currentBranch();
  try {
    const col = await getMongoTokensCollection();
    // What customers answered is theirs, and goes when the queue is cleared.
    const { id, answers, ...rest } = token;
    await col.updateOne(
      { _id: id },
      { $set: { ...rest, id, branch, updatedAt: Date.now() } },
      { upsert: true }
    );
  } catch (err) {
    console.error('[analytics] upsertTokenRecord failed (non-fatal):', err.message);
  }
}

async function logEvent(event) {
  const enriched = {
    event_type: event.event_type,
    token_id: event.token_id || null,
    token_number: event.token_number || null,
    service: event.service || null,
    timestamp: event.timestamp || Date.now(),
    iso_timestamp: new Date(event.timestamp || Date.now()).toISOString(),
    queue_length: event.queue_length ?? null,
    wait_duration_seconds: event.wait_duration_seconds ?? null,
    service_duration_seconds: event.service_duration_seconds ?? null,
    staff_username: event.staff_username || null,
    org_name: await getOrgName(),
    branch: currentBranch(),
  };

  const writes = [];
  if (config.analytics.mongo.uri) {
    writes.push(appendMongo(enriched));
  }
  writes.push(appendCsv(enriched));

  await Promise.allSettled(writes);
}

/** This branch's event history from MongoDB, in the same column order as the CSV sink. */
async function exportEventsCsv() {
  const col = await getMongoCollection();
  const events = await col.find(ofThisBranch()).sort({ timestamp: 1 }).toArray();
  const rows = events.map(ev => CSV_COLUMNS.map(c => csvEscape(ev[c])).join(','));
  return [CSV_COLUMNS.join(','), ...rows].join('\n') + '\n';
}

/** The branch of a line in the local file: always the last column. */
const branchOfLine = (line) => line.slice(line.lastIndexOf(',') + 1).trim() || MAIN;

/** The same from the local file, or null when nothing has been written yet. */
async function readEventsFile() {
  const filepath = path.resolve(__dirname, '..', '..', config.analytics.csvPath);
  const content = await fsp.readFile(filepath, 'utf8').catch(() => null);
  if (content === null) return null;
  const [header, ...lines] = content.trim().split('\n');
  return [header, ...lines.filter(l => branchOfLine(l) === currentBranch())].join('\n') + '\n';
}

const STATS_TTL_MS = 30 * 1000;
const statsCache = perBranch(() => ({ data: null, timestamp: 0 }));

async function getTrafficStats() {
  const cache = statsCache();
  if (cache.data && Date.now() - cache.timestamp < STATS_TTL_MS) return cache.data;

  try {
    // Wait times come from the event log, recent weeks only. Averaging over all
    // time meant one bad month kept the figure high for good.
    const since = Date.now() - WINDOW_DAYS * 86400000;
    const recentWaits = [];
    const addWait = (secs) => { if (Number.isFinite(secs) && secs >= 0) recentWaits.push(secs); };

    if (config.analytics.sink === 'mongo') {
      const col = await getMongoCollection();
      const callEvents = await col
        .find({ event_type: 'token_called', timestamp: { $gte: since }, ...ofThisBranch() }, { projection: { wait_duration_seconds: 1 } })
        .toArray();
      callEvents.forEach(ev => addWait(ev.wait_duration_seconds));
    } else {
      const filepath = path.resolve(__dirname, '..', '..', config.analytics.csvPath);
      try {
        const content = await fsp.readFile(filepath, 'utf8');
        const lines = content.trim().split('\n');
        // Build column-name → index map from the header row
        const headerCols = lines[0].split(',').map(c => c.trim());
        const colIdx = {};
        headerCols.forEach((c, i) => { colIdx[c] = i; });
        const dataLines = lines.slice(1);
        dataLines.filter(l => l && branchOfLine(l) === currentBranch()).forEach(line => {
          const parts = line.split(',');
          const eventType = parts[colIdx['event_type']] || '';
          if (eventType === 'token_called') {
            if (Number(parts[colIdx['timestamp']]) >= since) addWait(parseInt(parts[colIdx['wait_duration_seconds']], 10));
          }
        });
      } catch { /* CSV not yet written */ }
    }

    // Use Firebase RTDB as the authoritative source for token counts
    // (covers all historical tokens, including any issued before event-log setup)
    const peakHours = {};
    const peakHoursByService = {};
    const serviceDistribution = {};
    const waits = {};
    let totalIssued = 0;
    let totalExpired = 0;
    let totalReferred = 0;
    let avgServiceSeconds = config.queue.avgServiceTimeSeconds;
    let serviceTimes = {};
    const activeDays = new Set();
    const recentByHour = {};

    const now = Date.now();
    const dailyTrend = {};
    for (let i = 6; i >= 0; i--) {
      const key = localDate(new Date(now - i * 86400000));
      dailyTrend[key] = 0;
    }

    try {
      const fbSnap = await refs.tokens().once('value');
      const fbTokens = Object.values(fbSnap.val() || {});
      totalIssued = fbTokens.length;
      avgServiceSeconds = typicalServiceSeconds(fbTokens).seconds;
      for (const svc of new Set(fbTokens.map(t => t.service || 'general'))) {
        const own = typicalServiceSeconds(fbTokens.filter(t => (t.service || 'general') === svc));
        if (own.samples >= MIN_FINISHED_VISITS) serviceTimes[svc] = own;
      }

      for (const token of fbTokens) {
        if (token.status === 'expired') totalExpired++;
        if (token.referred === true) totalReferred++;
        const ts = token.issuedAt;
        if (!ts) continue;
        const svc = token.service || 'general';
        if (token.calledAt >= ts) (waits[svc] ||= []).push((token.calledAt - ts) / 1000);
        const hour = localHour(new Date(ts));
        const dayKey = localDate(new Date(ts));

        if (ts >= since) {
          activeDays.add(dayKey);
          recentByHour[hour] = (recentByHour[hour] || 0) + 1;
        }
        peakHours[hour] = (peakHours[hour] || 0) + 1;
        if (!peakHoursByService[svc]) peakHoursByService[svc] = {};
        peakHoursByService[svc][hour] = (peakHoursByService[svc][hour] || 0) + 1;
        serviceDistribution[svc] = (serviceDistribution[svc] || 0) + 1;
        if (dayKey in dailyTrend) dailyTrend[dayKey]++;
      }
    } catch (fbErr) {
      console.error('[analytics] Firebase token read failed, falling back to event log:', fbErr.message);
    }

    const dropOffRate = totalIssued > 0 ? (totalExpired / totalIssued) : 0;
    const avgWaitSeconds = steadyMean(recentWaits);
    // Tokens per hour on a normal day. Plain totals only ever grow, so every
    // hour ended up looking busy after enough weeks.
    const arrivalsPerHour = {};
    for (const [h, n] of Object.entries(recentByHour)) {
      arrivalsPerHour[h] = Math.round((n / activeDays.size) * 100) / 100;
    }
    const staffingRecommendation = Object.keys(arrivalsPerHour)
      .map(Number)
      .filter(h => arrivalsPerHour[h] > BUSY_HOUR_TOKENS)
      .sort((a, b) => a - b);

    cache.data = {
      peakHours,
      peakHoursByService,
      totalIssued,
      totalExpired,
      totalReferred,
      dropOffRate,
      avgWaitSeconds,
      avgServiceSeconds,
      serviceTimes,
      arrivalsPerHour,
      daysObserved: activeDays.size,
      staffingRecommendation,
      serviceDistribution,
      avgWaitByService: Object.fromEntries(
        Object.entries(waits).map(([svc, w]) => [svc, Math.round(steadyMean(w))])
      ),
      dailyTrend,
    };
    cache.timestamp = Date.now();
    return cache.data;
  } catch (err) {
    console.error('[analytics] Failed to get traffic stats:', err.message);
    return {
      peakHours: {},
      peakHoursByService: {},
      totalIssued: 0,
      totalExpired: 0,
      totalReferred: 0,
      dropOffRate: 0,
      avgWaitSeconds: 0,
      avgServiceSeconds: config.queue.avgServiceTimeSeconds,
      serviceTimes: {},
      arrivalsPerHour: {},
      daysObserved: 0,
      staffingRecommendation: [],
      serviceDistribution: {},
      dailyTrend: {}
    };
  }
}

/** Mean with the slowest and fastest tenth pulled in, so one odd value cannot drag it. */
function steadyMean(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const low = at(0.1), high = at(0.9);
  return sorted.reduce((sum, v) => sum + Math.min(high, Math.max(low, v)), 0) / sorted.length;
}

/**
 * Typical seconds one visit takes at a counter: the median of recent finished
 * visits, so a token left open over lunch does not distort it. Falls back to
 * the configured default until there are enough visits.
 *
 * This is not the average wait. Waits already include everyone ahead, so using
 * them per person makes estimates grow with the length of the line.
 *
 * Visits closed by auto mode are left out. Their length is the auto mode
 * interval, and the interval is worked out from this figure, so counting them
 * made the two chase each other.
 */
const MIN_DAYS_FOR_HOURS = 3;
const MIN_VISITS_FOR_HOURS = 30;
const WINDOW_DAYS = 28;
const RECENT_VISITS = 200;
const MIN_FINISHED_VISITS = 5;
const MIN_VISIT_SECONDS = 30;
const MAX_VISIT_SECONDS = 2 * 60 * 60;
const BUSY_HOUR_TOKENS = 10;
function typicalServiceSeconds(tokens) {
  const visits = tokens
    .filter(t => t.status === 'served' && !t.autoCalled && t.calledAt && t.servedAt > t.calledAt)
    .filter(t => t.servedAt - t.calledAt <= MAX_VISIT_SECONDS * 1000)
    .sort((a, b) => b.servedAt - a.servedAt)
    .slice(0, RECENT_VISITS)
    .map(t => (t.servedAt - t.calledAt) / 1000)
    .sort((a, b) => a - b);
  if (visits.length < MIN_FINISHED_VISITS) return { seconds: config.queue.avgServiceTimeSeconds, samples: visits.length };
  return { seconds: Math.max(MIN_VISIT_SECONDS, Math.round(visits[Math.floor(visits.length / 2)])), samples: visits.length };
}

/**
 * How busy each hour normally is, as a share of the busiest one. Shares and not
 * counts, because anyone can read them. Null until there are enough days and
 * visits: with a handful, one person makes an hour look like the busiest.
 */
function busyHours({ arrivalsPerHour = {}, daysObserved = 0 } = {}) {
  const top = Math.max(0, ...Object.values(arrivalsPerHour));
  const visits = Object.values(arrivalsPerHour).reduce((a, n) => a + n, 0) * daysObserved;
  if (daysObserved < MIN_DAYS_FOR_HOURS || visits < MIN_VISITS_FOR_HOURS) return null;
  return Object.fromEntries(Object.entries(arrivalsPerHour).map(([h, n]) => [h, Math.round((n / top) * 100)]));
}

/** Seconds per person at one counter: what the admin set, else what was observed there, else overall. */
async function serviceSecondsFor(service) {
  const [stats, queues] = await Promise.all([getTrafficStats(), refs.queues().once('value').catch(() => null)]);
  const set = Object.values(queues?.val() || {}).find(q => q.key === service && !q.archived)?.avgServiceSeconds;
  return set || stats.serviceTimes?.[service]?.seconds || stats.avgServiceSeconds || config.queue.avgServiceTimeSeconds;
}

async function getStaffMetrics() {
  try {
    if (!config.analytics.mongo.uri) return [];
    const col = await getMongoCollection();

    const pipeline = [
      {
        $match: {
          event_type: { $in: ['token_called', 'token_served'] },
          staff_username: { $ne: null, $exists: true },
          ...ofThisBranch(),
        },
      },
      {
        $group: {
          _id: { username: '$staff_username', event_type: '$event_type' },
          count: { $sum: 1 },
          totalSeconds: { $sum: { $ifNull: ['$service_duration_seconds', 0] } },
        },
      },
      {
        $group: {
          _id: '$_id.username',
          events: {
            $push: {
              event_type: '$_id.event_type',
              count: '$count',
              totalSeconds: '$totalSeconds',
            },
          },
        },
      },
    ];

    const results = await col.aggregate(pipeline).toArray();

    return results.map(doc => {
      const servedEvent = doc.events.find(e => e.event_type === 'token_served');
      const calledEvent = doc.events.find(e => e.event_type === 'token_called');
      const tokensServed = servedEvent ? servedEvent.count : 0;
      const totalServiceSeconds = servedEvent ? servedEvent.totalSeconds : 0;
      const avgServiceSeconds = tokensServed > 0 ? Math.round(totalServiceSeconds / tokensServed) : 0;
      return {
        username: doc._id,
        tokensServed,
        avgServiceSeconds,
        tokensCalled: calledEvent ? calledEvent.count : 0,
      };
    }).sort((a, b) => b.tokensServed - a.tokensServed);
  } catch (err) {
    console.error('[analytics] getStaffMetrics failed (non-fatal):', err.message);
    return [];
  }
}

async function close() {
  if (mongoClient) await mongoClient.close();
  mongoClient = null;
  mongoCollection = null;
  mongoTokensCollection = null;
}

module.exports = { logEvent, close, csvEscape, getMongoDb, exportEventsCsv, readEventsFile, CSV_COLUMNS, getTrafficStats, busyHours, serviceSecondsFor, getStaffMetrics, upsertTokenRecord };
