import Chart from 'chart.js/auto';
import zoomPlugin from 'chartjs-plugin-zoom';
import { HOUR, DAY, localParts, localMidnight, addDays, datesFrom, kindName, present, aggregate, comparableErrors, csv } from './weather.mjs';

type Kind = 'observation' | 'reanalysis' | 'forecast' | 'archived_forecast';
type RecordPoint = { time: string; temperature: number | null; precipitation: number | null; soil_temperature: number | null; soil_depth: string | null; kind: Kind; interval_hours: number; acquired_at: string; issued_at: string | null };
type Daily = { date: string; kind: Kind; maximum: number | null; minimum: number | null; day_max: number | null; day_min: number | null; night_min: number | null; mean: number | null; frost_hours: number | null; cold_hours: number | null; longest_frost_hours: number | null; precipitation: number | null; soil_temperature: number | null; soil_depth: string | null; sourceId?: string; coverage: { expected_hours: number; temperature_hours: number; night_expected_hours: number; night_hours: number; precipitation_hours?: number; day_expected_hours?: number; day_hours?: number; complete: boolean } };
type Source = { id: string; name: string; provider: string; model: string; color: string; status: string; last_success: string | null; error: string | null; url: string; attribution: string; native_resolution?: string; warnings?: string[]; station?: { name: string; distance_km: number; elevation: number }; records: RecordPoint[]; daily: Daily[] };
type Settings = { day_start: number; night_start: number; frost_threshold: number; cold_threshold: number };
type Dashboard = { generated_at: string; timezone: string; location: { name: string }; settings: Settings; period?: { today: string }; sources: Source[] };

Chart.register(zoomPlugin);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const number = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 });
const fmt = (v: unknown, suffix = '') => typeof v === 'number' && Number.isFinite(v) ? number.format(v) + suffix : '—';
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const dateLabel = (d: string, weekday = false) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', ...(weekday ? { weekday: 'short' as const } : {}), timeZone: 'Europe/Prague' }).format(new Date(`${d}T12:00Z`));
const timeLabel = (d: string | number) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }).format(new Date(d));
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const names: { [key: string]: string } = { day_max: 'Denní maximum', day_min: 'Denní minimum', night_min: 'Noční minimum', mean: 'Průměr', frost_hours: 'Hodiny pod hranicí mrazu', cold_hours: 'Hodiny pod hranicí chladu', longest_frost_hours: 'Nejdelší souvislý mráz', precipitation: 'Srážky', soil_temperature: 'Teplota půdy' };
let data: Dashboard, today: string, settings: Settings;
let period = 'all', provider = 'reference', range = 7, selectedDay: string | null = null, allRows = false;
const visibleSources = new Set<string>();
const charts = new Map<string, Chart>();
const embeddedWeather = document.getElementById('embedded-weather');
const isSnapshot = embeddedWeather !== null;
const anchorNow = () => isSnapshot && data ? Date.parse(data.generated_at) : Date.now();
const reference = () => data.sources.find(s => s.id === 'chmi') || data.sources.find(s => s.records.some(r => r.kind === 'observation'));
const forecastBase = () => data.sources.find(s => s.id === provider && s.records.some(r => r.kind === 'forecast')) || data.sources.find(s => s.id === 'openmeteo' && s.records.length) || data.sources.find(s => s.records.some(r => r.kind === 'forecast'));
const isForecast = (s: Source) => s.records.some(r => r.kind === 'forecast');
const allDates = () => datesFrom(addDays(today, -14), 28);
const displayDates = () => allDates().filter((d: string) => period === 'all' || (period === 'history' ? d < today : d >= today));
const getDay = (s: Source | undefined, date: string) => {
  const kinds = date >= today ? ['forecast', 'observation', 'reanalysis', 'archived_forecast'] : ['observation', 'reanalysis', 'archived_forecast'];
  for (const kind of kinds) { const d = s?.daily.find(d => d.date === date && d.kind === kind); if (d) return d; }
  return undefined;
};
const dayFor = (date: string): Daily | undefined => {
  const s = provider === 'reference' ? (date < today ? reference() : forecastBase()) : data.sources.find(s => s.id === provider);
  const d = getDay(s, date); return d ? { ...d, sourceId: s!.id } : undefined;
};
const shownSources = () => data.sources.filter(s => visibleSources.has(s.id) && (provider === 'reference' || s.id === provider));
const rows = () => data.sources.filter(s => provider === 'reference' || s.id === provider).flatMap(s => s.daily.filter(d => displayDates().includes(d.date)).map(d => ({ ...d, sourceId: s.id }))).sort((a, b) => a.date.localeCompare(b.date) || a.sourceId.localeCompare(b.sourceId));
const metricValue = (d: Daily | undefined, key: string) => {
  if (!d || (key === 'precipitation' && d.coverage.precipitation_hours !== d.coverage.expected_hours)) return null;
  return (d as unknown as { [key: string]: number | null })[key] ?? null;
};

// Draw unambiguous night shading and the historical/forecast boundary in UTC coordinates.
const contextPlugin = {
  id: 'weatherContext',
  beforeDraw(chart: Chart) {
    const { ctx, chartArea, scales } = chart; if (!chartArea || !data) return;
    const { left, right, top, bottom } = chartArea;
    ctx.save(); ctx.beginPath(); ctx.rect(left, top, right - left, bottom - top); ctx.clip();
    const x = scales.x;
    if (chart.canvas.id === 'hourly-chart') {
      for (let t = Math.floor(x.min / HOUR) * HOUR; t < x.max; t += HOUR) {
        const h = localParts(t).hour;
        if (h >= settings.night_start || h < settings.day_start) { ctx.fillStyle = css('--night'); ctx.fillRect(x.getPixelForValue(t), top, x.getPixelForValue(t + HOUR) - x.getPixelForValue(t), bottom - top); }
      }
      const now = x.getPixelForValue(anchorNow());
      ctx.strokeStyle = '#73958d'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(now, top); ctx.lineTo(now, bottom); ctx.stroke();
      if (now >= left && now < right - 35) { ctx.fillStyle = css('--muted'); ctx.font = '12px system-ui'; ctx.fillText(isSnapshot ? 'Stav dat' : 'Nyní', now + 5, top + 14); }
    }
    if (chart.canvas.id === 'daily-chart') {
      const dates = displayDates(), i = dates.indexOf(today);
      if (i >= 0) {
        const px = x.getPixelForValue(i), step = dates.length > 1 ? Math.abs(x.getPixelForValue(1) - x.getPixelForValue(0)) : right - left;
        ctx.fillStyle = 'rgba(25,133,117,.065)'; ctx.fillRect(px - step / 2, top, step, bottom - top);
        ctx.strokeStyle = '#83aaa2'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(px - step / 2, top); ctx.lineTo(px - step / 2, bottom); ctx.stroke();
      }
    }
    if (['daily-chart', 'hourly-chart', 'history-chart', 'forecast-chart'].includes(chart.canvas.id)) {
      for (const [value, color] of [[settings.frost_threshold, '#7b9db6'], [settings.cold_threshold, '#b6a170']] as [number, string][]) {
        const y = scales.y.getPixelForValue(value);
        ctx.strokeStyle = color; ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
        if (y > top + 15 && y < bottom) { ctx.fillStyle = color; ctx.font = '12px system-ui'; ctx.textAlign = 'right'; ctx.fillText(`${fmt(value)} °C`, right - 4, y - 4); }
      }
    }
    ctx.restore();
  },
};
Chart.register(contextPlugin);

function chartOptions(): any {
  return { responsive: true, maintainAspectRatio: false, animation: false, interaction: { intersect: false, mode: 'index' }, color: css('--muted'), plugins: { legend: { display: false }, tooltip: { backgroundColor: '#15343c', titleFont: { family: 'DM Sans', size: 12 }, bodyFont: { family: 'DM Sans', size: 11 }, padding: 12, cornerRadius: 6, callbacks: { label: (ctx: any) => `${ctx.dataset.label}: ${fmt(ctx.parsed.y, ' °C')}` } } }, scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: css('--muted'), font: { family: 'DM Sans', size: 12 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 14 } }, y: { border: { display: false }, grid: { color: css('--grid'), drawTicks: false }, ticks: { color: css('--muted'), font: { family: 'DM Sans', size: 12 }, padding: 9, callback: (v: number) => fmt(v, '°') }, suggestedMin: -5, suggestedMax: 10 } } };
}
function makeChart(id: string, config: any) {
  charts.get(id)?.destroy();
  const chart = new Chart($(id) as HTMLCanvasElement, config); charts.set(id, chart);
}
function renderDaily() {
  const dates = displayDates(), ds = dates.map(dayFor), opts = chartOptions();
  opts.onClick = (_event: unknown, elements: any[]) => { if (elements.length) openDay(dates[elements[0].index]); };
  opts.plugins.tooltip.callbacks.title = (items: any[]) => { const i = items[0].dataIndex; const d = ds[i]; return `${dateLabel(dates[i], true)} · ${kindName(d?.kind || (dates[i] < today ? 'observation' : 'forecast'))}${d && !d.coverage.complete ? ' · Neúplné období' : ''}`; };
  opts.plugins.tooltip.callbacks.afterBody = (items: any[]) => { const d = ds[items[0].dataIndex]; return d ? `${data.sources.find(s => s.id === d.sourceId)?.name}\nDen: ${d.coverage.temperature_hours}/${d.coverage.expected_hours} h · noc: ${d.coverage.night_hours}/${d.coverage.night_expected_hours} h` : 'Data nejsou dostupná'; };
  makeChart('daily-chart', { type: 'bar', data: { labels: dates.map((d: string, i: number) => `${d === today && !isSnapshot ? 'Dnes' : dateLabel(d)}${ds[i] && !ds[i]!.coverage.complete ? '*' : ''}`), datasets: [['day_max', '#d76647'], ['day_min', '#dfa347'], ['night_min', '#4e82bd']].map(([key, color]) => ({ label: names[key], data: ds.map(d => metricValue(d, key)), backgroundColor: dates.map((d: string) => color + (d >= today ? '9e' : 'e8')), borderColor: color, borderWidth: 0, borderRadius: 2, categoryPercentage: .72, barPercentage: .88 })) }, options: opts });
  $('date-range').textContent = `${dateLabel(dates[0])} – ${dateLabel(dates.at(-1)!)} ${today.slice(0, 4)}`;
}
function hourlyBounds() {
  if (selectedDay) { const following = addDays(selectedDay, 1); let end = localMidnight(following); while (localParts(end).date === following && localParts(end).hour < settings.day_start) end += HOUR; return [localMidnight(selectedDay), end]; }
  if (range === 1) { const start = period === 'history' ? anchorNow() - DAY : anchorNow(); return [start, start + DAY]; }
  if (range === 28) return [localMidnight(addDays(today, -14)), localMidnight(addDays(today, 14))];
  if (period === 'history') return [localMidnight(addDays(today, -range)), localMidnight(today)];
  if (period === 'forecast' || range === 1) return [localMidnight(today), localMidnight(addDays(today, range))];
  return [localMidnight(addDays(today, -1)), localMidnight(addDays(today, range - 1))];
}
function renderHourly() {
  const [start, end] = hourlyBounds(), opts = chartOptions();
  opts.scales.x = { type: 'linear', min: start, max: end, grid: { display: false }, border: { display: false }, ticks: { color: css('--muted'), font: { family: 'DM Sans', size: 12 }, maxTicksLimit: range === 1 || selectedDay ? 8 : 10, callback: (t: number) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric', ...(end - start < 3 * DAY ? { hour: '2-digit' as const } : {}) }).format(t) } };
  opts.interaction = { mode: 'nearest', axis: 'x', intersect: false };
  opts.plugins.tooltip.callbacks.title = (items: any[]) => timeLabel(items[0].parsed.x);
  opts.plugins.zoom = { limits: { x: { min: start, max: end, minRange: 6 * HOUR } }, pan: { enabled: true, mode: 'x', modifierKey: 'shift' }, zoom: { wheel: { enabled: true, modifierKey: 'ctrl' }, pinch: { enabled: true }, mode: 'x' } };
  const datasets: any[] = [];
  const sources = shownSources();
  const slots = new Map<number, number[]>();
  for (const s of sources) for (const r of s.records) { const t = Date.parse(r.time); if (r.kind === 'forecast' && present(r.temperature) && t >= start && t <= end) { if (!slots.has(t)) slots.set(t, []); slots.get(t)!.push(r.temperature!); } }
  const envelopeTimes = []; for (let t = Math.floor(start / HOUR) * HOUR; t <= end; t += HOUR) envelopeTimes.push(t);
  if (sources.filter(isForecast).length >= 2) {
    datasets.push({ label: 'Minimum modelů', data: envelopeTimes.map(x => ({ x, y: (slots.get(x)?.length || 0) >= 2 ? Math.min(...slots.get(x)!) : null })), borderWidth: 0, pointRadius: 0, backgroundColor: 'rgba(115,145,151,.10)', fill: false, spanGaps: false });
    datasets.push({ label: 'Rozpětí modelů', data: envelopeTimes.map(x => ({ x, y: (slots.get(x)?.length || 0) >= 2 ? Math.max(...slots.get(x)!) : null })), borderWidth: 0, pointRadius: 0, backgroundColor: 'rgba(115,145,151,.13)', fill: '-1', spanGaps: false });
  }
  for (const s of sources) {
    for (const kind of [...new Set(s.records.map(r => r.kind))]) {
      const map = new Map(s.records.filter(r => r.kind === kind).map(r => [Date.parse(r.time), r.temperature]));
      const points = [];
      for (let t = Math.floor(start / HOUR) * HOUR; t <= end; t += HOUR) points.push({ x: t, y: map.get(t) ?? null });
      datasets.push({ label: `${s.name} · ${kindName(kind)}`, data: points, borderColor: s.color, backgroundColor: s.color, borderWidth: kind === 'observation' ? 2.5 : 1.8, borderDash: kind === 'observation' ? [] : kind === 'reanalysis' ? [2, 3] : [6, 3], pointRadius: s.id === 'met' ? 1.6 : 0, pointHitRadius: 8, spanGaps: false, tension: 0 });
    }
  }
  makeChart('hourly-chart', { type: 'line', data: { datasets }, options: opts });
  $('hourly-subtitle').textContent = selectedDay ? `${dateLabel(selectedDay, true)} včetně navazující noci do ${settings.day_start}:00. Chybějící hodiny zůstávají prázdné.` : 'Měření plnou čarou · modelová historie tečkovaně · předpovědi přerušovaně.';
  $('day-detail').hidden = !selectedDay;
  if (selectedDay) { const d = dayFor(selectedDay); $('day-detail').textContent = d ? `${dateLabel(selectedDay, true)} · ${data.sources.find(s => s.id === d.sourceId)?.name} · ${kindName(d.kind)} · Denní maximum ${fmt(d.day_max, ' °C')} · Noční minimum ${fmt(d.night_min, ' °C')} · ${d.coverage.temperature_hours}/${d.coverage.expected_hours} h dne a ${d.coverage.night_hours}/${d.coverage.night_expected_hours} h noci.` : 'Pro vybraný zdroj nejsou tento den dostupná data.'; }
}
function renderComparisons() {
  for (const mode of ['history', 'forecast']) {
    const dates = datesFrom(addDays(today, mode === 'history' ? -14 : 0), 14), metric = $<HTMLSelectElement>(`${mode}-metric`).value;
    const sources = data.sources.filter(s => mode === 'forecast' ? isForecast(s) : s.records.some(r => ['observation', 'reanalysis', 'archived_forecast'].includes(r.kind)));
    const opts = chartOptions(); opts.plugins.legend = { display: true, position: 'bottom', labels: { color: css('--muted'), usePointStyle: true, boxWidth: 6, font: { family: 'DM Sans', size: 9 }, padding: 12 } };
    opts.plugins.tooltip.callbacks.title = (items: any[]) => dateLabel(dates[items[0].dataIndex], true);
    opts.plugins.tooltip.callbacks.afterLabel = (ctx: any) => { const d = getDay(sources[ctx.datasetIndex], dates[ctx.dataIndex]); return d ? kindName(d.kind) + (d.coverage.complete ? '' : ' · Neúplné období') : '';  };
    makeChart(`${mode}-chart`, { type: 'line', data: { labels: dates.map((d: string) => dateLabel(d)), datasets: sources.map(s => ({ label: s.name, data: dates.map((d: string) => metricValue(getDay(s, d), metric)), borderColor: s.color, backgroundColor: s.color, borderDash: mode === 'history' && s.id === 'chmi' ? [] : [4, 3], borderWidth: 1.7, pointRadius: 2, tension: 0, spanGaps: false })) }, options: opts });
    if (mode === 'forecast') $('forecast-counts').textContent = `Dostupné modely po dnech: ${dates.map((d: string) => `${dateLabel(d)}: ${sources.filter(s => present(metricValue(getDay(s, d), metric))).length}`).join(' · ')}`;
  }
  const ref = reference();
  $('deviation').innerHTML = `<span>Odchylka teploty na společných hodinách vůči ČHMÚ · stanice a modelový bod se liší.</span>` + (ref ? data.sources.filter(s => s.records.some(r => ['reanalysis', 'archived_forecast'].includes(r.kind))).map(s => { const e = comparableErrors(s.records.filter(r => localParts(r.time).date >= addDays(today, -14) && localParts(r.time).date < today), ref.records); return `<div><span>${esc(s.name)}</span><strong>MAE ${fmt(e.mae, ' °C')} · max. ${fmt(e.maximum, ' °C')} · ${e.count} h</strong></div>`; }).join('') : '<p>Referenční měření není dostupné.</p>');
}
function renderExtra() {
  const metric = $<HTMLSelectElement>('extra-metric').value, dates = displayDates(), ds = dates.map(dayFor), opts = chartOptions();
  const unit = metric === 'precipitation' ? ' mm' : metric === 'soil_temperature' ? ' °C' : ' h';
  opts.scales.y.suggestedMin = metric === 'soil_temperature' ? undefined : 0; opts.scales.y.suggestedMax = undefined; opts.scales.y.ticks.callback = (v: number) => fmt(v, unit);
  opts.plugins.tooltip.callbacks.label = (ctx: any) => `${names[metric]}: ${fmt(ctx.parsed.y, unit)}${metric === 'soil_temperature' ? ` · hloubka ${ds[ctx.dataIndex]?.soil_depth || 'neuvedena'}` : ''}`;
  opts.plugins.tooltip.callbacks.afterBody = (items: any[]) => { const d = ds[items[0].dataIndex]; return d && !d.coverage.complete ? 'Neúplné období · součet pouze z dostupných hodin.' : ''; };
  makeChart('extra-chart', { type: metric === 'soil_temperature' ? 'line' : 'bar', data: { labels: dates.map((d: string) => dateLabel(d)), datasets: [{ label: names[metric], data: ds.map(d => metricValue(d, metric)), backgroundColor: dates.map((d: string) => d >= today ? '#68a49aa0' : '#36897dcf'), borderColor: '#36897d', borderWidth: metric === 'soil_temperature' ? 2 : 0, borderRadius: 2, pointRadius: 2, spanGaps: false }] }, options: opts });
  $('extra-description').textContent = metric === 'soil_temperature' ? 'Hloubka a původ teploty se liší; viz tooltip a tabulka.' : `Zdroj podle denního grafu. ${metric === 'precipitation' ? 'Neúplné denní úhrny nezobrazujeme.' : `Hranice ${metric === 'cold_hours' ? settings.cold_threshold : settings.frost_threshold} °C; při neúplnosti pouze dostupné intervaly.`}`;
}
function renderTable() {
  const rs = rows(), visible = allRows ? rs : rs.slice(0, 24);
  $('table-body').innerHTML = visible.map(d => { const s = data.sources.find(s => s.id === d.sourceId)!; return `<tr><td><strong>${esc(dateLabel(d.date, true))}</strong><small>${esc(s.name)}</small></td><td><span class="kind-badge ${d.kind === 'forecast' ? 'forecast' : ''}">${esc(kindName(d.kind))}</span></td>${['maximum', 'minimum', 'day_max', 'day_min', 'night_min', 'mean'].map(k => `<td class="${Number(metricValue(d, k)) < 0 ? 'temperature-negative' : ''}">${fmt(metricValue(d, k), '°')}</td>`).join('')}<td>${fmt(d.frost_hours, ' h')}</td><td>${fmt(d.cold_hours, ' h')}</td><td>${fmt(d.longest_frost_hours, ' h')}</td><td>${fmt(metricValue(d, 'precipitation'), ' mm')}</td><td>${fmt(d.soil_temperature, '°')} / ${esc(d.soil_depth || '—')}</td><td class="${d.coverage.complete ? '' : 'incomplete'}">${d.coverage.temperature_hours}/${d.coverage.expected_hours} h · ${d.coverage.night_hours}/${d.coverage.night_expected_hours} h${d.coverage.complete ? '' : ' *'}</td></tr>`; }).join('');
  $('row-count').textContent = `${visible.length} z ${rs.length} řádků · chybějící hodnota = —`;
  $('more-rows').hidden = rs.length <= 24; $('more-rows').textContent = allRows ? 'Zobrazit méně' : 'Zobrazit všechny řádky';
}
function renderSummary() {
  const obs = reference(), last = [...(obs?.records || [])].filter(r => present(r.temperature) && Date.parse(r.time) <= anchorNow()).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0];
  const f = forecastBase(), future = f?.records.filter(r => r.kind === 'forecast' && Date.parse(r.time) >= anchorNow() && localParts(r.time).date < addDays(today, 7)) || [];
  const nights = f?.daily.filter(d => d.kind === 'forecast' && d.date >= today && d.date < addDays(today, 7) && present(d.night_min)) || [];
  const min7 = future.filter(r => present(r.temperature)).map(r => r.temperature!);
  const hourlyFuture = future.filter(r => r.interval_hours === 1 && present(r.temperature));
  const frost = hourlyFuture.filter(r => r.temperature! < settings.frost_threshold).length;
  const freezingNights = nights.filter(d => present(d.night_min) && d.night_min! < settings.frost_threshold).length;
  const upcoming = getDay(f, today), night = upcoming?.night_min;
  const currentHour = Math.floor(anchorNow() / HOUR) * HOUR;
  const modelTemps = data.sources.filter(isForecast).map(s => s.records.find(r => Date.parse(r.time) === currentHour && r.kind === 'forecast')?.temperature).filter((t): t is number => present(t));
  const spread = modelTemps.length >= 2 ? Math.max(...modelTemps) - Math.min(...modelTemps) : null;
  const fName = esc(f?.name || 'Předpověď nedostupná');
  const cards = [
    ['Naměřená teplota', fmt(last?.temperature), '°C', `${esc(obs?.name || 'ČHMÚ')}<br>${last ? esc(timeLabel(last.time)) : 'Měření není dostupné'}`, '⌁', ''],
    [isSnapshot ? `Noční minimum ${dateLabel(today)}` : 'Dnešní noční minimum', fmt(night), '°C', `${fName}<br>${upcoming?.coverage.night_hours === upcoming?.coverage.night_expected_hours ? 'Celá noc' : 'Neúplná noc'} · ${settings.night_start}–${settings.day_start} h`, '☾', 'cold'],
    ['Nejnižší teplota za 7 dnů', min7.length ? fmt(Math.min(...min7)) : '—', '°C', `${fName}<br>Minimum dostupných hodin`, '↓', 'cold'],
    ['Mrazivé noci za 7 dnů', nights.length ? String(freezingNights) : '—', 'nocí', `${fName}<br>Z ${nights.length} nocí · ${nights.filter(d => d.coverage.night_hours === d.coverage.night_expected_hours).length} úplných`, '❄', 'alert'],
    ['Hodiny mrazu za 7 dnů', hourlyFuture.length ? fmt(frost) : '—', 'h', `${fName}<br>Z ${hourlyFuture.length} dostupných hodin pod ${fmt(settings.frost_threshold, ' °C')}`, '◷', 'alert'],
    [isSnapshot ? 'Rozpětí modelů v době dat' : 'Rozpětí aktuálních modelů', fmt(spread), '°C', `${modelTemps.length} dostupných modelů<br>${esc(timeLabel(currentHour))}`, '≋', ''],
  ];
  $('summary').innerHTML = cards.map(([label, value, unit, detail, mark, cls]) => `<article class="stat-card ${cls}"><span class="stat-mark" aria-hidden="true">${mark}</span><div class="stat-label">${label}</div><div class="stat-value">${value}<span class="stat-unit">${unit}</span></div><div class="stat-detail">${detail}</div></article>`).join('');
  $('frost-notice').hidden = freezingNights === 0;
  $('frost-title').textContent = `Výhled obsahuje ${freezingNights} nocí pod ${fmt(settings.frost_threshold, ' °C')} během sedmi dnů ${isSnapshot ? 'od data snímku' : 'od dnešního dne'}.`;
}
function renderSources() {
  $('source-status').innerHTML = data.sources.map(s => `<span class="source-pill" title="${esc(s.last_success ? `Získáno ${timeLabel(s.last_success)}` : s.error)}"><i class="status-dot ${s.status === 'ok' ? '' : s.records.length ? 'warning' : 'error'}"></i>${esc(s.name)}</span>`).join('');
  $('source-details').innerHTML = data.sources.map(s => `<article class="source-detail"><h3><span class="swatch" style="--swatch:${esc(s.color)}"></span> ${esc(s.name)}</h3><div>${esc(s.model)}</div><div>Získáno: ${s.last_success ? esc(timeLabel(s.last_success)) : 'nedostupné'}</div>${s.station ? `<div>Stanice ${esc(s.station.name)} · ${fmt(s.station.distance_km)} km · ${s.station.elevation} m n. m.</div>` : ''}<div>${esc(s.native_resolution || '')}</div>${s.error ? `<p class="source-error">${esc(s.error)}</p>` : ''}${s.warnings?.map(w => `<p>${esc(w)}</p>`).join('') || ''}<p>${esc(s.attribution)}</p><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">Dokumentace zdroje ↗</a></article>`).join('');
}
function renderAll() {
  $('day-label').textContent = `${settings.day_start}–${settings.night_start} h`;
  $('night-label').textContent = `${settings.night_start}–${settings.day_start} h`;
  $('frost-column').textContent = `Pod ${fmt(settings.frost_threshold, ' °C')}`;
  $('cold-column').textContent = `Pod ${fmt(settings.cold_threshold, ' °C')}`;
  $<HTMLSelectElement>('extra-metric').querySelector<HTMLOptionElement>('option[value="frost_hours"]')!.textContent = `Počet hodin pod ${fmt(settings.frost_threshold, ' °C')}`;
  $<HTMLSelectElement>('extra-metric').querySelector<HTMLOptionElement>('option[value="cold_hours"]')!.textContent = `Počet hodin pod ${fmt(settings.cold_threshold, ' °C')}`;
  $('print-method').textContent = `Metodika: den ${settings.day_start}:00–${settings.night_start}:00; noc ${settings.night_start}:00–${settings.day_start}:00 následujícího dne patří datu začátku noci. Hranice ${settings.frost_threshold} °C a ${settings.cold_threshold} °C jsou orientační. Měření: ČHMÚ Poděbrady; reanalýza a předpovědi jsou modelové výpočty. Hvězdička značí neúplné období. Neúplný úhrn srážek se nezobrazuje. Rozpětí modelů není interval spolehlivosti. Časové pásmo Europe/Prague. Data zpracována ${timeLabel(data.generated_at)}.`;
  renderSummary(); renderDaily(); renderHourly(); renderComparisons(); renderExtra(); renderTable();
}
function openDay(date: string) { if (!date) return; selectedDay = date; $<HTMLInputElement>('selected-day').value = date; renderHourly(); $('hodinovy').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function buttonState(id: string, key: string, value: string) { $(id).querySelectorAll<HTMLButtonElement>('button').forEach(b => { const active = b.dataset[key] === value; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); }); }
function reset() { period = 'all'; provider = 'reference'; range = 7; selectedDay = null; $<HTMLSelectElement>('provider').value = 'reference'; $<HTMLInputElement>('selected-day').value = today; buttonState('period-control', 'period', period); buttonState('range-control', 'range', '7'); visibleSources.clear(); data.sources.forEach(s => visibleSources.add(s.id)); $('source-toggles').querySelectorAll<HTMLInputElement>('input').forEach(i => i.checked = true); renderAll(); }

async function init() {
  try {
    if (embeddedWeather) {
      data = JSON.parse(embeddedWeather.textContent || '{}');
    } else {
      const response = await fetch(`${$('prehled').dataset.base}data/dashboard.json`, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Soubor dat není dostupný (HTTP ${response.status}).`);
      data = await response.json();
    }
    if (!data.sources?.length) throw new Error('Zatím nejsou uložená meteorologická data. Spusťte kolektor podle README.');
    settings = { ...data.settings }; today = localParts(anchorNow()).date;
    $('updated-at').textContent = `${timeLabel(data.generated_at)} · Europe/Prague`;
    $('print-timestamp').textContent = `Zpracováno ${timeLabel(data.generated_at)} · Europe/Prague`;
    const age = (Date.now() - Date.parse(data.generated_at)) / HOUR;
    if (isSnapshot) {
      const snapshotDate = new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Prague' }).format(new Date(data.generated_at));
      $('freshness').hidden = false;
      $('freshness').textContent = `Sdílený snímek · Data zpracována ${snapshotDate} (Europe/Prague). Grafy a souhrny se vztahují k tomuto okamžiku. Soubor funguje offline a automaticky se neaktualizuje.`;
      const label = document.querySelector('.local-label');
      if (label) label.innerHTML = 'SDÍLENÝ SNÍMEK <span>HTML</span>';
      $('updated-at').textContent = snapshotDate;
    } else if (age > 2) { $('freshness').hidden = false; $('freshness').textContent = `Data byla zpracována před ${fmt(age)} hodinami. Zobrazen je poslední dostupný stav. Pro aktualizaci spusťte kolektor; lokální dashboard sám sběr nespouští.`; }
    if (data.sources.some(s => s.records.length)) {
      const latest = reference()?.records.filter(r => present(r.temperature)).at(-1);
      if (latest && anchorNow() - Date.parse(latest.time) > 3 * HOUR) { $('freshness').hidden = false; $('freshness').textContent += ` Poslední měření ČHMÚ pochází z ${timeLabel(latest.time)}; aktuální hodnota může chybět.`; }
    }
    const select = $<HTMLSelectElement>('provider');
    for (const s of data.sources) { const option = new Option(s.name + (s.records.length ? '' : ' · nedostupné'), s.id); select.add(option); visibleSources.add(s.id); }
    $('source-toggles').innerHTML = data.sources.map(s => `<label class="source-toggle" style="--source-color:${esc(s.color)}"><input type="checkbox" value="${esc(s.id)}" checked aria-label="Zobrazit ${esc(s.name)}"/>${esc(s.name)}</label>`).join('');
    $('source-toggles').addEventListener('change', event => { const input = event.target as HTMLInputElement; input.checked ? visibleSources.add(input.value) : visibleSources.delete(input.value); renderHourly(); });
    select.addEventListener('change', () => { provider = select.value; selectedDay = null; renderAll(); });
    $('period-control').addEventListener('click', event => { const value = (event.target as HTMLElement).closest('button')?.dataset.period; if (!value) return; period = value; selectedDay = null; buttonState('period-control', 'period', value); renderAll(); });
    $('range-control').addEventListener('click', event => { const value = (event.target as HTMLElement).closest('button')?.dataset.range; if (!value) return; range = Number(value); selectedDay = null; buttonState('range-control', 'range', value); renderHourly(); });
    $<HTMLInputElement>('selected-day').value = today;
    $('open-day').addEventListener('click', () => openDay($<HTMLInputElement>('selected-day').value));
    $('reset').addEventListener('click', reset); $('reset-zoom').addEventListener('click', () => charts.get('hourly-chart')?.resetZoom());
    $('history-metric').addEventListener('change', renderComparisons); $('forecast-metric').addEventListener('change', renderComparisons); $('extra-metric').addEventListener('change', renderExtra);
    $('more-rows').addEventListener('click', () => { allRows = !allRows; renderTable(); });
    $('export').addEventListener('click', () => { const blob = new Blob([csv(rows(), data.sources, settings, data.generated_at)], { type: 'text/csv;charset=utf-8;' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `cilec-pocasi-${today}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
    $('print').addEventListener('click', () => { allRows = true; renderTable(); document.querySelectorAll<HTMLDetailsElement>('details.supplementary').forEach(d => d.open = true); window.print(); });
    for (const [id, key] of [['day-start', 'day_start'], ['night-start', 'night_start'], ['frost-threshold', 'frost_threshold'], ['cold-threshold', 'cold_threshold']]) $<HTMLInputElement>(id).value = String(settings[key as keyof Settings]);
    $('settings-form').addEventListener('submit', event => { event.preventDefault(); const ds = Number($<HTMLInputElement>('day-start').value), ns = Number($<HTMLInputElement>('night-start').value); if (ds >= ns) { $<HTMLInputElement>('night-start').setCustomValidity('Začátek noci musí být po začátku dne.'); $<HTMLInputElement>('night-start').reportValidity(); return; } settings = { day_start: ds, night_start: ns, frost_threshold: Number($<HTMLInputElement>('frost-threshold').value), cold_threshold: Number($<HTMLInputElement>('cold-threshold').value) }; data.sources.forEach(s => s.daily = aggregate(s.records, settings)); $('day-label').textContent = `${ds}–${ns} h`; $('night-label').textContent = `${ns}–${ds} h`; renderAll(); });
    $('night-start').addEventListener('input', () => $<HTMLInputElement>('night-start').setCustomValidity(''));
    $('day-start').addEventListener('input', () => $<HTMLInputElement>('night-start').setCustomValidity(''));
    renderSources(); renderAll();
    // Refresh a precomputed static artifact; collection remains in Python/Actions.
    if (!isSnapshot) setInterval(async () => { try { const r = await fetch(`${$('prehled').dataset.base}data/dashboard.json`, { cache: 'no-cache' }); if (r.ok) { const next = await r.json(); if (next.generated_at !== data.generated_at) window.location.reload(); } } catch { /* retain visible snapshot */ } }, 5 * 60 * 1000);
  } catch (error) { $('load-error').hidden = false; $('load-error').textContent = `Dashboard nemohl načíst data: ${(error as Error).message}`; $('updated-at').textContent = 'Data nejsou dostupná'; }
}
$('theme-toggle').addEventListener('click', () => { const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme; try { localStorage.setItem('cilec-theme', theme); } catch { /* private storage */ } if (data) renderAll(); });
window.addEventListener('beforeprint', () => { allRows = true; if (data) { renderTable(); charts.forEach(c => c.resize()); } });
window.addEventListener('afterprint', () => charts.forEach(c => c.resize()));
init();
