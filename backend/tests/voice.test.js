/** Running late, and the daily summary. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());
const mockSend = jest.fn(async () => ({}));
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: (...args) => mockSend(...args) }) }));

const fs = require('fs');
const request = require('supertest');
const { refs } = require('../src/config/firebase');
const config = require('../src/config/env');
const buildApp = require('../src/app');
const queue = require('../src/services/queue.service');
const summary = require('../src/services/summary.service');
const scheduler = require('../src/services/scheduler.service');
const authService = require('../src/services/auth.service');
const { localDate, localTime } = require('../src/utils/localTime');

let app;
let auth;
const take = async (n, extra = {}) => { const out = []; for (let i = 0; i < n; i++) out.push(await queue.issueToken({ service: 'loan', ...extra })); return out; };
const late = (id) => request(app).post(`/api/v1/tokens/${id}/late`);
const line = async () => (await queue.getActiveQueue()).waiting.map(t => t.number);

beforeAll(async () => {
  await authService.bootstrapAdmin();
  await queue.ensureInitialized();
  app = buildApp();
  const { body } = await request(app).post('/api/v1/auth/login').send({ username: 'admin', password: 'testpassword123' });
  auth = { Authorization: `Bearer ${body.token}` };
});
beforeEach(async () => {
  await queue.resetQueue();
  await refs.dayCount().remove();
  await refs.appConfig().set({ industry: 'bank', orgName: 'Test Branch' });
  mockSend.mockClear();
  config.email.host = 'smtp.test';
});
afterAll(() => { config.email.host = null; try { fs.unlinkSync(process.env.ANALYTICS_CSV_PATH); } catch { /* nothing written */ } });

describe('running late', () => {
  test('lets three people go first and keeps the number', async () => {
    const [a] = await take(5);
    const res = await late(a.id);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ passed: 3, token: { number: 1, peopleAhead: 3, delaysLeft: 1 } });
    expect(await line()).toEqual([2, 3, 4, 1, 5]);
  });

  test('the public board carries the new place, so every screen shows the same order', async () => {
    const [a] = await take(3);
    await late(a.id);
    const board = (await refs.board().once('value')).val();
    expect(board.n1.place).toBeGreaterThan(3);
    expect(board.n1.place).toBeLessThan(4);
    expect(board.n2.place).toBeUndefined();
  });

  test('the counter calls people in the new order', async () => {
    const [a] = await take(3);
    await late(a.id);
    const called = [];
    for (let i = 0; i < 3; i++) called.push((await queue.callNextToken('loan')).called.number);
    expect(called).toEqual([2, 3, 1]);
  });

  test('two late people keep their order, and newcomers stay behind them', async () => {
    const [a, b] = await take(4);
    await late(a.id);
    await late(b.id);
    await take(1);
    expect(await line()).toEqual([3, 4, 1, 2, 5]);
  });

  test('works twice, then asks the customer to speak to staff', async () => {
    const [a] = await take(9);
    await late(a.id);
    expect((await late(a.id)).body.token.delaysLeft).toBe(0);
    const third = await late(a.id);
    expect(third.status).toBe(409);
    expect(await line()).toEqual([2, 3, 4, 5, 6, 7, 1, 8, 9]);
  });

  test('is refused for the last in line, a called token and an unknown one, and uses up nothing', async () => {
    const [a, b] = await take(2);
    expect((await late(b.id)).status).toBe(409);
    expect((await refs.token(b.id).once('value')).val().delays).toBeUndefined();
    await queue.callNextToken('loan');
    expect((await late(a.id)).status).toBe(400);
    expect((await late('00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  test('a priority token only passes other priority tokens', async () => {
    const [p] = await take(2, { priority: 'priority' });
    await take(3);
    await late(p.id);
    expect(await line()).toEqual([2, 1, 3, 4, 5]);
  });

  test('the next counter starts fresh after a referral', async () => {
    const [a] = await take(4);
    await late(a.id);
    await queue.referToken(a.id, { toService: 'forex' });
    expect((await refs.token(a.id).once('value')).val().place).toBeUndefined();
  });
});

describe('the daily summary', () => {
  const settings = (body) => request(app).put('/api/v1/admin/config').set(auth).send(body);

  test('counts the day, also across a reset in the middle of it', async () => {
    await take(3, { patientName: 'Sana Malik' });
    await queue.callNextToken('loan');
    await queue.callNextToken('loan');
    await queue.resetQueue();
    await take(2);
    await queue.resetQueue();
    const [last] = await take(1);
    await queue.skipToken(last.id);
    const s = await summary.buildSummary();
    expect(s).toMatchObject({ issued: 6, served: 1, missed: 1, waiting: 0, busiestCounter: { name: 'Loan', tokens: 6 } });
    expect(s.busiestHour.tokens).toBe(6);
    expect(s.averageWaitSeconds).toBeGreaterThanOrEqual(0);
  });

  test('leaves out other days', async () => {
    const [a] = await take(2);
    await refs.token(a.id).update({ issuedAt: Date.now() - 3 * 86400000 });
    expect((await summary.buildSummary()).issued).toBe(1);
  });

  test('its addresses never reach the public settings', async () => {
    await settings({ summaryEmails: ['Boss@example.com', 'boss@example.com'], summaryTime: '18:00' }).expect(200);
    const open = await request(app).get('/api/v1/config');
    expect(JSON.stringify(open.body)).not.toMatch(/boss|summary/i);
    const own = await request(app).get('/api/v1/admin/config').set(auth);
    expect(own.body).toMatchObject({ summaryEmails: ['boss@example.com'], summaryTime: '18:00', emailReady: true });
    expect(own.body.summarySentOn).toBeUndefined();
  });

  test('refuses bad addresses, too many of them and bad times', async () => {
    await settings({ summaryEmails: ['nope'] }).expect(400);
    await settings({ summaryEmails: ['a@b.co\r\nBcc: x@y.co'] }).expect(400);
    await settings({ summaryEmails: [1, 2, 3, 4, 5, 6].map(n => `p${n}@example.com`) }).expect(400);
    await settings({ summaryTime: '25:00' }).expect(400);
  });

  test('goes out once, with totals and no customer names', async () => {
    await take(2, { patientName: 'Sana Malik' });
    await refs.appConfig().update({ summaryEmails: ['boss@example.com'], summaryTime: '00:00' });
    await scheduler.tick();
    await scheduler.tick();
    expect(mockSend).toHaveBeenCalledTimes(1);
    const mail = mockSend.mock.calls[0][0];
    expect(mail.bcc).toEqual(['boss@example.com']);
    expect(mail.text).toContain('Tokens issued: 2');
    expect(JSON.stringify(mail)).not.toContain('Sana');
  });

  test('does not go out the minute a time already past is saved', async () => {
    await settings({ summaryEmails: ['boss@example.com'], summaryTime: '00:00' }).expect(200);
    await scheduler.tick();
    expect(mockSend).not.toHaveBeenCalled();
  });

  test('goes out before the daily reset clears the figures', async () => {
    await take(4);
    await refs.appConfig().update({ summaryEmails: ['boss@example.com'], summaryTime: '23:59', autoResetTime: localTime() });
    await scheduler.tick();
    expect(mockSend.mock.calls[0][0].text).toContain('Tokens issued: 4');
    expect((await queue.getActiveQueue()).metrics.totalIssued).toBe(0);
  });

  test('a failed send is tried again and does not stop the server', async () => {
    await refs.appConfig().update({ summaryEmails: ['boss@example.com'], summaryTime: '00:00' });
    mockSend.mockRejectedValueOnce(new Error('smtp down'));
    await expect(summary.sendIfDue({ beforeReset: true })).rejects.toThrow('smtp down');
    expect((await refs.appConfig().once('value')).val().summarySentOn).not.toBe(localDate());
    expect(await summary.sendIfDue({ beforeReset: true })).toBe(true);
  });

  test('"send now" explains what is missing', async () => {
    const send = () => request(app).post('/api/v1/admin/summary/send').set(auth);
    expect((await send()).status).toBe(400);
    await refs.appConfig().update({ summaryEmails: ['boss@example.com'] });
    expect((await send()).body.message).toBe('Summary sent to 1 address.');
    config.email.host = null;
    expect((await send()).status).toBe(409);
    expect((await request(app).post('/api/v1/admin/summary/send')).status).toBe(401);
  });
});
