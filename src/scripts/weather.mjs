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

/** Local aggregation used only when the visitor changes the collector defaults. */
export function aggregate(records, settings) {
  const byKind = new Map();
  for (const r of records) {
    if (!byKind.has(r.kind)) byKind.set(r.kind, new Map());
    byKind.get(r.kind).set(Date.parse(r.time), r);
  }
  const result = [];
  for (const [kind, slots] of byKind) {
    const dates = [...new Set([...slots.keys()].map(t => localParts(t).date))].sort();
    for (const date of dates) {
      const start = localMidnight(date), end = localMidnight(addDays(date, 1));
      const times = [];
      for (let t = start; t < end; t += HOUR) times.push(t);
      const dayTimes = times.filter(t => { const h = localParts(t).hour; return h >= settings.day_start && h < settings.night_start; });
      const nightTimes = [];
      for (let t = start; t < localMidnight(addDays(date, 2)); t += HOUR) {
        const p = localParts(t);
        if ((p.date === date && p.hour >= settings.night_start) || (p.date === addDays(date, 1) && p.hour < settings.day_start)) nightTimes.push(t);
      }
      const get = (ts, key = 'temperature') => ts.map(t => slots.get(t)?.[key]).filter(present);
      const temps = get(times), day = get(dayTimes), night = get(nightTimes);
      const hourly = times.filter(t => slots.get(t)?.interval_hours === 1 && present(slots.get(t)?.temperature));
      const hourlyDay = dayTimes.filter(t => slots.get(t)?.interval_hours === 1 && present(slots.get(t)?.temperature));
      const hourlyNight = nightTimes.filter(t => slots.get(t)?.interval_hours === 1 && present(slots.get(t)?.temperature));
      let run = 0, longest = 0;
      for (const t of times) { const r = slots.get(t); run = r?.interval_hours === 1 && present(r.temperature) && r.temperature < settings.frost_threshold ? run + 1 : 0; longest = Math.max(longest, run); }
      const precip = get(times, 'precipitation');
      const precipitationHours = times.reduce((sum, t) => sum + (present(slots.get(t)?.precipitation) ? slots.get(t)?.precipitation_interval_hours ?? 1 : 0), 0);
      result.push({ date, kind, maximum: max(temps), minimum: min(temps), day_max: max(day), day_min: min(day), night_min: min(night), mean: mean(temps), frost_hours: hourly.length ? hourly.filter(t => slots.get(t).temperature < settings.frost_threshold).length : null, cold_hours: hourly.length ? hourly.filter(t => slots.get(t).temperature < settings.cold_threshold).length : null, longest_frost_hours: hourly.length ? longest : null, precipitation: precip.length ? Math.round(precip.reduce((a, b) => a + b, 0) * 100) / 100 : null, soil_temperature: mean(get(times, 'soil_temperature')), soil_depth: [...slots.values()].find(r => r.soil_depth)?.soil_depth || null, coverage: { expected_hours: times.length, temperature_hours: hourly.length, day_expected_hours: dayTimes.length, day_hours: hourlyDay.length, night_expected_hours: nightTimes.length, night_hours: hourlyNight.length, precipitation_hours: precipitationHours, complete: hourly.length === times.length && hourlyNight.length === nightTimes.length } });
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

export function comparableErrors(source, reference) {
  const ref = new Map(reference.filter(r => r.kind === 'observation' && present(r.temperature)).map(r => [r.time, r.temperature]));
  const errors = source.filter(r => ['reanalysis', 'archived_forecast'].includes(r.kind) && (r.interval_hours ?? 1) === 1 && present(r.temperature) && ref.has(r.time)).map(r => Math.abs(r.temperature - ref.get(r.time)));
  return { count: errors.length, mae: mean(errors), maximum: max(errors) };
}

export function csv(rows, sources, settings, generatedAt) {
  const headers = ['Datum', 'Zdroj', 'Typ dat', 'Max 24h °C', 'Min 24h °C', 'Denní max °C', 'Denní min °C', 'Noční min °C', 'Průměr °C', `Hodiny pod ${settings.frost_threshold} °C`, `Hodiny pod ${settings.cold_threshold} °C`, 'Nejdelší mráz h', 'Srážky mm', 'Půda °C', 'Hloubka půdy', 'Dostupné hodiny', 'Očekávané hodiny', 'Hodiny noci', 'Očekávané hodiny noci', 'Hodiny srážek', 'Den od h', 'Noc od h', 'Zpracováno UTC', 'Získáno UTC (záznamy)', 'Vydáno UTC', 'Model/stanice', 'Licence/zdroj'];
  const escape = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const lines = rows.map(r => {
    const s = sources.find(s => s.id === r.sourceId);
    const samples = (s?.records || []).filter(t => { const p = localParts(t.time); return t.kind === r.kind && (p.date === r.date || (p.date === addDays(r.date, 1) && p.hour < settings.day_start)); });
    const issued = [...new Set(samples.map(t => t.issued_at).filter(Boolean))].join(', ');
    const acquired = [...new Set(samples.map(t => t.acquired_at).filter(Boolean))].join(', ');
    const precip = r.coverage.precipitation_hours === r.coverage.expected_hours ? r.precipitation : null;
    return [r.date, s?.name, kindName(r.kind), r.maximum, r.minimum, r.day_max, r.day_min, r.night_min, r.mean, r.frost_hours, r.cold_hours, r.longest_frost_hours, precip, r.soil_temperature, r.soil_depth, r.coverage.temperature_hours, r.coverage.expected_hours, r.coverage.night_hours, r.coverage.night_expected_hours, r.coverage.precipitation_hours, settings.day_start, settings.night_start, generatedAt, acquired, issued, s?.model, `${s?.attribution || ''} ${s?.url || ''}`];
  });
  return '\uFEFF' + [headers, ...lines].map(row => row.map(escape).join(';')).join('\r\n');
}
