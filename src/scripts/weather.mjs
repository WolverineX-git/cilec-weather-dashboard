export const HOUR = 3600000;
export const DAY = 24 * HOUR;
const partsFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
export function localParts(time) {
  const parts = Object.fromEntries(partsFormatter.formatToParts(new Date(time)).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}
export function addDays(date, count) { return new Date(Date.parse(`${date}T12:00:00Z`) + count * DAY).toISOString().slice(0, 10); }
export function datesFrom(start, count) { return Array.from({ length: count }, (_, i) => addDays(start, i)); }
export function localMidnight(date) {
  const base = Date.parse(`${date}T00:00:00Z`);
  for (let t = base - 3 * HOUR; t <= base + 3 * HOUR; t += HOUR) {
    const p = localParts(t);
    if (p.date === date && p.hour === 0) return t;
  }
  throw new Error('Neplatné datum');
}
export const kindName = kind => ({ observation: 'Měření', reanalysis: 'Reanalýza', forecast: 'Předpověď', archived_forecast: 'Archiv předpovědi' }[kind] || kind);
export const present = value => typeof value === 'number' && Number.isFinite(value);
const min = list => list.length ? Math.min(...list) : null;
const max = list => list.length ? Math.max(...list) : null;
const mean = list => list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length * 100) / 100 : null;

export const roundHours = value => Math.round(value * 1000000) / 1000000;
export const supportedInterval = record => {
  const interval = record.interval_hours ?? 1;
  return present(interval) && interval > 0 && interval <= 1 ? interval : 0;
};
const utcISO = time => new Date(time).toISOString().replace('.000Z', 'Z');
function localHour(date, hour) {
  const midnight = localMidnight(date);
  for (let time = midnight; time <= localMidnight(addDays(date, 1)); time += HOUR) {
    const parts = localParts(time);
    if (parts.date === date && parts.hour === hour) return time;
  }
  // A nonexistent spring-forward hour has the same wall-time endpoint as the
  // first valid hour after it, matching zone-aware Python calendar arithmetic.
  for (let time = midnight; time <= localMidnight(addDays(date, 1)); time += HOUR) {
    const parts = localParts(time);
    if (parts.date === date && parts.hour > hour) return time;
  }
  return localMidnight(addDays(date, 1));
}
function longestRun(rows, threshold) {
  let run = 0, longest = 0, previousEnd = null, supported = false;
  for (const row of [...rows].sort((a, b) => Date.parse(a.time) - Date.parse(b.time))) {
    const step = supportedInterval(row), time = Date.parse(row.time);
    const valid = present(row.temperature) && step > 0;
    supported ||= valid;
    if (!valid || row.temperature >= threshold) run = 0;
    else { run = previousEnd === time ? run + step : step; longest = Math.max(longest, run); }
    previousEnd = valid ? time + step * HOUR : null;
  }
  return supported ? roundHours(longest) : null;
}

/** Reaggregate finest native samples; never derive extrema from hourly decimation. */
export function aggregate(records, settings) {
  const byKind = new Map();
  for (const row of records) {
    if (!byKind.has(row.kind)) byKind.set(row.kind, []);
    byKind.get(row.kind).push(row);
  }
  const result = [];
  for (const [kind, all] of byKind) {
    const dates = [...new Set(all.map(row => localParts(row.time).date))].sort();
    for (const date of dates) {
      const start = localMidnight(date), end = localMidnight(addDays(date, 1));
      const dayStart = localHour(date, settings.day_start), nightStart = localHour(date, settings.night_start);
      const nightEnd = localHour(addDays(date, 1), settings.day_start);
      const rows = all.filter(row => Date.parse(row.time) >= start && Date.parse(row.time) < end);
      const dayRows = rows.filter(row => Date.parse(row.time) >= dayStart && Date.parse(row.time) < nightStart);
      const nightRows = all.filter(row => Date.parse(row.time) >= nightStart && Date.parse(row.time) < nightEnd);
      const values = (list, key = 'temperature') => list.map(row => row[key]).filter(present);
      const temps = values(rows), day = values(dayRows), night = values(nightRows);
      const resolved = rows.filter(row => present(row.temperature) && supportedInterval(row));
      const duration = list => roundHours(list.reduce((sum, row) => sum + (present(row.temperature) ? supportedInterval(row) : 0), 0));
      const temperatureHours = duration(rows), nightHours = duration(nightRows), expected = (end - start) / HOUR, expectedNight = (nightEnd - nightStart) / HOUR;
      const rain = values(rows, 'precipitation');
      const rainHours = roundHours(rows.reduce((sum, row) => sum + (present(row.precipitation) ? row.precipitation_interval_hours ?? (supportedInterval(row) || 1) : 0), 0));
      const steps = rows.map(row => (row.interval_hours ?? 1) * 60).filter(present);
      result.push({ date, kind, maximum: max(temps), minimum: min(temps), day_max: max(day), day_min: min(day), night_min: min(night), mean: mean(temps),
        frost_hours: resolved.length ? roundHours(resolved.reduce((sum, row) => sum + (row.temperature < settings.frost_threshold ? supportedInterval(row) : 0), 0)) : null,
        cold_hours: resolved.length ? roundHours(resolved.reduce((sum, row) => sum + (row.temperature < settings.cold_threshold ? supportedInterval(row) : 0), 0)) : null,
        longest_frost_hours: longestRun(rows, settings.frost_threshold), precipitation: rain.length ? Math.round(rain.reduce((a, b) => a + b, 0) * 100) / 100 : null,
        soil_temperature: mean(values(rows, 'soil_temperature')), soil_depth: rows.find(row => row.soil_depth)?.soil_depth || null,
        coverage: { expected_hours: expected, temperature_hours: temperatureHours, night_expected_hours: expectedNight, night_hours: nightHours,
          day_expected_hours: (nightStart - dayStart) / HOUR, day_hours: duration(dayRows), precipitation_hours: rainHours,
          complete: Math.abs(temperatureHours - expected) < .00001 && Math.abs(nightHours - expectedNight) < .00001,
          temperature_samples: temps.length, day_samples: day.length, night_samples: night.length,
          resolution_minutes: steps.length ? Math.round(Math.min(...steps) * 1000) / 1000 : null } });
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

/** Discrete sample runs; boundaries are sampling bounds, never interpolated crossings. */
export function frostEvents(records, threshold = 0, sourceId = '', now = Date.now()) {
  const at = typeof now === 'number' ? now : Date.parse(now);
  const byKind = new Map();
  for (const row of records) {
    if (!byKind.has(row.kind)) byKind.set(row.kind, new Map());
    byKind.get(row.kind).set(row.time, row);
  }
  const events = [];
  for (const [kind, slots] of [...byKind].sort(([a], [b]) => a.localeCompare(b))) {
    const ordered = [...slots.values()].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    let run = [], startBoundary = 'unknown', previous = null;
    const finish = (endBoundary, terminal = false) => {
      if (!run.length) return;
      const first = run[0], last = run.at(-1), step = supportedInterval(last);
      const temps = run.map(row => row.temperature);
      const complete = startBoundary === 'confirmed' && endBoundary === 'confirmed' && Boolean(step);
      const ongoing = terminal && kind === 'observation' && Boolean(step) && at - Date.parse(last.time) <= Math.max(step * 2, 1) * HOUR;
      events.push({ id: `ui-${sourceId}-${kind}-${Date.parse(first.time)}-${threshold}`, source_id: sourceId, kind,
        start: first.time, end: utcISO(Date.parse(last.time) + step * HOUR), duration_hours: step ? roundHours(run.reduce((sum, row) => sum + supportedInterval(row), 0)) : null,
        minimum: min(temps), mean: mean(temps), resolution_minutes: Math.round(Math.min(...run.map(row => row.interval_hours ?? 1)) * 60000) / 1000,
        sample_count: run.length, ongoing, status: ongoing ? 'ongoing' : !complete ? 'unconfirmed' : kind === 'forecast' ? 'forecast' : 'completed', threshold,
        coverage: { complete, boundary_start: startBoundary, boundary_end: endBoundary, gaps: [startBoundary, endBoundary].includes('gap') } });
      run = [];
    };
    for (const row of ordered) {
      const time = Date.parse(row.time), valid = present(row.temperature), step = supportedInterval(row);
      const contiguous = previous !== null && supportedInterval(previous) > 0 && Date.parse(previous.time) + supportedInterval(previous) * HOUR === time;
      if (run.length && !contiguous) finish('gap');
      if (!valid || row.temperature >= threshold) finish(valid && contiguous ? 'confirmed' : 'gap');
      else if (!step) { startBoundary = previous ? 'gap' : 'unknown'; run = [row]; finish('gap'); }
      else { if (!run.length) startBoundary = contiguous && present(previous.temperature) && previous.temperature >= threshold ? 'confirmed' : previous ? 'gap' : 'unknown'; run.push(row); }
      previous = row;
    }
    finish('unknown', true);
  }
  return events.sort((a, b) => a.start.localeCompare(b.start) || a.kind.localeCompare(b.kind));
}
export function comparableErrors(source, reference) {
  const ref = new Map(reference.filter(r => r.kind === 'observation' && present(r.temperature)).map(r => [r.time, r.temperature]));
  const errors = source.filter(r => ['reanalysis', 'archived_forecast'].includes(r.kind) && (r.interval_hours ?? 1) === 1 && present(r.temperature) && ref.has(r.time)).map(r => Math.abs(r.temperature - ref.get(r.time)));
  return { count: errors.length, mae: mean(errors), maximum: max(errors) };
}

export function csv(rows, sources, settings, generatedAt, mode = 'production') {
  if (!['production', 'demo'].includes(mode) || sources.some(source => (source.mode || 'production') !== mode)) throw new Error('Demonstrační a skutečná data nelze exportovat společně.');
  const headers = ['Datum', 'Zdroj', 'Typ dat', 'Max 24h °C', 'Min 24h °C', 'Denní max °C', 'Denní min °C', 'Noční min °C', 'Průměr °C', `Hodiny pod ${settings.frost_threshold} °C`, `Hodiny pod ${settings.cold_threshold} °C`, 'Nejdelší mráz h', 'Srážky mm', 'Půda °C', 'Hloubka půdy', 'Dostupné hodiny', 'Očekávané hodiny', 'Hodiny noci', 'Očekávané hodiny noci', 'Hodiny srážek', 'Den od h', 'Noc od h', 'Zpracováno UTC', 'Získáno UTC (záznamy)', 'Vydáno UTC', 'Model/stanice', 'Licence/zdroj', 'Režim dat'];
  const escape = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  if (mode === 'demo') headers[headers.length - 1] = 'Demonstrační režim – fiktivní meteorologická data';
  const lines = rows.map(r => {
    const s = sources.find(s => s.id === r.sourceId);
    const samples = (s?.detail_records?.length ? s.detail_records : s?.records || []).filter(t => { const p = localParts(t.time); return t.kind === r.kind && (p.date === r.date || (p.date === addDays(r.date, 1) && p.hour < settings.day_start)); });
    const issued = [...new Set(samples.map(t => t.issued_at).filter(Boolean))].join(', ');
    const acquired = [...new Set(samples.map(t => t.acquired_at).filter(Boolean))].join(', ');
    const precip = r.coverage.precipitation_hours === r.coverage.expected_hours ? r.precipitation : null;
    return [r.date, s?.name, kindName(r.kind), r.maximum, r.minimum, r.day_max, r.day_min, r.night_min, r.mean, r.frost_hours, r.cold_hours, r.longest_frost_hours, precip, r.soil_temperature, r.soil_depth, r.coverage.temperature_hours, r.coverage.expected_hours, r.coverage.night_hours, r.coverage.night_expected_hours, r.coverage.precipitation_hours, settings.day_start, settings.night_start, generatedAt, acquired, issued, s?.model, `${s?.attribution || ''} ${s?.url || ''}`, mode === 'demo' ? 'Demonstrační režim – fiktivní meteorologická data' : 'Skutečná meteorologická data'];
  });
  return '\uFEFF' + [headers, ...lines].map(row => row.map(escape).join(';')).join('\r\n');
}
