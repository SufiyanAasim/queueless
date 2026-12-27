/** Estimates must stay steady as history piles up. */
jest.mock('../src/config/firebase', () => require('./helpers/memoryFirebase').createMemoryFirebase());

const { refs } = require('../src/config/firebase');
const shipped = require('../models/predictions.json');
const queueService = require('../src/services/queue.service');
const { blendServiceSeconds } = require('../src/services/prediction.service');

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** Statistics are cached for 30 seconds, so every test loads a fresh copy. */
async function statsFor(tokens) {
  await refs.tokens().set(Object.fromEntries(tokens.map((t, i) => [`t${i}`, { id: `t${i}`, number: i + 1, service: 'loan', ...t }])));
  let stats;
  await jest.isolateModulesAsync(async () => {
    jest.doMock('../src/config/firebase', () => ({ refs }));
    stats = await require('../src/services/analytics.service').getTrafficStats();
  });
  return stats;
}
const visit = (daysAgo, seconds, over = {}) => {
  const issuedAt = Date.now() - daysAgo * DAY - HOUR;
  return { status: 'served', issuedAt, calledAt: issuedAt + 60_000, servedAt: issuedAt + 60_000 + seconds * 1000, ...over };
};

beforeAll(() => queueService.ensureInitialized());

test('a month of the same traffic does not make an hour look busier than one day of it', async () => {
  const day = (d) => Array.from({ length: 6 }, () => visit(d, 200));
  const oneDay = await statsFor(day(1));
  const month = await statsFor(Array.from({ length: 25 }, (_, d) => day(d + 1)).flat());
  const peak = (s) => Math.max(...Object.values(s.arrivalsPerHour));
  expect(peak(oneDay)).toBe(6);
  expect(peak(month)).toBe(6);
  expect(month.staffingRecommendation).toEqual([]);
});

test('visits closed by auto mode do not feed back into its own timing', async () => {
  const real = Array.from({ length: 6 }, () => visit(1, 300));
  const auto = Array.from({ length: 50 }, () => visit(0, 20, { autoCalled: true }));
  expect((await statsFor([...real, ...auto])).avgServiceSeconds).toBe(300);
});

test('a token left open overnight is ignored', async () => {
  const stats = await statsFor([...Array.from({ length: 5 }, () => visit(1, 240)), ...Array.from({ length: 6 }, () => visit(2, 14 * 3600))]);
  expect(stats.avgServiceSeconds).toBe(240);
});

test('each counter gets its own visit length once it has enough visits', async () => {
  const stats = await statsFor([
    ...Array.from({ length: 5 }, () => visit(1, 600)),
    ...Array.from({ length: 5 }, () => visit(1, 90, { service: 'forex' })),
    visit(1, 400, { service: 'locker' }),
  ]);
  expect(stats.serviceTimes.loan.seconds).toBe(600);
  expect(stats.serviceTimes.forex.seconds).toBe(90);
  expect(stats.serviceTimes.locker).toBeUndefined();
});

describe('blending the model with real visits', () => {
  test('a wild model figure cannot more than double the estimate', () => {
    expect(blendServiceSeconds({ overall: 180, trained: 5000 }).seconds).toBe(360);
    expect(blendServiceSeconds({ overall: 180, trained: 1 }).seconds).toBe(90);
  });
  test('real visits take over as they build up', () => {
    const at = (samples) => blendServiceSeconds({ observed: { seconds: 200, samples }, overall: 180, trained: 300 }).seconds;
    expect(at(5)).toBe(280);
    expect(at(200)).toBeLessThan(212);
    expect(at(5)).toBeGreaterThan(at(50));
  });
  test('a visit length set by the admin always wins', () => {
    expect(blendServiceSeconds({ configured: 420, observed: { seconds: 60, samples: 99 }, overall: 60, trained: 60 }).seconds).toBe(420);
  });
});

test('the shipped model is flat enough to trust', () => {
  expect(shipped.schemaVersion).toBe(2);
  for (const [service, hours] of Object.entries(shipped.serviceTime.byServiceHour)) {
    const typical = shipped.serviceTime.byService[service].typicalSeconds;
    for (const seconds of Object.values(hours)) {
      expect(seconds).toBeGreaterThan(typical * 0.6);
      expect(seconds).toBeLessThan(typical * 1.7);
    }
  }
});
