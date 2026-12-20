import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../web/api.js', import.meta.url));
const { coefficient, forecast, satellite, parcels, number, createParcel } = await import(
  'data:text/javascript;base64,' + source.toString('base64')
);
function week() {
  const all = (n) => Array(7).fill(n);
  return {
    dates: Array.from({ length: 7 }, (_, i) => '2026-05-' + (11 + i)),
    temp_max: all(12),
    precip: all(0),
    et0: all(3),
    etc: all(2.1),
    net: all(-2.1),
    total_deficit: -14.7,
    total_precip: 0,
    total_etc: 14.7,
  };
}
test('Pilot coefficients and clipping', () => {
  assert.deepEqual([-1, 0.554, 0.704, 1].map(coefficient), [0.15, 0.7925, 0.98, 1.2]);
});
test('Turkish decimals, missing and empty inputs', () => {
  assert.equal(number('0,554'), 0.554);
  for (const v of [null, '', true, 'x', [], Infinity]) assert.equal(number(v), null);
});
test('SQLite parcel names and coordinate bounds', () => {
  assert.equal(parcels([{ id: 1, ad: 'Doğu', lat: 0, lon: 0 }])[0].name, 'Doğu');
  assert.throws(() => parcels([{ id: 1, ad: 'A', lat: 91, lon: 0 }]));
});
test('FastAPI parcel payload has no invented NDVI values', async (t) => {
  let call;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    call = { url, options };
    return Response.json({ id: 1, status: 'ok' });
  });
  await createParcel({ name: ' Çumra ', lat: 1, lon: 2 });
  assert.equal(call.url, '/api/parcels');
  assert.equal(call.options.method, 'POST');
  assert.deepEqual(JSON.parse(call.options.body), { ad: 'Çumra', lat: 1, lon: 2 });
});
test('Weather preserves dry days, daily maximum and signed balance', () => {
  const result = forecast(week());
  assert.equal(result.days[0].max, 12);
  assert.equal(result.days[0].net, -2.1);
  assert.equal(result.totals.net, -14.7);
});
test('Reject missing days, impossible dates and inconsistent totals', () => {
  for (const patch of [
    (w) => w.dates.pop(),
    (w) => (w.precip[1] = null),
    (w) => (w.dates[1] = w.dates[0]),
    (w) => (w.dates[0] = '2026-02-30'),
    (w) => (w.total_deficit = 14.7),
  ]) {
    const w = week();
    patch(w);
    assert.throws(() => forecast(w));
  }
});
test('Sort, exclude invalid values and restrict observations to the pilot season', () => {
  const result = satellite({
    dates: ['2025-06-02', '2025-04-20', '2025-02-01', '2025-07-20'],
    values: [0.554, 0.704, 0.99, 1.3],
    recommended_kc: 0.79,
  });
  assert.equal(result.series.length, 2);
  assert.equal(result.kc, 0.7925);
  assert.equal(result.peak, 0.704);
  assert.equal(result.recommended, 0.79);
});
test('Empty or mismatched observations do not generate a curve', () => {
  assert.throws(() => satellite({ dates: [], values: [] }));
  assert.throws(() => satellite({ dates: ['2025-04-02'], values: [] }));
});
test('Kc sensitivity before day-level rounding', () => {
  assert.equal((33.5 * (coefficient(0.704) - coefficient(0.554))).toFixed(2), '6.28');
});
test('Archived Cumra_3 sample dates, extrema and coefficient', async () => {
  const archive = JSON.parse(await readFile(new URL('../web/cumra-2025.json', import.meta.url), 'utf8'));
  const data = satellite(archive);
  assert.equal(data.series.length, 41);
  assert.equal(data.peak, 0.704);
  assert.equal(data.series.find((p) => p.ndvi === data.peak).date, '2025-08-03');
  assert.deepEqual(data.series.at(-1), { date: '2025-09-24', ndvi: 0.554 });
  assert.equal(data.kc, 0.7925);
});
