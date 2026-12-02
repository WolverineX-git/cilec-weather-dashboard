import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, localMidnight, addDays, localParts, aggregate, csv } from '../src/scripts/weather.mjs';
import { median, modelRange, datasetMode, sourceHealth, buildConsensus, sevenDayOverview } from '../src/scripts/consensus.mjs';
import { generateDemo } from '../scripts/generate-demo.mjs';

const settings = { day_start: 6, night_start: 18, frost_threshold: 0, cold_threshold: 5 };
const date = '2026-12-03', now = localMidnight(date);
function model(id, value, options = {}) {
  const records = [];
  for (let time = now; time < localMidnight(addDays(date, options.days || 3)); time += HOUR) records.push({ time: new Date(time).toISOString(), temperature: typeof value === 'function' ? value(time) : value, precipitation: 0, soil_temperature: null, soil_depth: null, kind: 'forecast', acquired_at: new Date(now).toISOString(), issued_at: null, interval_hours: 1 });
  return { id, name: id, model: id, model_family: options.family || id, last_success: new Date(options.acquired ?? now).toISOString(), status: 'ok', mode: 'production', records, daily: aggregate(records, settings), ...options };
}
test('model median ignores absent values and range needs two contributors', () => {
  assert.equal(median([null, 8, 2, NaN, 4]), 4); assert.equal(median([8, 2]), 5); assert.equal(median([]), null);
  assert.deepEqual(modelRange([3]), { minimum: 3, maximum: 3, median: 3, spread: null, count: 1 });
  assert.equal(modelRange([-4, 2, 8]).spread, 12);
});
test('consensus counts one meteorological family across different providers', () => {
  const source = buildConsensus([model('openmeteo', 0, { family: 'ecmwf_ifs' }), model('met', 100, { family: 'ecmwf_ifs' }), model('gfs', 2)], settings, now);
  assert.equal(source.records[0].model_count, 2); assert.equal(source.records[0].median, 1);
  assert.deepEqual(source.records[0].members.map(m => m.source_id), ['openmeteo', 'gfs']);
  assert.equal(source.daily[0].day_max, 1); assert.equal(source.daily[0].metric_ranges.day_max.count, 2);
});
test('source freshness excludes old acquisitions and does not use processing time', () => {
  const stale = model('gfs', -20, { acquired: now - 20 * HOUR });
  const source = buildConsensus([stale, model('icon', 3)], settings, now);
  assert.equal(sourceHealth(stale, now).state, 'stale'); assert.equal(source.records[0].median, 3);
  assert.equal(source.records[0].spread, null); assert.equal(source.records[0].consensus_confirmed, false);
  assert.equal(source.excluded_sources[0].id, 'gfs');
  assert.equal(sourceHealth(model('aladin', 1, { health: { state: 'stale' } }), now).state, 'stale');
  assert.equal(sourceHealth(model('missing', 1, { status: 'unavailable' }), now).state, 'unavailable');
});
test('fresh download cannot hide an old forecast issue or old fine measurement, and expired horizons are unavailable',()=>{
  const oldRun=model('gfs',-3);
  oldRun.records=oldRun.records.map(r=>({...r,issued_at:new Date(now-18*HOUR).toISOString()}));
  assert.equal(sourceHealth(oldRun,now).state,'stale');
  assert.equal(sourceHealth(oldRun,now).age_hours,18);
  const measured={...model('chmi',-1),kind:'observation',records:[{time:new Date(now-5*HOUR).toISOString(),temperature:-1,kind:'observation'}]};
  assert.equal(sourceHealth(measured,now).state,'stale');
  assert.equal(sourceHealth(oldRun,now+4*24*HOUR).state,'unavailable');
});
test('no eligible forecasts produce unavailable consensus rather than zero frost', () => {
  const source = buildConsensus([model('old', -5, { acquired: now - 36 * HOUR })], settings, now);
  assert.equal(source.status, 'unavailable'); assert.deepEqual(source.records, []); assert.deepEqual(source.daily, []);
  assert.equal(sevenDayOverview(source, date, settings)[0].day, null);
});
test('daily extrema use the median of complete model extrema, not extrema of hourly medians', () => {
  const a = model('a', time => localParts(time).hour === 6 ? 10 : 0);
  const b = model('b', time => localParts(time).hour === 7 ? 8 : 0);
  const source = buildConsensus([a, b], settings, now);
  assert.equal(source.daily[0].day_max, 9);
  const points = source.records.filter(r => localParts(r.time).date === date);
  assert.equal(Math.max(...points.map(r => r.temperature)), 5);
});
test('incomplete night is excluded only from matching nighttime statistic', () => {
  const a = model('a', -2), b = model('b', -8);
  b.records = b.records.filter(r => r.time !== new Date(localMidnight(addDays(date, 1)) + HOUR).toISOString());
  b.daily = aggregate(b.records, settings);
  const source = buildConsensus([a, b], settings, now);
  assert.equal(source.daily[0].metric_ranges.day_max.count, 2);
  assert.equal(source.daily[0].metric_ranges.night_min.count, 1);
  assert.equal(source.daily[0].night_min, -2);
  assert.equal(source.daily[0].metric_ranges.night_min.spread, null);
});
test('different model horizons remain missing, never extrapolated', () => {
  const source = buildConsensus([model('a', -2, { days: 3 }), model('b', 4, { days: 1 })], settings, now);
  const second = source.records.find(r => localParts(r.time).date === addDays(date, 1));
  assert.equal(second.model_count, 1); assert.equal(second.maximum, -2); assert.equal(second.spread, null);
  const overview = sevenDayOverview(source, date, settings);
  assert.equal(overview.length, 7); assert.equal(overview[0].date, date); assert.equal(overview[6].day, null);
  assert.equal(overview[6].longest_event_hours, null);
});
test('explicit demo dataset is deterministic and never mixes with production', () => {
  const a = generateDemo('2026-12-02T13:00Z'), b = generateDemo('2026-12-02T13:00Z');
  assert.deepEqual(a, b); assert.equal(datasetMode(a), 'demo');
  assert.ok(a.sources.every(s => s.mode === 'demo')); assert.ok(a.sources[0].detail_records.length > a.sources[0].records.length);
  assert.throws(() => datasetMode({ ...a, sources: [...a.sources, model('live', 1)] }), /míchat/);
  assert.throws(() => buildConsensus([a.sources[2], model('live', 1)], settings, now), /kombinovat/);
  assert.throws(() => csv([], a.sources, settings, a.generated_at, 'production'), /společně/);
  const text = csv([], a.sources, settings, a.generated_at, 'demo');
  assert.ok(text.includes('Demonstrační režim – fiktivní meteorologická data'));
});
