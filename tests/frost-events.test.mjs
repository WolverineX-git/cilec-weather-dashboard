import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOUR, aggregate, frostEvents, localMidnight } from '../src/scripts/weather.mjs';
const settings = { day_start: 6, night_start: 18, frost_threshold: 0, cold_threshold: 5 };
function sequence(start, temperatures, interval = 1, kind = 'observation') {
  return temperatures.map((temperature, index) => ({ time: new Date(Date.parse(start) + index * interval * HOUR).toISOString(), temperature, precipitation: 0, interval_hours: interval, kind }));
}
test('frost across midnight is one event bounded by actual samples', () => {
  const records = sequence('2026-12-01T18:00Z', [2, ...Array(10).fill(-3), 1]);
  const [event] = frostEvents(records, 0, 'chmi', Date.parse('2026-12-02T12:00Z'));
  assert.equal(event.duration_hours, 10); assert.equal(event.start, '2026-12-01T19:00:00.000Z');
  assert.equal(event.end, '2026-12-02T05:00:00Z'); assert.equal(event.coverage.complete, true); assert.equal(event.minimum, -3);
});
test('multi-day event is not split by local calendar boundaries', () => {
  const [event] = frostEvents(sequence('2026-12-01T18:00Z', [2, ...Array(53).fill(-4), 2]), 0, 'chmi');
  assert.equal(event.duration_hours, 53); assert.equal(event.status, 'completed');
});
test('missing samples and nulls split continuity and mark both affected runs', () => {
  const records = sequence('2026-12-01T18:00Z', [2, -3, -4, null, -2, -4, 2]);
  const events = frostEvents(records);
  assert.equal(events.length, 2); assert.equal(events[0].coverage.gaps, true); assert.equal(events[1].coverage.gaps, true);
  assert.ok(events.every(e => !e.coverage.complete));
  const absent = frostEvents(sequence('2026-12-01T18:00Z', [2, -3, -4, -5, -2, -4, 2]).filter((_, i) => i !== 3));
  assert.equal(absent.length, 2); assert.ok(absent.every(e => e.coverage.gaps));
});
test('ongoing current measured frost is explicit and has unknown end boundary', () => {
  const records = sequence('2026-12-01T18:00Z', [2, -3, -4]);
  const [event] = frostEvents(records, 0, 'chmi', Date.parse('2026-12-01T20:30Z'));
  assert.equal(event.ongoing, true); assert.equal(event.status, 'ongoing'); assert.equal(event.coverage.boundary_end, 'unknown');
});
test('10-minute dip between hourly samples preserves true minimum and subhour duration', () => {
  const records = sequence('2026-12-01T09:00Z', [2, 1, .2, -2, -.5, 1, 2], 1 / 6);
  const [day] = aggregate(records, settings), [event] = frostEvents(records);
  assert.equal(day.day_min, -2); assert.equal(day.minimum, -2); assert.equal(day.frost_hours, .333333);
  assert.equal(event.duration_hours, .333333); assert.equal(day.coverage.resolution_minutes, 10);
});
test('DST transitions retain actual elapsed event duration', () => {
  for (const [day, expected] of [['2026-03-29', 23], ['2026-10-25', 25]]) {
    const records = sequence(new Date(localMidnight(day) - HOUR).toISOString(), [2, ...Array(expected).fill(-2), 2]);
    const [event] = frostEvents(records);
    assert.equal(event.duration_hours, expected);
  }
});
test('sparse six-hour points do not assert precise frost duration', () => {
  const events = frostEvents(sequence('2026-12-01T00:00Z', [-2, -3], 6, 'forecast'));
  assert.equal(events.length, 2); assert.ok(events.every(e => e.duration_hours === null && !e.coverage.complete));
});
test('visitor frost events match the independently computed Python events on real source data', () => {
  const artifact = JSON.parse(readFileSync(new URL('../public/data/dashboard.json', import.meta.url), 'utf8'));
  for (const source of artifact.sources) {
    const actual = frostEvents(source.detail_records?.length ? source.detail_records : source.records, artifact.settings.frost_threshold, source.id, Date.parse(artifact.generated_at));
    assert.equal(actual.length, source.frost_events.length, source.id);
    for (let index = 0; index < actual.length; index++) {
      const a = actual[index], expected = source.frost_events[index];
      for (const key of ['start', 'end']) assert.equal(Date.parse(a[key]), Date.parse(expected[key]), `${source.id} ${key}`);
      for (const key of ['duration_hours', 'minimum', 'mean', 'resolution_minutes']) assert.ok(a[key] === expected[key] || Math.abs(a[key] - expected[key]) < .011, `${source.id} ${key}`);
      for (const key of ['source_id', 'kind', 'sample_count', 'ongoing', 'status', 'threshold', 'coverage']) assert.deepEqual(a[key], expected[key], `${source.id} ${key}`);
    }
  }
});
