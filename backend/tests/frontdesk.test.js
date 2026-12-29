/** Hours per weekday, holidays, and the questions a counter asks. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());

const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { refs } = require('../src/config/firebase');
const buildApp = require('../src/app');
const queue = require('../src/services/queue.service');
const queueAdmin = require('../src/services/queueAdmin.service');
const authService = require('../src/services/auth.service');
const { mergeTick } = require('../src/services/appointmentMerge.service');
const { minutesToClose, unavailable } = require('../src/services/availability.service');
const { parseQuestions, readAnswers } = require('../src/services/questions.service');

const api = '/api/v1';
let app;
let admin;
const token = async (id) => (await refs.token(id).once('value')).val();

// 2026-06-05 is a Friday, 2026-06-07 a Sunday.
const [THU, FRI, SAT, SUN, MON] = ['2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07', '2026-06-08'];
const WEEK = { open: '09:00', close: '17:00', days: { fri: { open: '14:00', close: '18:00' }, sun: { closed: true } } };
const NIGHT = { open: '20:00', close: '02:00', days: { sat: { closed: true } } };
const at = (iso, fn) => async () => {
  jest.useFakeTimers({ now: Date.parse(iso), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval'] });
  try { await fn(); } finally { jest.useRealTimers(); }
};

beforeAll(async () => {
  await authService.bootstrapAdmin();
  await queue.ensureInitialized();
  app = buildApp();
  const res = await request(app).post(`${api}/auth/login`).send({ username: 'admin', password: 'testpassword123' });
  admin = { Authorization: `Bearer ${res.body.token}` };
});
beforeEach(async () => {
  await queue.resetQueue();
  await refs.queues().remove();
  await refs.appointments().remove();
  await refs.appConfig().set({ industry: 'bank', orgName: 'Test' });
});
afterAll(() => { try { fs.unlinkSync(process.env.ANALYTICS_CSV_PATH); } catch { /* nothing written */ } });

describe('hours per weekday and holidays', () => {
  test('a day can have its own hours or be closed', () => {
    expect(minutesToClose(WEEK, '10:00', THU)).toBe(420);
    expect(minutesToClose(WEEK, '10:00', FRI)).toBe(0);
    expect(minutesToClose(WEEK, '17:30', FRI)).toBe(30);
    expect(minutesToClose(WEEK, '10:00', SUN)).toBe(0);
    expect(minutesToClose({ days: { sun: { closed: true } } }, '10:00', MON)).toBeNull();
  });

  test('a night shift belongs to the day it begins on', () => {
    expect(minutesToClose(NIGHT, '01:00', SAT)).toBe(60); // Friday night
    expect(minutesToClose(NIGHT, '21:00', SAT)).toBe(0);
    expect(minutesToClose(NIGHT, '01:00', SUN)).toBe(0); // Saturday never opened
    expect(minutesToClose(NIGHT, '21:00', FRI, [{ date: SAT }])).toBe(300);
    expect(minutesToClose(NIGHT, '01:00', SAT, [{ date: SAT }])).toBe(60);
  });

  test('a holiday closes every counter, except one that stays open', () => {
    const base = { waiting: 0, perPerson: 60, holidays: [{ date: MON }], now: '10:00', date: MON };
    expect(unavailable({ ...base, queue: null })).toBe('hours');
    expect(unavailable({ ...base, queue: {}, priority: true })).toBe('hours');
    expect(unavailable({ ...base, queue: { openOnHolidays: true } })).toBeNull();
    expect(unavailable({ ...base, queue: null, date: SUN })).toBeNull();
  });

  test('the pages follow the same rules as the server', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../frontend/src/utils/availability.js'), 'utf8').replace(/^export /gm, '');
    // eslint-disable-next-line no-new-func
    const page = new Function(`${src}; return { minutesToClose };`)();
    for (const hours of [null, WEEK, NIGHT, { open: '09:00', close: '17:00' }, { days: { fri: { closed: true } } }]) {
      for (const holidays of [null, [{ date: FRI }]]) {
        for (const date of [THU, FRI, SAT, SUN, MON]) {
          for (let h = 0; h < 24; h++) {
            const time = `${String(h).padStart(2, '0')}:30`;
            expect(page.minutesToClose(hours, time, date, holidays)).toBe(minutesToClose(hours, time, date, holidays));
          }
        }
      }
    }
  });

  test('a built-in emergency counter gives tokens on a holiday, the others do not', at('2026-06-08T07:00:00Z', async () => {
    await refs.appConfig().update({ holidays: [{ date: MON, name: 'Eid' }] });
    await expect(queue.issueToken({ service: 'dental' })).rejects.toMatchObject({ code: 'HOURS' });
    expect((await queue.issueToken({ service: 'emergency' })).number).toBe(1);
  }));

  test('hours are checked when an admin saves them', async () => {
    const make = (workingHours) => request(app).post(`${api}/admin/queues`).set(admin).send({ label: `Loans ${Math.random()}`, workingHours });
    expect((await make(WEEK)).body.queue.workingHours).toEqual(WEEK);
    expect((await make({ days: { fri: { closed: true } } })).body.queue.workingHours).toEqual({ days: { fri: { closed: true } } });
    for (const bad of [{ open: '09:00' }, { days: { friday: { closed: true } } }, { days: { fri: { open: '9', close: '10:00' } } }, 'always']) {
      expect((await make(bad)).status).toBe(400);
    }
  });

  test('holidays are sorted, kept once each, and past ones are dropped', at('2026-06-05T07:00:00Z', async () => {
    const login = await request(app).post(`${api}/auth/login`).send({ username: 'admin', password: 'testpassword123' });
    const save = (holidays) => request(app).put(`${api}/admin/config`).set({ Authorization: `Bearer ${login.body.token}` }).send({ holidays });
    const res = await save([{ date: MON, name: ' Eid ' }, { date: '2026-01-01' }, { date: FRI }, { date: MON, name: 'Eid' }]);
    expect(res.body.holidays).toEqual([{ date: FRI, name: null }, { date: MON, name: 'Eid' }]);
    expect((await request(app).get(`${api}/config`)).body.holidays).toHaveLength(2);
    expect((await save([{ date: '2026-02-31' }])).status).toBe(400);
    expect((await save('Eid')).status).toBe(400);
    expect((await save([])).body.holidays).toBeNull();
  }));

  test('a visit cannot be booked while the counter is closed', at('2026-06-04T07:00:00Z', async () => {
    await queueAdmin.createQueue({ label: 'Loans', workingHours: WEEK });
    await refs.appConfig().update({ holidays: [{ date: MON, name: 'Eid' }] });
    const book = (date, timeSlot) => request(app).post(`${api}/appointments`).send({ name: 'A', service: 'loans', date, timeSlot });
    expect((await book(FRI, '15:00')).status).toBe(201);
    expect((await book(FRI, '10:00')).status).toBe(400);
    expect((await book(SUN, '10:00')).status).toBe(400);
    expect((await book(MON, '10:00')).status).toBe(400);
  }));
});

describe('questions', () => {
  const ASK = [
    { label: 'Which document?', type: 'choice', options: ['CNIC', 'Passport', 'CNIC'], required: true },
    { label: 'First visit?', type: 'yesno' },
    { label: 'Account number', type: 'text' },
  ];
  const post = (body) => request(app).post(`${api}/tokens`).send({ service: 'loans', ...body });

  test('an admin can only save questions that make sense', () => {
    const [q] = parseQuestions(ASK);
    expect(q).toMatchObject({ options: ['CNIC', 'Passport'], required: true });
    expect(parseQuestions([{ ...ASK[0], id: q.id }])[0].id).toBe(q.id);
    expect(parseQuestions([{ ...ASK[1], id: '../x' }])[0].id).toMatch(/^[a-z0-9]{8}$/);
    expect(parseQuestions([])).toBeNull();
    for (const bad of ['x', [{ type: 'text' }], [{ label: 'A', type: 'file' }], [{ label: 'A', type: 'choice', options: ['one'] }], Array(6).fill(ASK[1])]) {
      expect(() => parseQuestions(bad)).toThrow();
    }
  });

  test('answers must fit the question', () => {
    const [doc, first, account] = parseQuestions(ASK);
    expect(readAnswers([doc, first, account], { [doc.id]: 'CNIC', [first.id]: 'Yes', other: 'x' }))
      .toEqual([{ question: 'Which document?', answer: 'CNIC' }, { question: 'First visit?', answer: 'Yes' }]);
    expect(() => readAnswers([doc], {})).toThrow('Please answer');
    expect(() => readAnswers([doc], { [doc.id]: 'Licence' })).toThrow('Please choose');
    expect(readAnswers(null, { a: 'x' })).toBeNull();
  });

  test('staff see the answers, the public never does', async () => {
    const { questions } = await queueAdmin.createQueue({ label: 'Loans', questions: ASK });
    expect((await post({})).body.code).toBe('ANSWERS');
    const res = await post({ answers: { [questions[0].id]: 'Passport' } });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toContain('Passport');
    expect(JSON.stringify((await request(app).get(`${api}/tokens/${res.body.token.id}`)).body)).not.toContain('Passport');
    expect(JSON.stringify((await refs.board().once('value')).val())).not.toContain('Passport');
    const live = await request(app).get(`${api}/admin/queue`).set(admin);
    expect(live.body.waiting[0].answers).toEqual([{ question: 'Which document?', answer: 'Passport' }]);
  });

  test('answers follow someone who rejoins, and nobody is asked twice', async () => {
    const { questions } = await queueAdmin.createQueue({ label: 'Loans', questions: ASK });
    const first = (await post({ answers: { [questions[0].id]: 'CNIC' } })).body.token;
    await refs.token(first.id).update({ status: 'expired', expiredAt: Date.now() });
    const again = await queue.requeueToken(first.id);
    expect((await token(again.id)).answers).toEqual([{ question: 'Which document?', answer: 'CNIC' }]);
  });

  test('a booking carries its answers into the line', at('2026-06-04T05:00:00Z', async () => {
    const { questions } = await queueAdmin.createQueue({ label: 'Loans', questions: ASK });
    const book = (answers) => request(app).post(`${api}/appointments`).send({ name: 'A', service: 'loans', date: THU, timeSlot: '10:30', answers });
    expect((await book()).status).toBe(400);
    const { body } = await book({ [questions[0].id]: 'CNIC' });
    await refs.appointment(body.id).update({ status: 'confirmed' });
    jest.setSystemTime(Date.parse('2026-06-04T05:31:00Z'));
    await mergeTick();
    expect((await queue.getActiveQueue()).waiting[0]).toMatchObject({ patientName: 'A', answers: [{ question: 'Which document?', answer: 'CNIC' }] });
  }));
});
