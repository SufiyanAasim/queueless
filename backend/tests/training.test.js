/** The Model training page: what it reports, and what it must never pass on. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const config = require('../src/config/env');
const rules = require('../src/services/training.service');
// Taken here: the tests below replace the module for a while.
const analytics = require('../src/services/analytics.service');

const repo = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8').replace(/\r/g, '');
const workflow = repo('.github/workflows/model-retraining.yml');

/** The service caches its answers, so every test loads a fresh copy. */
async function status({ db, github = {} } = {}) {
  config.analytics.mongo.uri = db ? 'mongodb://user:hunter2@private-host/' : undefined;
  global.fetch = jest.fn(async (url) => {
    const key = Object.keys(github).find(k => url.includes(k));
    if (github.down) throw new Error('offline');
    return key ? { ok: true, status: 200, json: async () => github[key] } : { ok: false, status: 404 };
  });
  let result;
  await jest.isolateModulesAsync(async () => {
    jest.doMock('../src/config/env', () => config);
    jest.doMock('../src/services/analytics.service', () => ({
      getMongoDb: async () => { if (db instanceof Error) throw db; return db; },
    }));
    result = await require('../src/services/training.service').getTrainingStatus();
  });
  return result;
}

const day = (visits, fresh = visits, auto = 0) => ({ _id: 'x', visits, fresh, auto, last: 1_700_000_000_000 });
const database = (days) => ({
  command: async (c) => (c.dbStats ? { dataSize: 47_000, storageSize: 90_000 } : c.buildInfo ? { version: '8.0.4' } : {}),
  collection: () => ({ estimatedDocumentCount: async () => 12, aggregate: () => ({ toArray: async () => days }) }),
});

const step = (name, conclusion = 'success', state = 'completed') => ({ name, conclusion, status: state });
const STEP = Object.fromEntries(rules.STAGES);
const run = (over = {}) => ({
  id: 7, status: 'completed', conclusion: 'success', event: 'schedule', html_url: 'https://github.com/run/7',
  run_started_at: '2026-12-27T22:17:00Z', ...over,
});
const github = (steps, over, pulls = []) => ({
  '/runs?': { workflow_runs: [run(over)] }, '/jobs': { jobs: [{ steps }] }, '/pulls?': pulls,
});

const realFetch = global.fetch;
let errors;
beforeEach(() => { errors = jest.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { errors.mockRestore(); global.fetch = realFetch; config.analytics.mongo.uri = undefined; });

describe('the numbers and names it shares with the pipeline', () => {
  test('match the training scripts', () => {
    const number = (text, name) => Number(text.match(new RegExp(`^${name} = (\\d+)`, 'm'))[1]);
    const retrain = repo('analytics/models/retrain.py');
    expect(number(retrain, 'MIN_VISITS')).toBe(rules.RULES.visits);
    expect(number(retrain, 'MIN_DAYS')).toBe(rules.RULES.days);
    expect(number(retrain, 'MIN_TEST_VISITS')).toBe(rules.RULES.newVisits);
    const columns = repo('analytics/data_collection/training_export.py').match(/^COLUMNS = (\[.+\])$/m)[1];
    expect(JSON.parse(columns)).toEqual(rules.EXPORT_COLUMNS);
    expect(repo('analytics/models/train_predictor.py')).toContain('MAX_VISIT_SECONDS = 2 * 60 * 60');
  });

  test('match the workflow', () => {
    for (const [, name] of rules.STAGES) expect(workflow).toContain(`- name: ${name}\n`);
    const { minute, hour, weekday } = rules.SCHEDULE;
    expect(workflow).toContain(`- cron: '${minute} ${hour} * * ${weekday}'`);
    expect(workflow).toContain(`BRANCH: ${rules.BRANCH_PREFIX}`);
  });
});

test('the next run is always the coming Sunday evening in UTC', () => {
  const at = (iso) => new Date(rules.nextRun(new Date(iso))).toISOString();
  expect(at('2026-12-29T10:00:00Z')).toBe('2027-01-03T22:17:00.000Z');
  expect(at('2027-01-03T22:16:59Z')).toBe('2027-01-03T22:17:00.000Z');
  expect(at('2027-01-03T22:17:00Z')).toBe('2027-01-10T22:17:00.000Z');
});

describe('the data', () => {
  test('is ready only when every rule is met', async () => {
    const enough = Array.from({ length: 5 }, () => day(20));
    expect((await status({ db: database(enough) })).visits).toMatchObject({ state: 'ready', visits: 100, days: 5, newVisits: 100 });
    expect((await status({ db: database(enough.slice(1)) })).visits.state).toBe('collecting');
    expect((await status({ db: database([...enough.slice(1), day(20, 0)]) })).visits.newVisits).toBe(80);
    const seen = enough.map(() => day(20, 4));
    expect((await status({ db: database(seen) })).visits).toMatchObject({ state: 'collecting', newVisits: 20 });
  });

  test('days with only auto mode visits do not count as days', async () => {
    const { visits } = await status({ db: database([day(3), day(0, 0, 9)]) });
    expect(visits).toMatchObject({ visits: 3, days: 1, autoVisits: 9 });
  });
});

describe('the cluster', () => {
  test('reports its size and collections', async () => {
    const { cluster } = await status({ db: database([]) });
    expect(cluster).toMatchObject({ state: 'ok', version: '8.0.4', dataBytes: 47_000, storageBytes: 90_000 });
    expect(cluster.collections.map(c => c.name)).toEqual(['queue_events', 'tokens']);
  });

  test('is off without MONGO_URI, and the rest still answers', async () => {
    const s = await status({ github: github([]) });
    expect(s.cluster).toEqual({ state: 'off' });
    expect(s.visits).toEqual({ state: 'off' });
    expect(s.model.source).toBe('simulated');
    expect(s.pipeline.state).toBe('no_secret');
  });

  test('a failure never passes on the server name or the password', async () => {
    const s = await status({ db: new Error('connect to private-host as user:hunter2') });
    expect(s.cluster).toEqual({ state: 'down' });
    expect(JSON.stringify(s)).not.toMatch(/private-host|hunter2/);
  });
});

describe('the last run', () => {
  const all = [step(STEP.fetch), step(STEP.compare), step(STEP.test), step(STEP.propose)];
  const skip = (n) => all.map((s, i) => (i < n ? s : { ...s, conclusion: 'skipped' }));
  test.each([
    ['proposed', github(all)],
    ['dry_run', github(skip(3))],
    ['kept', github(skip(1).map((s, i) => (i === 1 ? all[1] : s)))],
    ['no_secret', github(skip(0))],
    ['failed', github([step(STEP.fetch, 'failure')], { conclusion: 'failure' })],
    ['running', github([step(STEP.fetch), step(STEP.compare, null, 'in_progress')], { status: 'in_progress', conclusion: null })],
    ['never', { ...github([]), '/runs?': { workflow_runs: [] } }],
    ['missing', {}],
    ['down', { down: true }],
  ])('reads as %s', async (state, answers) => {
    const { pipeline } = await status({ github: answers });
    expect(pipeline.state).toBe(state);
    expect(pipeline.nextRunAt).toBeGreaterThan(Date.now());
  });

  test('a proposed model that waits for a decision is linked, other pull requests are not', async () => {
    const pull = (ref) => ({ head: { ref }, html_url: `https://github.com/pull/${ref}`, created_at: '2026-12-28T00:00:00Z' });
    const waitingFor = async (refs) => (await status({ github: github(all, {}, refs.map(pull)) })).pipeline.waiting;
    expect(await waitingFor(['tuning'])).toBeNull();
    expect((await waitingFor(['tuning', 'model/retrained-9'])).url).toContain('model/retrained-9');
  });
});

test('only admins can read it', async () => {
  global.fetch = jest.fn(async () => ({ ok: false, status: 404 }));
  const authService = require('../src/services/auth.service');
  await authService.bootstrapAdmin();
  const app = require('../src/app')();
  await request(app).get('/api/v1/admin/training').expect(401);
  const { token } = (await request(app).post('/api/v1/auth/login').send({ username: 'admin', password: 'testpassword123' })).body;
  const res = await request(app).get('/api/v1/admin/training').set({ Authorization: `Bearer ${token}` }).expect(200);
  expect(res.body.model.counters.length).toBeGreaterThan(0);
});

describe('the export for the weekly workflow', () => {
  const KEY = 'k'.repeat(40);
  const served = (id, extra) => ({ event_type: 'token_served', token_id: id, service: 'loan', timestamp: 1, service_duration_seconds: 60, ...extra });
  let asked;
  const app = (db) => {
    jest.spyOn(analytics, 'getMongoDb').mockImplementation(async () => { if (db instanceof Error) throw db; return db; });
    return require('../src/app')();
  };
  const data = {
    collection: (name) => ({ find: (query, options) => {
      asked[name] = { query, options };
      return { toArray: async () => (name === 'tokens' ? [{ _id: 'timed' }] : [
        served('a', { staff_username: 'sana', patientName: 'Umar', email: 'u@x.pk' }), served('timed'), { ...served('timed'), event_type: 'token_issued' },
        served('b', { service: 'a,b', branch: 'karachi' }),
      ]) };
    } }),
  };
  const get = (db, key = KEY) => {
    const call = request(app(db)).get('/api/v1/training/events');
    return key ? call.set({ Authorization: `Bearer ${key}` }) : call;
  };
  beforeEach(() => { asked = {}; config.training.key = KEY; config.analytics.mongo.uri = 'mongodb://test'; });
  afterEach(() => { config.training.key = null; jest.restoreAllMocks(); });

  test('gives times and counters, and nothing about people', async () => {
    const res = await get(data).expect(200).expect('Content-Type', /csv/).expect('X-Left-Out', '1').expect('Cache-Control', 'no-store');
    expect(res.text.split('\n')).toEqual([
      'event_type,service,timestamp,wait_duration_seconds,service_duration_seconds,branch',
      'token_served,loan,1,,60,', 'token_issued,loan,1,,60,', 'token_served,"a,b",1,,60,karachi', '',
    ]);
    expect(Object.keys(asked.queue_events.options.projection).sort()).toEqual(['_id', 'token_id', ...rules.EXPORT_COLUMNS].sort());
    expect(asked.tokens.options.projection).toEqual({ _id: 1 });
  });

  test('needs its own key: no key, a wrong one or an admin session is refused', async () => {
    const { token } = (await request(app(data)).post('/api/v1/auth/login').send({ username: 'admin', password: 'testpassword123' })).body;
    expect(token).toBeTruthy();
    for (const key of [null, 'x', `${KEY}x`, token]) await get(data, key).expect(401);
    expect(asked).toEqual({});
  });

  test('the key opens nothing else', async () => {
    await request(app(data)).get('/api/v1/admin/training').set({ Authorization: `Bearer ${KEY}` }).expect(401);
    await request(app(data)).get('/api/v1/admin/analytics/export').set({ Authorization: `Bearer ${KEY}` }).expect(401);
  });

  test('is closed without a key or without a database', async () => {
    config.training.key = null;
    await get(data, '').expect(404);
    config.training.key = KEY;
    config.analytics.mongo.uri = undefined;
    await get(data).expect(404);
  });

  test('a database that is down does not show its address', async () => {
    const res = await get(new Error('connect to private-host as user:hunter2')).expect(503);
    expect(res.text).not.toMatch(/private-host|hunter2/);
  });

  test('guessing is slowed down', async () => {
    const server = app(data);
    const tries = [];
    for (let i = 0; i < 11; i++) tries.push((await request(server).get('/api/v1/training/events').set({ Authorization: 'Bearer no' })).status);
    expect(tries).toEqual([...Array(10).fill(401), 429]);
  });
});
