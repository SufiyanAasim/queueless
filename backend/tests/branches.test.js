/** Several branches: separate lines, settings, staff and figures, in one organisation. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { refs, __store: store } = require('../src/config/firebase');
const buildApp = require('../src/app');
const config = require('../src/config/env');
const queue = require('../src/services/queue.service');
const autoMode = require('../src/services/autoMode.service');
const analytics = require('../src/services/analytics.service');
const authService = require('../src/services/auth.service');
const branches = require('../src/services/branch.service');
const { runInBranch, currentBranch, branchOfToken } = require('../src/config/branch');

const api = '/api/v1';
let app;
let owner;
const signIn = async (area, username, password = 'testpassword123') => {
  const { body } = await request(app).post(`${api}/${area}/login`).send({ username, password });
  return { user: body.user, headers: { Authorization: `Bearer ${body.token}` } };
};
const at = (req, branch) => (branch ? req.set('X-Branch', branch) : req);
const admin = (method, url, branch, who = owner) => at(request(app)[method](`${api}/admin${url}`).set(who), branch);
// Each visitor has an address of their own, or the limit on new tokens steps in.
let visitor = 0;
const take = (branch, service = 'account') => at(request(app).post(`${api}/tokens`).set('X-Forwarded-For', `10.0.0.${++visitor}`), branch).send({ service });

beforeAll(async () => {
  await authService.bootstrapAdmin();
  await queue.ensureInitialized();
  await refs.appConfig().set({ industry: 'bank', orgName: 'City Bank', location: 'Lahore' });
  app = buildApp();
  app.set('trust proxy', true);
  owner = (await signIn('auth', 'admin')).headers;
  await admin('post', '/queues').send({ label: 'Account', prefix: 'AC' });
  await admin('post', '/queues').send({ label: 'Old', prefix: 'OL' });
  const old = (await admin('get', '/queues')).body.find(q => q.key === 'old');
  await admin('put', `/queues/${old.id}/archive`);
  await admin('post', '/branches').send({ name: 'Karachi Clifton', copyFrom: 'main' });
});
afterAll(() => { try { fs.unlinkSync(path.resolve(__dirname, '..', config.analytics.csvPath)); } catch { /* nothing written */ } });

describe('opening a branch', () => {
  test('starts with the counters and rules it was copied from', async () => {
    const cfg = (await at(request(app).get(`${api}/config`), 'karachi-clifton')).body;
    expect(cfg).toMatchObject({ branch: 'karachi-clifton', orgName: 'City Bank', location: 'Karachi Clifton', industry: 'bank' });
    expect(cfg.queues.map(q => q.key)).toEqual(['account']);
    const main = (await request(app).get(`${api}/config`)).body;
    expect(main).toMatchObject({ branch: 'main', location: 'Lahore', branches: [{ id: 'main', name: 'Lahore' }, { id: 'karachi-clifton', name: 'Karachi Clifton' }] });
    expect(main.queues[0].id).not.toBe(cfg.queues[0].id);
  });

  test('leaves the first branch where its data always was', () => {
    expect(store.queue.state.status).toBe('running');
    expect(store.config.location).toBe('Lahore');
    expect(Object.keys(store.branches)).toEqual(['karachi-clifton']);
    expect(store.branches['karachi-clifton'].staff).toBeUndefined();
  });

  test('refuses names that are empty, taken or unknown', async () => {
    expect((await admin('post', '/branches').send({ name: ' ' })).status).toBe(400);
    expect((await admin('post', '/branches').send({ name: 'karachi clifton' })).status).toBe(409);
    expect((await admin('post', '/branches').send({ name: 'lahore' })).status).toBe(409);
    expect((await admin('post', '/branches').send({ name: 'Multan', copyFrom: '../x' })).status).toBe(404);
    for (const id of ['nowhere', '../queue', 'a/b', '__proto__']) {
      expect((await at(request(app).get(`${api}/config`), id)).body.code).toBe('BRANCH');
    }
  });

  test('a name in another script still gets a safe id', async () => {
    const { body } = await admin('post', '/branches').send({ name: 'ملتان' });
    expect(body.id).toBe('branch');
    expect((await admin('put', '/branches/branch').send({ name: 'Multan' })).body).toEqual({ id: 'branch', name: 'Multan' });
    expect((await admin('put', '/branches/branch/archive').send({ archived: true })).status).toBe(200);
  });
});

describe('each branch has its own line', () => {
  test('numbers, boards and calls do not mix', async () => {
    const [a, b, c] = [await take(), await take('karachi-clifton'), await take('karachi-clifton')].map(r => r.body.token);
    expect([a.number, b.number, c.number]).toEqual([1, 1, 2]);
    expect(branchOfToken(a.id)).toBe('main');
    expect(branchOfToken(b.id)).toBe('karachi-clifton');
    await admin('post', '/queue/call-next', 'karachi-clifton').send({ service: 'account' });
    expect((await admin('get', '/queue')).body.called).toHaveLength(0);
    expect(store.queue.board.n1.status).toBe('waiting');
    expect(store.branches['karachi-clifton'].queue.board.n1.status).toBe('called');
  });

  test('a ticket opens in its own branch, whichever one the page shows', async () => {
    const { id } = (await take('karachi-clifton')).body.token;
    expect((await request(app).get(`${api}/tokens/${id}`)).body.number).toBe(3);
    expect((await at(request(app).get(`${api}/tokens/${id}`), 'main')).status).toBe(200);
    await runInBranch('karachi-clifton', () => refs.token(id).update({ status: 'expired', expiredAt: Date.now() }));
    const again = (await request(app).post(`${api}/tokens/${id}/requeue`)).body.token;
    expect(branchOfToken(again.id)).toBe('karachi-clifton');
    expect((await request(app).get(`${api}/tokens/${id.split('_')[0]}`)).status).toBe(404);
    for (const bad of [`${id}x/`, `${id.split('_')[0]}_..`, 'x_karachi-clifton']) {
      expect((await request(app).get(`${api}/tokens/${encodeURIComponent(bad)}`)).status).toBeGreaterThanOrEqual(400);
    }
  });

  test('feedback lands where the visit was', async () => {
    const { id } = (await take('karachi-clifton')).body.token;
    await runInBranch('karachi-clifton', () => refs.token(id).update({ status: 'served', servedAt: Date.now() }));
    expect((await request(app).post(`${api}/feedback`).send({ tokenId: id, rating: 5 })).status).toBe(201);
    expect((await admin('get', '/feedback')).body.total).toBe(0);
    expect((await admin('get', '/feedback', 'karachi-clifton')).body.total).toBe(1);
  });

  test('pausing, settings and a reset stay in one branch', async () => {
    await admin('post', '/queue/pause', 'karachi-clifton');
    expect((await take('karachi-clifton')).status).toBe(423);
    expect((await take()).status).toBe(201);
    await admin('put', '/config', 'karachi-clifton').send({ slaMinutes: 5 });
    expect((await admin('get', '/config')).body.slaMinutes).toBeUndefined();
    await admin('post', '/queue/reset', 'karachi-clifton');
    expect(store.branches['karachi-clifton'].queue.tokens).toBeUndefined();
    expect(Object.keys(store.queue.tokens).length).toBeGreaterThan(0);
  });

  test('auto mode runs per branch', async () => {
    await admin('post', '/auto-mode/start', 'karachi-clifton').send({ services: ['account'] });
    expect((await admin('get', '/auto-mode', 'karachi-clifton')).body.running).toBe(true);
    expect((await admin('get', '/auto-mode')).body.running).toBe(false);
    await autoMode.stopAutoMode();
    expect((await admin('get', '/auto-mode', 'karachi-clifton')).body.running).toBe(true);
    await admin('post', '/auto-mode/stop', 'karachi-clifton');
  });

  test('jobs visit every open branch, and one failure does not stop the rest', async () => {
    const seen = [];
    await branches.forEachBranch(async () => { seen.push(currentBranch()); if (currentBranch() === 'main') throw new Error('down'); });
    expect(seen).toEqual(['main', 'karachi-clifton']);
  });

  test('figures and the export cover one branch', async () => {
    await runInBranch('karachi-clifton', () => analytics.logEvent({ event_type: 'token_called', token_id: 'k1', service: 'account', wait_duration_seconds: 60 }));
    await analytics.logEvent({ event_type: 'token_called', token_id: 'm1', service: 'account', wait_duration_seconds: 60 });
    const [main, other] = [(await admin('get', '/analytics/export')).text, (await admin('get', '/analytics/export', 'karachi-clifton')).text];
    expect(main).toContain('m1');
    expect(main).not.toContain('k1');
    expect(other).toContain('k1');
    expect(other).not.toContain('m1');
    // Past the half minute that figures are kept for.
    const later = Date.now() + 60_000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(later);
    const [m, k] = [(await admin('get', '/analytics')).body, (await admin('get', '/analytics', 'karachi-clifton')).body];
    clock.mockRestore();
    expect(m.totalIssued).toBeGreaterThan(0);
    expect(k.totalIssued).toBe(0);
  });
});

describe('in MongoDB', () => {
  test('every question is about one branch, and old events belong to the first', async () => {
    const asked = [];
    const saved = [];
    const list = { sort: () => list, toArray: async () => [] };
    const collection = () => ({
      find: (q) => { asked.push(q); return list; },
      aggregate: (steps) => { asked.push(steps[0].$match); return list; },
      insertOne: async (e) => { saved.push(e); },
      updateOne: async (_, change) => { saved.push(change.$set); },
    });
    let mongo;
    let context;
    jest.isolateModules(() => {
      jest.doMock('mongodb', () => ({ MongoClient: class { async connect() {} db() { return { collection }; } async close() {} } }));
      const cfg = require('../src/config/env');
      cfg.analytics = { ...cfg.analytics, sink: 'mongo', mongo: { ...cfg.analytics.mongo, uri: 'mongodb://test', db: 'd', collection: 'e', tokensCollection: 't' } };
      mongo = require('../src/services/analytics.service');
      context = require('../src/config/branch');
    });
    const ask = async () => {
      await mongo.getTrafficStats();
      await mongo.exportEventsCsv();
      await mongo.getStaffMetrics();
      await mongo.logEvent({ event_type: 'token_issued', token_id: 'x' });
      await mongo.upsertTokenRecord({ id: 'x', answers: [{ question: 'a', answer: 'b' }] });
    };
    await ask();
    await context.runInBranch('karachi-clifton', ask);
    expect(asked.map(q => q.branch)).toEqual([...Array(3).fill({ $in: ['main', null] }), ...Array(3).fill('karachi-clifton')]);
    expect(saved.map(e => e.branch)).toEqual(['main', 'main', 'karachi-clifton', 'karachi-clifton']);
    expect(JSON.stringify(saved)).not.toContain('answer');
  });
});

describe('who may go where', () => {
  let sana;
  beforeAll(async () => {
    const make = (username, branch) => admin('post', '/staff', branch).send({ username, password: 'testpassword123', service: 'account', displayName: username });
    await make('ali');
    await make('sana', 'karachi-clifton');
    await admin('post', '/admins').send({ username: 'local', password: 'testpassword123', role: 'admin', branches: ['karachi-clifton'] });
    sana = await signIn('staff', 'sana');
  });

  test('staff always work in their own branch', async () => {
    expect(sana.user.branch).toBe('karachi-clifton');
    const { id } = (await take('karachi-clifton')).body.token;
    const res = await at(request(app).get(`${api}/staff/queue`).set(sana.headers), 'main');
    expect(res.body.waiting.map(t => t.id)).toEqual([id]);
    const mine = Object.keys(store.queue.tokens)[0];
    expect((await request(app).post(`${api}/staff/queue/finish/${mine}`).set(sana.headers)).status).toBe(404);
  });

  test('an admin of one branch cannot reach another', async () => {
    const local = await signIn('auth', 'local');
    expect(local.user.branches).toEqual(['karachi-clifton']);
    const refused = await admin('get', '/queue', null, local.headers);
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ code: 'BRANCH_DENIED', branches: ['karachi-clifton'] });
    const here = (method, url) => admin(method, url, 'karachi-clifton', local.headers);
    expect((await here('get', '/staff')).body.map(s => s.username)).toEqual(['sana']);
    expect((await here('delete', '/staff/ali')).status).toBe(404);
    expect((await here('put', '/staff/ali/service').send({ service: 'account' })).status).toBe(404);
    expect((await here('put', '/staff/sana/branch').send({ branch: 'main' })).status).toBe(403);
    expect((await here('get', '/branches')).body.map(b => b.id)).toEqual(['karachi-clifton']);
    expect((await admin('get', '/audit')).body.some(e => e.action === 'branch.created')).toBe(true);
    expect((await here('get', '/audit')).body.some(e => e.branch !== 'karachi-clifton')).toBe(false);
    for (const [method, url, body] of [
      ['post', '/admins', { username: 'more', password: 'testpassword123' }],
      ['put', '/admins/local/branches', { branches: null }],
      ['delete', '/admins/admin'],
      ['post', '/branches', { name: 'Quetta' }],
      ['put', '/branches/karachi-clifton/archive', { archived: true }],
    ]) expect((await here(method, url).send(body)).status).toBe(403);
  });

  test('access is checked when it is given, and an owner always has all of it', async () => {
    const set = (username, list) => admin('put', `/admins/${username}/branches`).send({ branches: list });
    expect((await set('local', [])).status).toBe(400);
    expect((await set('local', ['nowhere'])).status).toBe(400);
    expect((await set('admin', ['main'])).status).toBe(400);
    expect((await set('local', null)).body.branches).toBeNull();
    const local = await signIn('auth', 'local');
    expect((await admin('get', '/queue', null, local.headers)).status).toBe(200);
  });

  test('moving someone keeps a counter that exists on the other side', async () => {
    await admin('put', '/staff/ali/desk').send({ desk: '2' });
    const res = await admin('put', '/staff/ali/branch').send({ branch: 'karachi-clifton' });
    expect(res.body).toEqual({ username: 'ali', branch: 'karachi-clifton', service: 'account' });
    expect(store.staff.ali.desk).toBeUndefined();
    expect((await admin('get', '/staff')).body).toHaveLength(0);
    expect((await admin('get', '/staff', 'karachi-clifton')).body).toHaveLength(2);
  });

  test('the overview puts the branches side by side', async () => {
    const { body } = await admin('get', '/branches');
    const k = body.find(b => b.id === 'karachi-clifton');
    expect(k).toMatchObject({ name: 'Karachi Clifton', staff: 2, archived: false, today: { waiting: 1 } });
    expect(body.map(b => b.id)).toEqual(['main', 'karachi-clifton', 'branch']);
    expect(JSON.stringify(body)).not.toContain('sana');
  });

  test('a branch closes only when its line is empty, and can open again', async () => {
    const archive = (archived, id = 'karachi-clifton') => admin('put', `/branches/${id}/archive`).send({ archived });
    expect((await archive(true, 'main')).status).toBe(400);
    expect((await archive(true)).status).toBe(409);
    await admin('post', '/queue/reset', 'karachi-clifton');
    expect((await archive(true)).status).toBe(200);
    expect((await take('karachi-clifton')).body.code).toBe('BRANCH');
    expect((await request(app).get(`${api}/staff/queue`).set(sana.headers)).status).toBe(403);
    expect((await request(app).get(`${api}/config`)).body.branches).toHaveLength(1);
    expect((await archive(false)).status).toBe(200);
    expect((await take('karachi-clifton')).status).toBe(201);
  });
});
