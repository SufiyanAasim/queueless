/** Regression tests: one block per bug that reached the released app. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());

const fs = require('fs');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const config = require('../src/config/env');
const { refs } = require('../src/config/firebase');
const buildApp = require('../src/app');
const queueService = require('../src/services/queue.service');
const analyticsService = require('../src/services/analytics.service');
const authService = require('../src/services/auth.service');
const autoModeService = require('../src/services/autoMode.service');
const schedulerService = require('../src/services/scheduler.service');
const appointmentMerge = require('../src/services/appointmentMerge.service');
const { localDate, localTime } = require('../src/utils/localTime');

let app;
let admin;
let staff;
const as = (token) => ({ Authorization: `Bearer ${token}` });
const issue = (over = {}) => queueService.issueToken({ service: 'loan', ...over });

beforeAll(async () => {
  await authService.bootstrapAdmin();
  await queueService.ensureInitialized();
  app = buildApp();
  admin = (await request(app).post('/api/v1/auth/login').send({ username: 'admin', password: 'testpassword123' })).body.token;
  await request(app).post('/api/v1/admin/staff').set(as(admin))
    .send({ username: 'teller', password: 'tellerpass1', service: 'loan', pin: '4321' }).expect(201);
  staff = (await request(app).post('/api/v1/staff/login').send({ username: 'teller', password: 'tellerpass1' })).body.token;
});

beforeEach(() => queueService.resetQueue());
afterEach(() => autoModeService.stopAutoMode());
afterAll(() => { try { fs.unlinkSync(process.env.ANALYTICS_CSV_PATH); } catch { /* nothing written */ } });

test('the real .env and MongoDB are never used by tests', () => {
  expect(config.analytics.mongo.uri).toBeUndefined();
  expect(config.firebase.projectId).toBe('test-project');
});

describe('sessions survive a wrong password in a form', () => {
  test.each([['admin', () => admin], ['staff', () => staff]])('%s change-password answers 400', async (area, token) => {
    const res = await request(app).post(`/api/v1/${area}/change-password`).set(as(token()))
      .send({ currentPassword: 'not-the-password', newPassword: 'another-pass-1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/current password/i);
  });

  test('missing fields answer 400, not 500', async () => {
    const res = await request(app).post('/api/v1/admin/change-password').set(as(admin)).send({});
    expect(res.status).toBe(400);
  });
});

test('a request without a body gets a normal answer, not a server error', async () => {
  const post = (path, token) => request(app).post(`/api/v1${path}`).set(token ? as(token) : {});
  expect((await post('/auth/login')).status).toBe(400);
  expect((await post('/staff/login/pin')).status).toBe(400);
  expect((await post('/feedback')).status).toBe(400);
  expect((await post('/appointments')).status).toBe(400);
  expect((await post('/admin/staff', admin)).status).toBe(400);
  expect((await post('/admin/queue/pause-service', admin)).status).toBe(400);
  expect((await post('/staff/change-password', staff)).status).toBe(400);
  await issue();
  expect((await post('/staff/queue/call-next', staff)).status).toBe(200);
});

describe('staff no-show', () => {
  test('staff can skip a token at their own counter', async () => {
    const t = await issue();
    await request(app).post(`/api/v1/staff/queue/skip/${t.id}`).set(as(staff)).expect(200);
    expect((await refs.token(t.id).once('value')).val().status).toBe('expired');
  });

  test('but not at another counter', async () => {
    const t = await issue({ service: 'forex' });
    await request(app).post(`/api/v1/staff/queue/skip/${t.id}`).set(as(staff)).expect(403);
    expect((await refs.token(t.id).once('value')).val().status).toBe('waiting');
  });

  test('and not without signing in', async () => {
    const t = await issue();
    await request(app).post(`/api/v1/staff/queue/skip/${t.id}`).expect(401);
  });
});

describe('staff accounts', () => {
  test('lists never include password or PIN hashes', async () => {
    const res = await request(app).get('/api/v1/admin/staff').set(as(admin));
    expect(res.body[0].hasPin).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|\$2[aby]\$/i);
  });

  test.each([
    [{ username: 'a.b.c', password: 'longenough1', service: 'loan' }, 400],
    [{ username: 'nopass', service: 'loan' }, 400],
    [{ username: 'noservice', password: 'longenough1' }, 400],
    [{ username: 'samepin', password: 'longenough1', service: 'loan', pin: '4321' }, 409],
  ])('rejects bad input %#', async (body, status) => {
    const res = await request(app).post('/api/v1/admin/staff').set(as(admin)).send(body);
    expect(res.status).toBe(status);
  });

  test('sign-in with impossible or missing values does not crash', async () => {
    await request(app).post('/api/v1/staff/login').send({ username: 'a.b#c', password: 'whatever12' }).expect(401);
    await request(app).post('/api/v1/staff/login').send({}).expect(400);
    await request(app).post('/api/v1/auth/login').send({ username: 'a.b#c', password: 'whatever12' }).expect(401);
  });

  test('PIN sign-in still works', async () => {
    const res = await request(app).post('/api/v1/staff/login/pin').send({ pin: '4321' });
    expect(res.body.user.username).toBe('teller');
  });

  test('a reassigned person calls from the new counter without signing in again', async () => {
    const t = await issue({ service: 'forex' });
    await request(app).put('/api/v1/admin/staff/teller/service').set(as(admin)).send({ service: 'forex' }).expect(200);
    const res = await request(app).post('/api/v1/staff/queue/call-next').set(as(staff));
    await request(app).put('/api/v1/admin/staff/teller/service').set(as(admin)).send({ service: 'loan' });
    expect(res.body.called.id).toBe(t.id);
  });

  test('a removed account can no longer call tokens', async () => {
    const ghost = jwt.sign({ sub: 'ghost', role: 'staff', service: 'loan' }, config.jwt.secret);
    await request(app).post('/api/v1/staff/queue/call-next').set(as(ghost)).expect(401);
  });
});

test('calling a regular token while a priority customer waits returns a usable code', async () => {
  await issue();
  await issue({ service: 'forex', priority: 'priority' });
  const res = await request(app).post('/api/v1/admin/queue/call-next').set(as(admin)).send({ service: 'loan' });
  expect(res.status).toBe(409);
  expect(res.body.code).toBe('PRIORITY_BLOCKING');
});

test('checking a token status is not rate limited, taking tokens is', async () => {
  const t = await issue();
  for (let i = 0; i < 15; i++) await request(app).get(`/api/v1/tokens/${t.id}`).expect(200);
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await request(app).post('/api/v1/tokens').send({ service: 'loan' })).status);
  expect(codes.filter(c => c === 201)).toHaveLength(10);
  expect(codes.at(-1)).toBe(429);
});

test('a disabled or archived counter takes no new tokens or referrals', async () => {
  const { body } = await request(app).post('/api/v1/admin/queues').set(as(admin)).send({ label: 'Night Desk' });
  const { id, key } = body.queue;
  const t = await issue();
  await expect(issue({ service: key })).resolves.toMatchObject({ service: key });
  await request(app).put(`/api/v1/admin/queues/${id}/enabled`).set(as(admin)).send({ enabled: false }).expect(200);
  await expect(issue({ service: key })).rejects.toMatchObject({ statusCode: 423 });
  await expect(queueService.referToken(t.id, { toService: key })).rejects.toMatchObject({ statusCode: 400 });
});

describe('auto mode', () => {
  test('resumes after a restart with the same counters', async () => {
    await refs.queueState().update({ autoMode: { enabled: true, intervalSeconds: 60, services: ['loan'] } });
    expect(autoModeService.isRunning()).toBe(false);
    expect(await autoModeService.resumeAutoMode()).toBe(true);
    expect(autoModeService.isRunning()).toBe(true);
    expect((await refs.queueState().once('value')).val().autoMode.services).toEqual(['loan']);
  });

  test('a stop that arrives while it is starting wins', async () => {
    const starting = autoModeService.startAutoMode(['loan']);
    await autoModeService.stopAutoMode();
    await starting;
    expect(autoModeService.isRunning()).toBe(false);
    expect((await refs.queueState().once('value')).val().autoMode.enabled).toBe(false);
  });

  test('the daily reset switches it off', async () => {
    await autoModeService.startAutoMode(['loan']);
    await refs.appConfig().update({ autoResetTime: localTime() });
    await schedulerService.tick();
    await refs.appConfig().update({ autoResetTime: null });
    expect(autoModeService.isRunning()).toBe(false);
  });
});

describe('appointments', () => {
  const booking = { name: 'Sample Customer', service: 'loan', date: '2999-01-15', timeSlot: '10:30' };
  const book = (over) => request(app).post('/api/v1/appointments').send({ ...booking, ...over });

  test('accepts a valid slot as a pending request', async () => {
    const res = await book();
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
  });

  test.each([{ date: '2020-01-01' }, { date: '2999-02-31' }, { timeSlot: '27:00' }, { name: '' }, { name: 'x'.repeat(101) }])(
    'rejects %o', async (over) => { expect((await book(over)).status).toBe(400); });

  test('a merged appointment keeps the customer name', async () => {
    await refs.appointment('a1').set({ ...booking, id: 'a1', status: 'confirmed', date: localDate(), timeSlot: localTime() });
    await appointmentMerge.mergeTick();
    const token = Object.values((await refs.tokens().once('value')).val())[0];
    expect(token.patientName).toBe('Sample Customer');
    expect(token.priority).toBe('priority');
  });
});

test('saving one setting leaves the others alone', async () => {
  await request(app).put('/api/v1/admin/config').set(as(admin)).send({ location: 'First floor' }).expect(200);
  await request(app).put('/api/v1/admin/config').set(as(admin)).send({ orgName: 'Main Branch' }).expect(200);
  expect((await refs.appConfig().once('value')).val().location).toBe('First floor');
  await request(app).put('/api/v1/admin/config').set(as(admin)).send({ autoResetTime: '27:99' }).expect(400);
});

describe('wait estimates use how long a visit takes, not how long people waited', () => {
  // 02:30 on the 2nd in Karachi is still the 1st in UTC.
  const issuedAt = Date.parse('2030-01-01T21:30:00Z');
  let clock;
  beforeEach(async () => {
    clock = jest.spyOn(Date, 'now').mockReturnValue(issuedAt + 60 * 60_000);
    const tokens = {};
    for (let i = 0; i < 5; i++) {
      const calledAt = issuedAt + 40 * 60_000;
      tokens[`t${i}`] = { id: `t${i}`, number: i + 1, service: 'loan', status: 'served', issuedAt, calledAt, servedAt: calledAt + 240_000 };
    }
    await refs.tokens().set(tokens);
  });
  afterEach(() => clock.mockRestore());

  test('five 4 minute visits after 40 minute waits give 4 minutes per person', async () => {
    const res = await request(app).get('/api/v1/config').expect(200);
    expect(res.body.avgServiceSeconds).toBe(240);
  });

  test('hours and days are counted in local time', async () => {
    clock.mockReturnValue(issuedAt + 120 * 60_000);
    const stats = await analyticsService.getTrafficStats();
    expect(stats.peakHours).toEqual({ 2: 5 });
    expect(stats.avgWaitByService).toEqual({ loan: 2400 });
    expect(stats.dailyTrend['2030-01-02']).toBe(5);
  });
});

test('the assistant and forecast count people at the built-in counters', async () => {
  for (let i = 0; i < 3; i++) await queueService.issueToken({ service: 'loan' });
  const { retrieveContext } = require('../src/ai/retrieval');
  const context = await retrieveContext();
  expect(context.queues).toEqual([expect.objectContaining({ key: 'loan', label: 'Loan', waitingCount: 3 })]);
  expect(context.predictions.queues[0].waitingCount).toBe(3);
});
