/** What strangers, former staff and other counters must not be able to see or do. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { refs } = require('../src/config/firebase');
const buildApp = require('../src/app');
const queueService = require('../src/services/queue.service');
const authService = require('../src/services/auth.service');
const { sweepExpiredTokens } = require('../src/services/expiry.service');
const { rebuildBoard } = require('../src/services/board.service');
const { redactUrl } = require('../src/utils/redact');

let app;
let admin;
const as = (token) => ({ Authorization: `Bearer ${token}` });
const board = async () => (await refs.board().once('value')).val() || {};
const signIn = async (username, password) =>
  (await request(app).post('/api/v1/staff/login').send({ username, password })).body.token;
const addStaff = (username, service = 'loan') => request(app).post('/api/v1/admin/staff').set(as(admin))
  .send({ username, password: 'counterpass1', service }).expect(201);

beforeAll(async () => {
  await authService.bootstrapAdmin();
  await queueService.ensureInitialized();
  app = buildApp();
  admin = (await request(app).post('/api/v1/auth/login').send({ username: 'admin', password: 'testpassword123' })).body.token;
});
beforeEach(() => queueService.resetQueue());
afterAll(() => { try { fs.unlinkSync(process.env.ANALYTICS_CSV_PATH); } catch { /* nothing written */ } });

describe('the public board', () => {
  test('never carries a name, a note or the id that opens the ticket', async () => {
    const t = await queueService.issueToken({ service: 'loan', patientName: 'Sana Malik', note: 'Wheelchair' });
    await queueService.referToken(t.id, { toService: 'forex', reason: 'Wrong desk', byStaff: 'teller' });
    const text = JSON.stringify(await board());
    expect(text).toContain('"forex"');
    for (const secret of [t.id, 'Sana', 'Wheelchair', 'Wrong desk', 'teller']) expect(text).not.toContain(secret);
  });

  test('follows a token through its whole life', async () => {
    const t = await queueService.issueToken({ service: 'loan' });
    expect((await board()).n1.status).toBe('waiting');
    await queueService.callNextToken('loan');
    expect((await board()).n1.status).toBe('called');
    await queueService.callNextToken('loan');
    expect((await board()).n1).toBeUndefined();

    const u = await queueService.issueToken({ service: 'loan' });
    await queueService.skipToken(u.id);
    const v = await queueService.issueToken({ service: 'loan' });
    await refs.token(v.id).update({ expiresAt: Date.now() - 1 });
    await sweepExpiredTokens();
    expect(await board()).toEqual({});
    expect(t.number).toBe(1);
  });

  test('is repaired when it drifts from the tokens', async () => {
    await queueService.issueToken({ service: 'loan' });
    const before = await board();
    await refs.board().set({ n99: { number: 99, status: 'waiting' } });
    await rebuildBoard();
    expect(await board()).toEqual(before);
  });

  test('is the only customer data the database rules let a browser read', () => {
    const raw = fs.readFileSync(path.join(__dirname, '../../firebase/database.rules.json'), 'utf8');
    const { rules } = JSON.parse(raw.replace(/\/\*[\s\S]*?\*\//g, ''));
    const open = [];
    const walk = (node, at) => Object.entries(node).forEach(([k, v]) => {
      if (k === '.read' && v !== false) open.push(`read ${at}`);
      if (k === '.write' && v !== false) open.push(`write ${at}`);
      if (v && typeof v === 'object') walk(v, `${at}/${k}`);
    });
    walk(rules, '');
    expect(open.sort()).toEqual([
      ...['/branches/$branch/queue', '/queue'].flatMap(q => ['announcement', 'board', 'state'].map(part => `read ${q}/${part}`)),
      'read /signals',
    ]);
  });
});

describe('ticket links', () => {
  test('the holder does not see staff notes, reasons or staff names', async () => {
    const t = await queueService.issueToken({ service: 'loan', patientName: 'Sana Malik' });
    await refs.token(t.id).update({ note: 'Called twice, rude' });
    await queueService.referToken(t.id, { toService: 'forex', reason: 'Wrong desk', byStaff: 'teller' });
    const res = await request(app).get(`/api/v1/tokens/${t.id}`).expect(200);
    expect(res.body).toMatchObject({ number: 1, service: 'forex', issuedService: 'loan', peopleAhead: 0 });
    expect(JSON.stringify(res.body)).not.toMatch(/rude|Wrong desk|teller|Sana/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  test('ids and typed values are kept out of the request log', () => {
    expect(redactUrl('/api/v1/tokens/3f2a7c1e-9b1d-4c55-8a55-0c9d3e1f2a7b/requeue?email=a@b.c')).toBe('/api/v1/tokens/:id/requeue');
    expect(redactUrl('/api/v1/tokens/3f2a7c1e-9b1d-4c55-8a55-0c9d3e1f2a7b_karachi-clifton/late')).toBe('/api/v1/tokens/:id/late');
    expect(redactUrl(`/api/v1/share/${'ab'.repeat(16)}`)).toBe('/api/v1/share/:id');
  });

  test('one expired ticket gives one new place, even when tapped twice', async () => {
    const t = await queueService.issueToken({ service: 'loan' });
    await queueService.skipToken(t.id);
    const results = await Promise.all([1, 2].map(() => request(app).post(`/api/v1/tokens/${t.id}/requeue`)));
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(Object.keys(await board())).toHaveLength(1);
  });

  test('a made-up counter cannot be used to start a queue', async () => {
    await request(app).post('/api/v1/tokens').send({ service: '<b>free money</b>' }).expect(400);
  });

  test('an encoded slash in an id does not reach other data', async () => {
    await refs.share('abc').set({ id: 'abc', data: { x: { expiresAt: null, secret: 'inner' } } });
    await request(app).get('/api/v1/share/abc%2Fdata%2Fx').expect(400);
  });
});

describe('sessions end when they should', () => {
  test('removing someone signs them out at once', async () => {
    await addStaff('leaver');
    const token = await signIn('leaver', 'counterpass1');
    await request(app).get('/api/v1/staff/queue').set(as(token)).expect(200);
    await request(app).delete('/api/v1/admin/staff/leaver').set(as(admin)).expect(200);
    await request(app).get('/api/v1/staff/queue').set(as(token)).expect(401);
  });

  test('a new password ends other sessions and keeps this one', async () => {
    await addStaff('changer');
    const old = await signIn('changer', 'counterpass1');
    await new Promise(r => setTimeout(r, 1100)); // sign-in times are whole seconds
    const res = await request(app).post('/api/v1/staff/change-password').set(as(old))
      .send({ currentPassword: 'counterpass1', newPassword: 'counterpass2' }).expect(200);
    await request(app).get('/api/v1/staff/queue').set(as(old)).expect(401);
    await request(app).get('/api/v1/staff/queue').set(as(res.body.token)).expect(200);
  });

  test('a changed role applies to people already signed in', async () => {
    await request(app).post('/api/v1/admin/admins').set(as(admin)).send({ username: 'deputy', password: 'deputypass1' }).expect(201);
    const deputy = (await request(app).post('/api/v1/auth/login').send({ username: 'deputy', password: 'deputypass1' })).body.token;
    await request(app).put('/api/v1/admin/admins/deputy/role').set(as(admin)).send({ role: 'manager' }).expect(200);
    await request(app).post('/api/v1/admin/admins').set(as(deputy)).send({ username: 'sneaky', password: 'sneakypass1' }).expect(403);
  });
});

describe('staff', () => {
  test('can only change tokens at their own counter', async () => {
    await addStaff('onlyloans');
    const token = await signIn('onlyloans', 'counterpass1');
    const other = await queueService.issueToken({ service: 'forex' });
    await request(app).put(`/api/v1/staff/queue/tokens/${other.id}/note`).set(as(token)).send({ note: 'x' }).expect(403);
    await request(app).post(`/api/v1/staff/queue/refer/${other.id}`).set(as(token)).send({ toService: 'loan' }).expect(403);
  });

  test('are shown online only while they report in', async () => {
    await addStaff('present');
    const token = await signIn('present', 'counterpass1');
    const status = async () => (await request(app).get('/api/v1/admin/staff').set(as(admin))).body.find(m => m.username === 'present').online;
    expect(await status()).toBe(false);
    await request(app).post('/api/v1/staff/presence').set(as(token)).send({ online: true }).expect(204);
    expect(await status()).toBe(true);
    await refs.presenceMember('present').update({ lastSeen: Date.now() - 5 * 60_000 });
    expect(await status()).toBe(false);
    await request(app).post('/api/v1/staff/presence').send({ online: true }).expect(401);
  });
});
