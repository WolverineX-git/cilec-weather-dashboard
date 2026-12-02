import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyTemperatureBounds } from '../src/scripts/chart-bounds.mjs';

test('daily axis leaves room around both model range endpoints beyond bar values', () => {
  const bounds = dailyTemperatureBounds([{ night_min: -2, day_max: 7, metric_ranges: {
    night_min: { minimum: -8.4, maximum: -1, count: 3 },
    day_max: { minimum: 4, maximum: 14.2, count: 3 },
  } }], true);
  assert.ok(bounds.suggestedMin < -8.4);
  assert.ok(bounds.suggestedMax > 14.2);
});

test('hidden and single-model ranges do not expand the daily axis', () => {
  const days = [{ night_min: -2, metric_ranges: { night_min: { minimum: -40, maximum: 40, count: 2 } } }];
  assert.ok(dailyTemperatureBounds(days, false).suggestedMin > -40);
  days[0].metric_ranges.night_min.count = 1;
  assert.ok(dailyTemperatureBounds(days, true).suggestedMax < 40);
});

test('missing days and non-finite endpoints retain finite bounds', () => {
  const bounds = dailyTemperatureBounds([undefined, { night_min: null, metric_ranges: {
    night_min: { minimum: null, maximum: NaN, count: 2 },
  } }], true);
  assert.ok(Number.isFinite(bounds.suggestedMin));
  assert.ok(Number.isFinite(bounds.suggestedMax));
  assert.ok(bounds.suggestedMin < 0 && bounds.suggestedMax > 0);
});
