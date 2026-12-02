/** Explicit, isolated synthetic data. Never called by the production collector. */
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOUR, DAY, localParts, localMidnight, addDays, aggregate, frostEvents } from '../src/scripts/weather.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export function generateDemo(generatedAt = new Date().toISOString()) {
  const now = Math.floor(Date.parse(generatedAt) / HOUR) * HOUR;
  if (!Number.isFinite(now)) throw new Error('Demonstrační režim potřebuje platný čas.');
  const today = localParts(now).date;
  const settings = { day_start: 6, night_start: 18, frost_threshold: 0, cold_threshold: 5,
    freshness_hours: { chmi: 3, era5: 240, aladin: 12, met: 12, openmeteo: 12, icon: 12, gfs: 12 } };
  const definitions = [
    ['chmi', 'DEMO · fiktivní měření Poděbrady', 'observation', 'observation', '#2e8b6c', 0],
    ['era5', 'DEMO · fiktivní reanalýza', 'reanalysis', 'era5', '#75964b', .6],
    ['aladin', 'DEMO · model ALADIN', 'forecast', 'aladin', '#8c65c5', -.8],
    ['met', 'DEMO · model MET / ECMWF', 'forecast', 'ecmwf_ifs', '#d58a32', .4],
    ['openmeteo', 'DEMO · model ECMWF IFS', 'forecast', 'ecmwf_ifs', '#4679c5', .1],
    ['icon', 'DEMO · model ICON', 'forecast', 'icon', '#c26662', -1.2],
    ['gfs', 'DEMO · model GFS', 'forecast', 'gfs', '#428f9c', 1.1],
  ];
  const start = localMidnight(addDays(today, -14));
  const timestamp = new Date(now).toISOString();
  const sources = definitions.map(([id, name, kind, family, color, bias]) => {
    const end = kind === 'forecast' ? localMidnight(addDays(today, id === 'aladin' ? 3 : id === 'icon' ? 8 : id === 'met' ? 10 : 15)) : now;
    const first = kind === 'forecast' ? now : start;
    const series = [];
    for (let time = first; time <= end; time += HOUR) {
      // Fictive diurnal cycle plus deterministic cold spells; deliberately no live API input.
      const local = localParts(time), day = Math.floor((time - localMidnight(today)) / DAY);
      const coldSpell = day >= 2 && day <= 4 ? -4 : day === 7 ? -2 : 0;
      const temperature = Math.round((2 + 4 * Math.sin((local.hour - 8) * Math.PI / 12) + coldSpell + Number(bias) + .5 * Math.sin(day * .8)) * 10) / 10;
      if (id === 'met' && time > now + 60 * HOUR && (time - now) % (6 * HOUR) !== 0) continue;
      // A clearly partial day is intentional for visual review.
      if (id === 'icon' && time === localMidnight(addDays(today, 5)) + 11 * HOUR) continue;
      series.push({ time: new Date(time).toISOString(), temperature, precipitation: (day === 1 && local.hour >= 8 && local.hour < 12) ? .4 : 0,
        soil_temperature: id === 'chmi' || id === 'gfs' ? Math.round((3 + .3 * Math.sin(day)) * 10) / 10 : null,
        soil_depth: id === 'chmi' ? '5 cm' : id === 'gfs' ? '0–10 cm' : null,
        kind, acquired_at: timestamp, issued_at: kind === 'forecast' ? timestamp : null,
        interval_hours: id === 'met' && time > now + 60 * HOUR ? 6 : 1,
        quality: 'Demonstrační režim – fiktivní meteorologická data' });
    }
    const details = id === 'chmi' ? series.flatMap(row => Array.from({ length: 6 }, (_, index) => {
      const time = Date.parse(row.time) + index * HOUR / 6;
      return { ...row, time: new Date(time).toISOString(), temperature: localParts(time).hour === 9 && index === 3 ? -1.4 : row.temperature,
        precipitation: row.precipitation / 6, interval_hours: 1 / 6, precipitation_interval_hours: 1 / 6 };
    })).filter(row => Date.parse(row.time) <= now) : [];
    return { id, name, provider: 'Fiktivní demonstrační zdroj', model: `DEMO ${family}`, model_family: family,
      mode: 'demo', color, kind, status: 'ok', last_success: timestamp, error: null,
      url: '#metodika', attribution: 'Demonstrační režim – fiktivní meteorologická data; nejde o data uvedených producentů.',
      records: series, detail_records: details, daily: aggregate(details.length ? details : series, settings),
      frost_events: frostEvents(details.length ? details : series, settings.frost_threshold, id, now),
      health: { state: 'current', available: true, stale: false, age_hours: 0, max_age_hours: settings.freshness_hours[id], last_success: timestamp,
        last_observation_at: kind === 'observation' ? timestamp : null, checked_at: timestamp },
      warnings: ['Demonstrační režim – fiktivní meteorologická data'] };
  });
  return { schema_version: 2, version: '1.1.0', mode: 'demo', generated_at: timestamp, timezone: 'Europe/Prague',
    location: { name: 'Čilec · demonstrační režim', latitude: 50.219394, longitude: 14.981648, elevation: 196 },
    settings, sources, period: { start: addDays(today, -14), today, end: addDays(today, 14) },
    methodology: { demo: 'Demonstrační režim – fiktivní meteorologická data. Tento soubor nikdy nenahrazuje chybějící produkční data.' } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = generateDemo(process.argv[2] || new Date().toISOString());
  const output = resolve(root, 'public/demo/dashboard.json');
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(data), 'utf8');
  console.log(`Vytvořena výslovná demonstrační data: ${output}`);
}
