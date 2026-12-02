import { HOUR, addDays, aggregate, datesFrom, localMidnight, localParts, present } from './weather.mjs';

const rounded = value => Math.round(value * 100) / 100;
export function median(values) {
  const sorted = values.filter(present).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : rounded((sorted[middle - 1] + sorted[middle]) / 2);
}
export function modelRange(values) {
  const available = values.filter(present);
  return { minimum: available.length ? Math.min(...available) : null, maximum: available.length ? Math.max(...available) : null,
    median: median(available), spread: available.length >= 2 ? rounded(Math.max(...available) - Math.min(...available)) : null,
    count: available.length };
}

export function datasetMode(data) {
  const mode = data.mode || 'production';
  if (!['production', 'demo'].includes(mode)) throw new Error('Neznámý režim meteorologických dat.');
  if ((data.sources || []).some(source => (source.mode || 'production') !== mode)) throw new Error('Demonstrační a skutečná data nelze míchat.');
  return mode;
}

export function modelFamily(source) {
  if (source.model_family) return source.model_family;
  const model = `${source.model || ''} ${source.id || ''}`.toLowerCase();
  if (/ecmwf|\bifs|locationforecast|\bmet\b/.test(model)) return 'ecmwf_ifs';
  if (/aladin/.test(model)) return 'aladin';
  if (/icon/.test(model)) return 'icon';
  if (/gfs/.test(model)) return 'gfs';
  return source.model || source.id;
}

/** Freshness is source-specific and uses acquisition, never dashboard generation. */
export function sourceHealth(source, now = Date.now(), freshnessHours = {}) {
  const at = typeof now === 'number' ? now : Date.parse(now);
  const last = Date.parse(source.last_success || '');
  const limit = freshnessHours[source.id] ?? source.health?.max_age_hours ?? (source.id === 'chmi' ? 3 : source.id === 'era5' ? 240 : 12);
  const acquisitionAge = Number.isFinite(last) ? Math.max(0, (at - last) / HOUR) : null;
  const records = source.detail_records?.length ? source.detail_records : source.records || [];
  const observed = records.filter(r=>r.kind==='observation' && present(r.temperature)).map(r=>r.time).sort().at(-1);
  const issued = (source.records || []).map(r=>r.issued_at).filter(Boolean).sort().at(-1);
  const reference = observed || issued;
  const referenceAge = reference ? Math.max(0,(at-Date.parse(reference))/HOUR) : null;
  const age = acquisitionAge === null ? null : Math.max(acquisitionAge,referenceAge ?? 0);
  const hasForecast = source.kind === 'forecast' || (source.records || []).some(r=>r.kind==='forecast');
  const usable = (source.records || []).some(r=>present(r.temperature) && (!hasForecast || r.kind==='forecast' && Date.parse(r.time)>=Math.floor(at/HOUR)*HOUR));
  const available = source.status !== 'unavailable' && source.health?.state !== 'unavailable' && source.health?.available !== false && usable;
  const stale = source.status === 'stale' || source.health?.stale === true || source.health?.state === 'stale' || (age !== null && age > limit);
  const state = !available ? 'unavailable' : stale || age === null ? 'stale' : source.health?.state === 'incomplete' ? 'incomplete' : 'current';
  return { ...source.health, state, stale: state === 'stale', available, age_hours: age === null ? null : rounded(age), acquisition_age_hours: acquisitionAge === null ? null : rounded(acquisitionAge), max_age_hours: limit, last_success: source.last_success || null };
}

// Prefer the direct hourly IFS series over the ECMWF-derived MET series when both exist.
function familyPriority(source) { return source.id === 'openmeteo' ? 0 : source.id === 'met' ? 2 : 1; }
function uniqueFamilies(sources) {
  const families = new Map();
  for (const source of [...sources].sort((a, b) => familyPriority(a) - familyPriority(b) || a.id.localeCompare(b.id))) {
    const family = modelFamily(source);
    if (!families.has(family)) families.set(family, source);
  }
  return [...families.values()];
}

/**
 * Per-metric daily median of complete model statistics. This deliberately does
 * not derive extrema from an hourly median curve, which is a different quantity.
 */
export function buildConsensus(sources, settings, now = Date.now(), freshnessHours = settings.freshness_hours || {}) {
  const at = typeof now === 'number' ? now : Date.parse(now);
  const modes = new Set(sources.map(s => s.mode || 'production'));
  if (modes.size > 1) throw new Error('Konsenzus nesmí kombinovat demonstrační a skutečná data.');
  const mode = [...modes][0] || 'production';
  const candidates = sources.filter(s => s.id !== 'consensus' && s.records?.some(r => r.kind === 'forecast'));
  const eligible = candidates.filter(s => { const health = sourceHealth(s, at, freshnessHours); return health.available && !health.stale && health.state !== 'unavailable'; });
  const excluded = candidates.filter(s => !eligible.includes(s)).map(s => ({ id: s.id, name: s.name, reason: sourceHealth(s, at, freshnessHours).state }));
  const points = new Map();
  for (const source of eligible) for (const row of source.records) {
    if (row.kind !== 'forecast' || !present(row.temperature) || Date.parse(row.time) < Math.floor(at / HOUR) * HOUR) continue;
    const stamp = new Date(row.time).toISOString();
    if (!points.has(stamp)) points.set(stamp, []);
    points.get(stamp).push({ source, row });
  }
  const records = [...points].sort(([a], [b]) => a.localeCompare(b)).map(([time, values]) => {
    const selected = uniqueFamilies(values.map(v => v.source));
    const members = selected.map(source => values.find(v => v.source.id === source.id));
    const range = modelRange(members.map(v => v.row.temperature));
    const obtained = members.map(v => v.row.acquired_at || v.source.last_success).filter(Boolean).sort();
    return { time, temperature: range.median, minimum: range.minimum, maximum: range.maximum, median: range.median,
      spread: range.spread, model_count: range.count, consensus_confirmed: range.count >= 2,
      precipitation: null, soil_temperature: null, soil_depth: null, kind: 'forecast',
      interval_hours: members.every(v => (v.row.interval_hours ?? 1) <= 1) ? 1 : 6,
      acquired_at: obtained.at(-1) || null, issued_at: null,
      members: members.map(v => ({ source_id: v.source.id, model_family: modelFamily(v.source), value: v.row.temperature, acquired_at: v.row.acquired_at || null, issued_at: v.row.issued_at || null })) };
  });
  const dates = [...new Set(eligible.flatMap(s => s.daily.filter(d => d.kind === 'forecast').map(d => d.date)))].sort();
  const hourlyDaily = aggregate(records, settings);
  const metrics = ['maximum', 'minimum', 'day_max', 'day_min', 'night_min', 'mean', 'frost_hours', 'cold_hours', 'longest_frost_hours', 'precipitation'];
  const daily = dates.map(date => {
    const modelDays = eligible.map(source => ({ source, row: source.daily.find(d => d.date === date && d.kind === 'forecast') })).filter(v => v.row);
    const ranges = {};
    for (const metric of metrics) {
      const complete = modelDays.filter(({ row }) => {
        const c = row.coverage;
        if (!present(row[metric])) return false;
        if (metric === 'night_min') return Math.abs(c.night_hours - c.night_expected_hours) < 0.001;
        if (['day_max', 'day_min'].includes(metric)) return Math.abs((c.day_hours ?? 0) - (c.day_expected_hours ?? 12)) < 0.001;
        if (metric === 'precipitation') return Math.abs((c.precipitation_hours ?? 0) - c.expected_hours) < 0.001;
        return Math.abs(c.temperature_hours - c.expected_hours) < 0.001;
      });
      const selected = uniqueFamilies(complete.map(v => v.source));
      ranges[metric] = modelRange(selected.map(source => complete.find(v => v.source.id === source.id).row[metric]));
    }
    const start = localMidnight(date), end = localMidnight(addDays(date, 1));
    const base = hourlyDaily.find(d => d.date === date);
    const stats = Object.fromEntries(metrics.map(metric => [metric, ranges[metric].median]));
    const completeCount = uniqueFamilies(modelDays.filter(v => v.row.coverage.complete).map(v => v.source)).length;
    return { date, kind: 'forecast', ...stats, soil_temperature: null, soil_depth: null,
      metric_ranges: ranges, metric_counts: Object.fromEntries(metrics.map(metric => [metric, ranges[metric].count])),
      model_count: ranges.maximum.count, consensus_confirmed: ranges.maximum.count >= 2,
      coverage: { ...(base?.coverage || { expected_hours: (end - start) / HOUR, temperature_hours: 0, night_expected_hours: 12, night_hours: 0, day_expected_hours: settings.night_start - settings.day_start, day_hours: 0, precipitation_hours: 0 }),
        complete: completeCount >= 2,
        precipitation_hours: ranges.precipitation.count ? (end - start) / HOUR : 0 },
      methodology: 'Medián úplných jednotlivých modelových statistik; nikoli extrém hodinového mediánu.' };
  });
  const obtained = eligible.map(s => s.last_success).filter(Boolean).sort();
  return { id: 'consensus', name: 'Konsenzus modelů', provider: 'Souhrn dostupných modelů', model: 'Nevážený medián jedinečných modelových rodin',
    model_family: 'consensus', mode, color: '#127c73', kind: 'forecast', status: records.length ? 'ok' : 'unavailable',
    last_success: obtained.at(-1) || null, error: records.length ? null : 'Není dostupná čerstvá předpověď.',
    url: 'https://open-meteo.com/en/docs', attribution: `Odvozeno ze zdrojů: ${eligible.map(s => s.name).join(', ') || 'žádný způsobilý zdroj'}. Rozpětí není statistický interval spolehlivosti.`,
    records, daily, eligible_source_ids: eligible.map(s => s.id), excluded_sources: excluded,
    health: { state: records.length ? 'current' : 'unavailable', stale: false, available: records.length > 0, max_age_hours: 12, last_success: obtained.at(-1) || null },
    warnings: ['MET Norway a ECMWF IFS sdílejí modelovou rodinu a v konsenzu se počítají jen jednou.', 'Rozpětí se uvádí teprve při alespoň dvou dostupných modelových rodinách.', 'Denní a noční statistiky používají pouze úplné odpovídající intervaly modelů.'] };
}

/** Compact seven-day data model shared by UI and regression tests. */
export function sevenDayOverview(source, date, settings) {
  return datesFrom(date, 7).map(day => {
    const daily = source?.daily.find(d => d.date === day && d.kind === 'forecast');
    const events = (source?.frost_events || []).filter(e => e.kind === 'forecast' && Date.parse(e.start) < localMidnight(addDays(day, 1)) && Date.parse(e.end) > localMidnight(day));
    const durations = events.map(e => e.duration_hours).filter(present);
    return { date: day, source_id: source?.id || null, day: daily || null,
      longest_event_hours: events.length ? durations.length ? Math.max(...durations) : null : daily?.longest_frost_hours ?? null,
      frost_threshold: settings.frost_threshold, cold_threshold: settings.cold_threshold };
  });
}
