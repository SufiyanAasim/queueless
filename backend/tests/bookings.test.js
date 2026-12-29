/** A confirmed booking joins the line once, also when the server was asleep at its time. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());

const fs = require('fs');
const request = require('supertest');
const { refs } = require('../src/config/firebase');
const buildApp = require('../src/app');
const queue = require('../src/services/queue.service');
const authService = require('../src/services/auth.service');
const branches = require('../src/services/branch.service');
const merge = require('../src/services/appointmentMerge.service');
const { runInBranch } = require('../src/config/branch');

const api = '/api/v1';
const DAY = '2026-06-04';
const BRANCH = 'karachi-clifton';
let app;
let admin;

/** Sets the clock to a time in Pakistan, where the slots are. */
const setClock = (time, day = DAY) => jest.setSystemTime(Date.parse(`${day}T${time}:00+05:00`));
const add = (id, over = {}) => refs.appointment(id).set({
  id, name: `Customer ${id}`, service: 'loan', date: DAY, timeSlot: '10:00', status: 'confirmed', bookedAt: 1, ...over,
});
const booking = async (id) => (await refs.appointment(id).once('value')).val();
const tokens = async () => Object.values((await refs.tokens().once('value')).val() || {});
const listed = async (branch = 'main') => {
  const { body } = await request(app).get(`${api}/admin/appointments`).set(admin).set('X-Branch', branch).expect(200);
  return Object.fromEntries(body.map(a => [a.id, a.status]));
};

beforeAll(async () => {
  jest.useFakeTimers({ now: Date.parse(`${DAY}T10:00:00+05:00`), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval'] });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await authService.bootstrapAdmin();
  await queue.ensureInitialized();
  await branches.createBranch({ name: 'Karachi Clifton' });
  app = buildApp();
  const { body } = await request(app).post(`${api}/auth/login`).send({ username: 'admin', password: 'testpassword123' });
  admin = { Authorization: `Bearer ${body.token}` };
});
beforeEach(async () => {
  setClock('09:00');
  for (const id of ['main', BRANCH]) {
    await runInBranch(id, async () => { await queue.resetQueue(); await refs.appointments().remove(); });
  }
});
afterEach(() => merge.stopAppointmentMerge());
afterAll(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  try { fs.unlinkSync(process.env.ANALYTICS_CSV_PATH); } catch { /* nothing written */ }
});

describe('a slot the server slept through', () => {
  test.each(['10:00', '10:04', '10:05', '10:29'])('still joins the priority line at %s', async (now) => {
    await add('a');
    setClock(now);
    await merge.mergeTick();
    const [token, ...others] = await tokens();
    expect(others).toEqual([]);
    expect(token).toMatchObject({ patientName: 'Customer a', priority: 'priority', status: 'waiting' });
    expect(await booking('a')).toMatchObject({ status: 'confirmed', tokenId: token.id, mergedAt: Date.now() });
    expect(await listed()).toEqual({ a: 'confirmed' });
  });

  test('does not join before its time, after the limit, or on another day', async () => {
    await add('early', { timeSlot: '10:31' });
    await add('late', { timeSlot: '10:00' });
    await add('yesterday', { date: '2026-06-03', timeSlot: '10:20' });
    await add('tomorrow', { date: '2026-06-05', timeSlot: '10:20' });
    setClock('10:30');
    await merge.mergeTick();
    expect(await tokens()).toEqual([]);
  });

  test('only confirmed bookings join', async () => {
    await add('asked', { status: 'pending' });
    await add('gone', { status: 'cancelled' });
    setClock('10:10');
    await merge.mergeTick();
    expect(await tokens()).toEqual([]);
  });
});

describe('the list of bookings', () => {
  test('shows a confirmed booking as missed once the limit has passed', async () => {
    await add('a');
    setClock('10:29');
    expect(await listed()).toEqual({ a: 'confirmed' });
    setClock('10:30');
    expect(await listed()).toEqual({ a: 'missed' });
    await merge.mergeTick();
    expect(await listed()).toEqual({ a: 'missed' });
  });

  test('shows one from an earlier day as missed, and leaves the others as they are', async () => {
    await add('old', { date: '2026-06-03', timeSlot: '23:50' });
    await add('joined', { date: '2026-06-03', tokenId: 't1', mergedAt: 1 });
    await add('asked', { date: '2026-06-03', status: 'pending' });
    await add('gone', { date: '2026-06-03', status: 'cancelled' });
    await add('next', { date: '2026-06-05', timeSlot: '08:00' });
    setClock('00:01');
    expect(await listed()).toEqual({ old: 'missed', joined: 'confirmed', asked: 'pending', gone: 'cancelled', next: 'confirmed' });
  });
});

describe('one booking never gets two tokens', () => {
  test('when the job runs again and again', async () => {
    await add('a');
    for (const now of ['10:00', '10:01', '10:06', '10:29', '10:40']) { setClock(now); await merge.mergeTick(); }
    expect(await tokens()).toHaveLength(1);
  });

  test('when two runs overlap', async () => {
    await add('a');
    setClock('10:02');
    await Promise.all([merge.mergeTick(), merge.mergeTick(), merge.mergeTick()]);
    expect(await tokens()).toHaveLength(1);
    expect((await refs.counter().once('value')).val().value).toBe(1);
  });

  test('when the server stopped after giving the token but before noting it', async () => {
    await add('a');
    setClock('10:01');
    await merge.mergeTick();
    const [token] = await tokens();
    await refs.appointment('a').update({ mergedAt: null });
    setClock('10:20');
    await merge.mergeTick();
    expect((await tokens()).map(t => t.id)).toEqual([token.id]);
    expect(await booking('a')).toMatchObject({ tokenId: token.id, mergedAt: Date.now() });
  });

  test('when the server stopped just before giving the token, it is given later', async () => {
    const id = '3f0f7f0e-1f5a-4c39-9d55-0d2f3c1f6a10';
    await add('a', { tokenId: id, claimedAt: Date.parse(`${DAY}T10:01:00+05:00`) });
    setClock('10:02');
    await merge.mergeTick();
    expect(await tokens()).toEqual([]); // another run may still be busy with it
    setClock('10:05');
    await merge.mergeTick();
    expect((await tokens()).map(t => t.id)).toEqual([id]);
  });
});

test('a booking cancelled at the last moment does not join', async () => {
  await add('a');
  setClock('10:10');
  const run = merge.mergeTick();
  await refs.appointment('a').update({ status: 'cancelled' });
  await run;
  expect(await tokens()).toEqual([]);
});

test('a booking that could not join is tried again', async () => {
  await refs.queues().set({ q1: { id: 'q1', key: 'loan', label: 'Loan', enabled: false } });
  await add('a');
  setClock('10:00');
  await merge.mergeTick();
  expect(await tokens()).toEqual([]);
  await refs.queueDef('q1').update({ enabled: true });
  setClock('10:01');
  await merge.mergeTick();
  await refs.queues().remove();
  expect(await tokens()).toHaveLength(1);
});

test('every branch catches up on its own bookings when the server wakes', async () => {
  await add('a');
  await runInBranch(BRANCH, async () => {
    await add('b', { timeSlot: '10:05' });
    await add('c', { timeSlot: '09:30' });
  });
  setClock('10:20');
  merge.startAppointmentMerge();
  await new Promise(resolve => { setTimeout(resolve, 50); });

  expect((await tokens()).map(t => t.patientName)).toEqual(['Customer a']);
  const there = await runInBranch(BRANCH, tokens);
  expect(there.map(t => t.patientName)).toEqual(['Customer b']);
  expect(there[0].id).toMatch(/_karachi-clifton$/);
  expect(await listed()).toEqual({ a: 'confirmed' });
  expect(await listed(BRANCH)).toEqual({ b: 'confirmed', c: 'missed' });
});
