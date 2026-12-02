import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localMidnight, addDays, HOUR, localParts, aggregate, comparableErrors, csv } from '../src/scripts/weather.mjs';
const settings = { day_start: 6, night_start: 18, frost_threshold: 0, cold_threshold: 5 };
const series = (date, days = 2) => { const out = []; for (let t = localMidnight(date); t < localMidnight(addDays(date, days)); t += HOUR) out.push({ time: new Date(t).toISOString(), temperature: localParts(t).hour >= 18 || localParts(t).hour < 6 ? -2 : 8, precipitation: 0, kind: 'observation', interval_hours: 1 }); return out; };
test('calendar midnight and daily completeness reflect both DST transitions', () => {
  assert.equal((localMidnight('2026-03-30') - localMidnight('2026-03-29')) / HOUR, 23);
  assert.equal((localMidnight('2026-10-26') - localMidnight('2026-10-25')) / HOUR, 25);
  for (const date of ['2026-03-29', '2026-10-25']) { const day = aggregate(series(date), settings)[0]; assert.equal(day.coverage.complete, true); assert.equal(day.coverage.temperature_hours, day.coverage.expected_hours); }
});
test('night belongs to its starting date and ends on the following day', () => { const day = aggregate(series('2026-12-01'), settings)[0]; assert.equal(day.day_max, 8); assert.equal(day.day_min, 8); assert.equal(day.night_min, -2); assert.equal(day.mean, 3); assert.equal(day.frost_hours, 12); assert.equal(day.longest_frost_hours, 6); assert.equal(day.coverage.night_hours, 12); });
test('missing hour interrupts frost and separately marks rain coverage', () => { const r = series('2026-12-01').filter(r => r.time !== '2026-12-01T20:00:00.000Z'); const d = aggregate(r, settings)[0]; assert.equal(d.coverage.complete, false); assert.equal(d.coverage.precipitation_hours, 23); assert.equal(d.frost_hours, 11); });
test('six-hour records do not become six hours of measured frost', () => { const d = aggregate(series('2026-12-01').map(r => ({ ...r, interval_hours: 6 })), settings)[0]; assert.equal(d.frost_hours, null); assert.equal(d.longest_frost_hours, null); });
test('six-hour records do not count as complete hourly temperature coverage', () => { const d = aggregate(series('2026-12-01').map(r => ({ ...r, interval_hours: 6 })), settings)[0]; assert.equal(d.coverage.temperature_hours, 0); assert.equal(d.coverage.night_hours, 0); assert.equal(d.coverage.complete, false); });
test('reference errors compare common observation/reanalysis timestamps only', () => { const ref = series('2026-12-01'); const src = ref.map(r => ({ ...r, temperature: r.temperature + 2, kind: 'reanalysis' })); src.push({ ...ref[0], temperature: 100, kind: 'forecast' }); assert.equal(comparableErrors(src, ref).mae, 2); assert.equal(comparableErrors(src, ref).count, 48); });
test('CSV preserves zeros, nulls, source quotes, settings and UTF8 BOM', () => { const row = { ...aggregate(series('2026-12-01'), settings)[0], sourceId: 'ref', minimum: null }; const text = csv([row], [{ id: 'ref', name: 'A "B"', records: [] }], settings, '2026-12-02T00:00Z'); assert.ok(text.startsWith('\uFEFF')); assert.ok(text.includes('A ""B""')); assert.ok(text.includes('"0"')); assert.ok(text.includes('"2026-12-02T00:00Z"')); assert.equal(text.split('\r\n').length, 2); });
test('CSV preserves original acquisition of archived forecasts and hides incomplete rain totals', () => {
  const records = series('2026-12-01').map(r => ({ ...r, kind: 'archived_forecast', acquired_at: '2026-11-30T12:00Z', issued_at: '2026-11-30T06:00Z', precipitation: null }));
  const day = { ...aggregate(records, settings)[0], sourceId: 'met', precipitation: 3 };
  const text = csv([day], [{ id: 'met', name: 'MET', last_success: '2026-12-02T12:00Z', records }], settings, '2026-12-02T00:00Z');
  assert.ok(text.includes('2026-11-30T12:00Z')); assert.ok(!text.includes('2026-12-02T12:00Z'));
  assert.equal(text.split('\r\n')[1].split(';')[12], '""');
});
test('visitor aggregates match independent Python aggregates for every real source and coverage field', () => {
  const artifact = JSON.parse(readFileSync(new URL('../public/data/dashboard.json', import.meta.url), 'utf8'));
  for (const source of artifact.sources) {
    const computed = aggregate(source.detail_records?.length ? source.detail_records : source.records, artifact.settings);
    for (const expected of source.daily) {
      const actual = computed.find(d => d.date === expected.date && d.kind === expected.kind);
      assert.ok(actual, `${source.id} ${expected.date} ${expected.kind}`);
      for (const field of ['maximum', 'minimum', 'day_max', 'day_min', 'night_min', 'mean', 'frost_hours', 'cold_hours', 'longest_frost_hours', 'precipitation', 'soil_temperature']) {
        const a = actual[field], e = expected[field];
        assert.ok(a === e || typeof a === 'number' && typeof e === 'number' && Math.abs(a - e) < 0.011, `${source.id} ${expected.date} ${field}: ${a} vs ${e}`);
      }
      assert.deepEqual(actual.coverage, expected.coverage, `${source.id} ${expected.date} coverage`);
    }
  }
});
