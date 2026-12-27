/** Several desks on one line, missed calls, fair turns, and counters that are closed or full. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());

const fs = require('fs');
const request = require('supertest');
const { refs } = require('../src/config/firebase');
const buildApp = require('../src/app');
const queue = require('../src/services/queue.service');
const analytics = require('../src/services/analytics.service');
const autoMode = require('../src/services/autoMode.service');
const authService = require('../src/services/auth.service');
const { orderLine } = require('../src/services/line.service');
const { minutesToClose, unavailable } = require('../src/services/availability.service');

const api = '/api/v1';
let app;
let admin;
const staff = {};
const take = async (n, extra = {}) => { const out = []; for (let i = 0; i < n; i++) out.push(await queue.issueToken({ service: 'loan', ...extra })); return out; };
const at = (desk) => queue.callNextToken('loan', null, { desk });
const token = async (id) => (await refs.token(id).once('value')).val();
const line = async () => (await queue.getActiveQueue()).waiting.map(t => t.number);
const board = async (n) => (await refs.board().once('value')).val()?.[`n${n}`];
const setQueue = (extra) => refs.queueDef('q1').set({ id: 'q1', key: 'loan', label: 'Loans', enabled: true, archived: false, ...extra });

beforeAll(async () => {
  await authService.bootstrapAdmin();
  await queue.ensureInitialized();
  app = buildApp();
  const login = async (path, body) => ({ Authorization: `Bearer ${(await request(app).post(api + path).send(body)).body.token}` });
  admin = await login('/auth/login', { username: 'admin', password: 'testpassword123' });
  for (const name of ['sara', 'omar']) {
    await request(app).post(`${api}/admin/staff`).set(admin).send({ username: name, password: 'longenough1', service: 'loan' });
    staff[name] = await login('/staff/login', { username: name, password: 'longenough1' });
  }
});
beforeEach(async () => {
  await queue.resetQueue();
  await refs.queues().remove();
  await refs.appConfig().set({ industry: 'bank', orgName: 'Test Branch' });
  for (const name of ['sara', 'omar']) await refs.staffMember(name).update({ desk: null });
});
afterAll(() => { try { fs.unlinkSync(process.env.ANALYTICS_CSV_PATH); } catch { /* nothing written */ } });

describe('several desks on one line', () => {
  test('each desk gets the next person and finishes only its own', async () => {
    const [a, b, c] = await take(3);
    await at('1');
    await at('2');
    expect((await queue.getActiveQueue()).called.map(t => t.desk).sort()).toEqual(['1', '2']);
    await at('1');
    expect((await token(a.id)).status).toBe('served');
    expect(await token(b.id)).toMatchObject({ status: 'called', desk: '2' });
    expect(await token(c.id)).toMatchObject({ status: 'called', desk: '1' });
  });

  test('two desks that press together never get the same person', async () => {
    await take(6);
    const calls = await Promise.all(['1', '2', '3', '4', '5', '6'].map(at));
    expect(calls.map(r => r.called.number).sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  test('a call that fails does not block the ones after it', async () => {
    await take(1);
    await queue.pauseQueue();
    await expect(at('1')).rejects.toMatchObject({ statusCode: 423 });
    await queue.resumeQueue();
    expect((await at('1')).called.number).toBe(1);
  });

  test('staff set their desk, and their calls and the public board carry it', async () => {
    await take(2);
    for (const [name, desk] of [['sara', '1'], ['omar', 'Room 4']]) {
      expect((await request(app).put(`${api}/staff/desk`).set(staff[name]).send({ desk })).body.desk).toBe(desk);
      await request(app).post(`${api}/staff/queue/call-next`).set(staff[name]).send({});
    }
    expect((await board(1)).desk).toBe('1');
    expect((await board(2)).desk).toBe('Room 4');
    expect((await request(app).get(`${api}/staff/profile`).set(staff.omar)).body.desk).toBe('Room 4');
  });

  test('changing desk takes the customer along', async () => {
    const [a] = await take(1);
    await request(app).put(`${api}/staff/desk`).set(staff.sara).send({ desk: '1' });
    await request(app).post(`${api}/staff/queue/call-next`).set(staff.sara).send({});
    await request(app).put(`${api}/admin/staff/sara/desk`).set(admin).send({ desk: '7' });
    expect((await token(a.id)).desk).toBe('7');
    await request(app).post(`${api}/staff/queue/call-next`).set(staff.sara).send({});
    expect((await token(a.id)).status).toBe('served');
  });

  test('refuses a desk name that is not one', async () => {
    for (const desk of ['<b>1</b>', 'a very long desk name', '../x']) {
      expect((await request(app).put(`${api}/staff/desk`).set(staff.sara).send({ desk })).status).toBe(400);
    }
  });

  test('an admin has to say which desk once several are serving', async () => {
    await take(3);
    await at('1');
    await at('2');
    const call = (body) => request(app).post(`${api}/admin/queue/call-next`).set(admin).send({ service: 'loan', ...body });
    expect((await call({})).body.code).toBe('CHOOSE_DESK');
    expect((await call({ desk: '2' })).body.called.number).toBe(3);
  });

  test('the wait is shared between the desks that are serving', async () => {
    const tokens = await take(6);
    await at('1');
    const one = (await queue.getTokenStatus(tokens[5].id));
    await at('2');
    const two = (await queue.getTokenStatus(tokens[5].id));
    expect(two.estimatedWaitSeconds / two.peopleAhead).toBeCloseTo(one.estimatedWaitSeconds / one.peopleAhead / 2, 0);
  });

  test('finishing without calling anyone leaves the line as it is', async () => {
    const [a] = await take(2);
    await request(app).post(`${api}/staff/queue/call-next`).set(staff.sara).send({});
    const res = await request(app).post(`${api}/staff/queue/finish/${a.id}`).set(staff.sara);
    expect(res.body.served).toBe(1);
    expect(await line()).toEqual([2]);
    expect(await board(1)).toBeUndefined();
    expect((await request(app).post(`${api}/staff/queue/finish/${a.id}`).set(staff.sara)).status).toBe(400);
  });
});

describe('missed calls', () => {
  const miss = async (n = 1) => { const all = await take(n); await at(null); await queue.skipToken(all[0].id); return all; };
  const back = (id) => request(app).post(`${api}/tokens/${id}/back`);

  test('calling again updates the public board but not the time of the visit', async () => {
    const [a] = await take(1);
    await at(null);
    const { calledAt } = await token(a.id);
    const res = await request(app).post(`${api}/staff/queue/recall/${a.id}`).set(staff.sara);
    expect(res.body.recalls).toBe(1);
    expect((await token(a.id)).calledAt).toBe(calledAt);
    expect((await board(1)).recalledAt).toBeGreaterThanOrEqual(calledAt);
  });

  test('only someone at a counter can be called again', async () => {
    const [a] = await take(1);
    expect((await request(app).post(`${api}/staff/queue/recall/${a.id}`).set(staff.sara)).status).toBe(400);
  });

  test('a customer comes back with the same number after the next three', async () => {
    const [a] = await miss(6);
    expect((await queue.getTokenStatus(a.id))).toMatchObject({ missed: true, canReturn: true });
    const res = await back(a.id);
    expect(res.body.token).toMatchObject({ number: 1, status: 'waiting', peopleAhead: 3, missed: false });
    expect(await line()).toEqual([2, 3, 4, 1, 5, 6]);
  });

  test('works once from the phone, then staff can still help', async () => {
    const [a] = await miss(2);
    await back(a.id);
    await queue.skipToken(a.id);
    expect((await back(a.id)).status).toBe(409);
    expect((await request(app).post(`${api}/staff/queue/return/${a.id}`).set(staff.sara)).status).toBe(200);
    expect(await line()).toEqual([1, 2]);
  });

  test('is refused after half an hour, and for a token nobody called', async () => {
    const [a, b] = await miss(2);
    await refs.token(a.id).update({ skippedAt: Date.now() - 31 * 60 * 1000 });
    expect((await back(a.id)).status).toBe(409);
    expect((await back(b.id)).status).toBe(400);
  });

  test('a ticket cannot both come back and be replaced by a new one', async () => {
    const [a] = await miss(2);
    await queue.requeueToken(a.id);
    expect((await back(a.id)).status).toBe(409);
  });

  test('staff cannot touch a ticket of another counter', async () => {
    const other = await queue.issueToken({ service: 'forex' });
    await queue.callNextToken('forex');
    for (const action of ['finish', 'recall', 'return']) {
      expect((await request(app).post(`${api}/staff/queue/${action}/${other.id}`).set(staff.sara)).status).toBe(403);
    }
  });
});

describe('fair turns', () => {
  const run = async (n) => { const out = []; for (let i = 0; i < n; i++) out.push((await at(null)).called.number); return out; };

  test('a regular customer is called after the chosen number of priority ones', async () => {
    await refs.appConfig().update({ priorityRatio: 2 });
    await take(3);
    await take(5, { priority: 'priority' });
    expect(await run(8)).toEqual([4, 5, 1, 6, 7, 2, 8, 3]);
  });

  test('the place shown to the customer is the order people are really called in', async () => {
    await refs.appConfig().update({ priorityRatio: 2 });
    const regular = await take(2);
    await take(4, { priority: 'priority' });
    await run(1);
    expect((await queue.getTokenStatus(regular[0].id)).peopleAhead).toBe(1);
    expect((await queue.getTokenStatus(regular[1].id)).peopleAhead).toBe(4);
  });

  test('without it, priority still goes first everywhere', async () => {
    await take(1);
    await queue.issueToken({ service: 'forex', priority: 'priority' });
    await expect(at(null)).rejects.toMatchObject({ code: 'PRIORITY_BLOCKING' });
    await refs.appConfig().update({ priorityRatio: 3 });
    expect((await at(null)).called.number).toBe(1);
  });

  test('a priority customer is not delayed when nobody regular waits', () => {
    const p = [1, 2, 3].map(number => ({ number, priority: 'priority' }));
    expect(orderLine(p, 1, 5).map(t => t.number)).toEqual([1, 2, 3]);
  });

  test('settings accept 1 to 10 or nothing', async () => {
    const put = (priorityRatio) => request(app).put(`${api}/admin/config`).set(admin).send({ priorityRatio });
    for (const bad of [0, 11, 1.5, '3']) expect((await put(bad)).status).toBe(400);
    expect((await put(3)).status).toBe(200);
    expect((await request(app).get(`${api}/config`)).body.priorityRatio).toBe(3);
    await put(null);
    expect((await request(app).get(`${api}/config`)).body.priorityRatio).toBeUndefined();
  });
});

describe('closed and full counters', () => {
  test('opening hours, also past midnight', () => {
    const day = { open: '09:00', close: '17:00' };
    const night = { open: '20:00', close: '02:00' };
    expect(['08:59', '09:00', '16:59', '17:00'].map(t => minutesToClose(day, t))).toEqual([0, 480, 1, 0]);
    expect(['19:59', '23:00', '01:30', '02:00'].map(t => minutesToClose(night, t))).toEqual([0, 180, 30, 0]);
    expect(minutesToClose(null)).toBeNull();
  });

  test('tokens stop when the line fills the time left, sooner with fewer desks', () => {
    const base = { queue: { workingHours: { open: '09:00', close: '17:00' } }, waiting: 6, perPerson: 600, lastTokens: true, now: '16:00' };
    expect(unavailable(base)).toBe('closing');
    expect(unavailable({ ...base, desks: 2 })).toBeNull();
    expect(unavailable({ ...base, priority: true })).toBeNull();
    expect(unavailable({ ...base, lastTokens: false })).toBeNull();
    expect(unavailable({ ...base, priority: true, now: '18:00' })).toBe('hours');
  });

  test('a full counter turns new people away, but never a priority customer', async () => {
    await setQueue({ capacity: 2 });
    await take(2);
    const post = (extra) => request(app).post(`${api}/tokens`).send({ service: 'loan', ...extra });
    const res = await post();
    expect(res.status).toBe(423);
    expect(res.body.code).toBe('FULL');
    expect((await post({ priority: 'priority' })).status).toBe(201);
  });

  test('a closed counter refuses walk-ins and keeps confirmed bookings', async () => {
    await setQueue({ workingHours: { open: '00:00', close: '00:01' } });
    jest.useFakeTimers({ now: Date.parse('2026-06-01T07:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout'] });
    try {
      await expect(queue.issueToken({ service: 'loan' })).rejects.toMatchObject({ code: 'HOURS' });
      expect((await queue.issueToken({ service: 'loan', booked: true })).number).toBe(1);
    } finally { jest.useRealTimers(); }
  });
});

test('busy hours are shares, and appear only after enough days and visits', () => {
  const arrivalsPerHour = { 9: 4, 10: 8, 11: 2 };
  expect(analytics.busyHours({ arrivalsPerHour, daysObserved: 2 })).toBeNull();
  expect(analytics.busyHours({ arrivalsPerHour, daysObserved: 5 })).toEqual({ 9: 50, 10: 100, 11: 25 });
  expect(analytics.busyHours({ arrivalsPerHour: { 12: 0.25, 14: 0.25, 15: 0.25, 18: 0.25 }, daysObserved: 4 })).toBeNull();
  expect(analytics.busyHours({})).toBeNull();
});

test('auto mode can be started and stopped with desks in use', async () => {
  await take(2);
  await at('1');
  await autoMode.startAutoMode(['loan']);
  await autoMode.stopAutoMode();
  expect((await refs.queueState().once('value')).val().autoMode.enabled).toBe(false);
});
