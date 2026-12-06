import Chart from 'chart.js/auto';
import type { ChartType, Scale, TooltipModel } from 'chart.js';
import { dailyTemperatureBounds } from './chart-bounds.mjs';
import { sourceTransitions } from './chart-transitions.mjs';
import {forecastOptions,normalizeFilters,mainRows,historicalDay} from './filters.mjs';
import { buildModelAverage } from './average.mjs';
import zoomPlugin from 'chartjs-plugin-zoom';
import { HOUR, DAY, localParts, localMidnight, addDays, datesFrom, kindName, present, aggregate, comparableErrors, csv, frostEvents } from './weather.mjs';
import { buildConsensus, datasetMode, sourceHealth, sevenDayOverview } from './consensus.mjs';

type Kind = 'observation' | 'reanalysis' | 'forecast' | 'archived_forecast';
type RecordPoint = { time: string; temperature: number | null; precipitation: number | null; soil_temperature: number | null; soil_depth: string | null; kind: Kind; interval_hours: number; acquired_at: string; issued_at: string | null; minimum?: number | null; maximum?: number | null; median?: number | null; model_count?: number; spread?: number | null };
type MetricRange = { minimum: number | null; maximum: number | null; median: number | null; spread: number | null; count: number };
type Daily = { date: string; kind: Kind; maximum: number | null; minimum: number | null; day_max: number | null; day_min: number | null; night_min: number | null; mean: number | null; frost_hours: number | null; cold_hours: number | null; longest_frost_hours: number | null; precipitation: number | null; soil_temperature: number | null; soil_depth: string | null; sourceId?: string; model_count?: number; metric_ranges?: Record<string, MetricRange>; metric_counts?: Record<string, number>; coverage: { expected_hours: number; temperature_hours: number; night_expected_hours: number; night_hours: number; precipitation_hours?: number; day_expected_hours?: number; day_hours?: number; complete: boolean } };
type FrostEvent = { id: string; source_id: string; kind: Kind; start: string; end: string; duration_hours: number | null; minimum: number; mean: number; resolution_minutes: number; ongoing: boolean; status: string; coverage: { complete: boolean; boundary_start?: string; boundary_end?: string; gaps?: unknown } };
type Source = { id: string; name: string; provider: string; model: string; color: string; status: string; last_success: string | null; error: string | null; url: string; attribution: string; mode?: string; model_family?: string; detail_records?: RecordPoint[]; frost_events?: FrostEvent[]; health?: { state: string; age_hours?: number | null; max_age_hours?: number; last_observation_at?: string | null; stale?: boolean }; excluded_sources?: {id:string;name:string;reason:string}[]; native_resolution?: string; warnings?: string[]; station?: { name: string; distance_km: number; elevation: number }; records: RecordPoint[]; daily: Daily[] };
type Settings = { day_start: number; night_start: number; frost_threshold: number; cold_threshold: number; freshness_hours?: Record<string, number> };
type Dashboard = { mode?: 'production' | 'demo'; generated_at: string; timezone: string; location: { name: string }; settings: Settings; period?: { today: string }; sources: Source[] };

Chart.register(zoomPlugin);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const scrollableCharts = matchMedia('screen and (max-width: 960px)');
const number = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 });
const fmt = (v: unknown, suffix = '') => typeof v === 'number' && Number.isFinite(v) ? number.format(v) + suffix : '—';
const duration = (v: unknown) => { if (typeof v !== 'number' || !Number.isFinite(v)) return '—'; const m = Math.round(v * 60); return m % 60 ? `${Math.floor(m / 60) ? `${Math.floor(m / 60)} h ` : ''}${m % 60} min` : `${m / 60} h`; };
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const dateLabel = (d: string, weekday = false) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', ...(weekday ? { weekday: 'short' as const } : {}), timeZone: 'Europe/Prague' }).format(new Date(`${d}T12:00Z`));
const timeLabel = (d: string | number) => new Intl.DateTimeFormat('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague' }).format(new Date(d));
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const names: { [key: string]: string } = { day_max: 'Denní maximum', day_min: 'Denní minimum', night_min: 'Noční minimum', mean: 'Průměr', frost_hours: 'Hodiny pod hranicí mrazu', cold_hours: 'Hodiny pod hranicí chladu', longest_frost_hours: 'Nejdelší souvislý mráz', precipitation: 'Srážky', soil_temperature: 'Teplota půdy' };
let data: Dashboard, today: string, settings: Settings, consensus: Source, average: Source;
let mode: 'production' | 'demo' = 'production';
let weekProvider = 'average';
let period = 'all', provider = 'average', range = 7, selectedDay: string | null = null, allRows = false;
const visibleSources = new Set<string>();
const charts = new Map<string, Chart>();
const embeddedWeather = document.getElementById('embedded-weather');
const isSnapshot = embeddedWeather !== null;
const anchorNow = () => (isSnapshot || mode === 'demo') && data ? Date.parse(data.generated_at) : Date.now();
const allSources = () => [...data.sources, consensus, average].filter(Boolean);
const selectedForecast = () => provider === 'average' ? average : provider === 'consensus' ? consensus : forecastBase();
const health = (s: Source) => sourceHealth(s, anchorNow(), settings.freshness_hours || {});
const healthLabel = (s: Source) => ({current:'Aktuální',stale:'Zastaralá',incomplete:'Neúplná',unavailable:'Nedostupná'}[health(s).state as string] || 'Neznámý stav');
const fineRecords = (s: Source) => s.detail_records?.length ? s.detail_records : s.records;
const completeHours = (available: number | undefined, expected: number | undefined) => typeof available === 'number' && typeof expected === 'number' && Math.abs(available - expected) < .001;
let historyId='era5';
const reference = () => data.sources.find(s => s.id === historyId);
const measuredReference = () => data.sources.find(s=>s.id==='chmi');
const forecastBase = () => data.sources.find(s => s.id === provider);
const isForecast = (s: Source) => s.records.some(r => r.kind === 'forecast');
const allDates = () => datesFrom(addDays(today, -14), 28);
const displayDates = () => allDates().filter((d: string) => period === 'all' || (period === 'history' ? d < today : d >= today));
const getDay = (s: Source | undefined, date: string) => {
  const kinds = date >= today ? ['forecast', 'observation', 'reanalysis', 'archived_forecast'] : ['observation', 'reanalysis', 'archived_forecast'];
  for (const kind of kinds) { const d = s?.daily.find(d => d.date === date && d.kind === kind); if (d) return d; }
  return undefined;
};
const dayFor = (date: string): Daily | undefined => {
  if (date < today) return historicalDay(data.sources,date,historyId) as Daily | undefined;
  const s = date < today ? reference() : selectedForecast();
  const d = getDay(s, date); return d ? { ...d, sourceId: s!.id } : undefined;
};
const shownSources = () => allSources().filter(s => s.id===reference()?.id || historyId==='era5' && s.id==='chmi' || s.id===selectedForecast()?.id || visibleSources.has(s.id));
const rows = () => mainRows(data.sources,average,{provider},displayDates(),historyId) as Daily[];
const metricValue = (d: Daily | undefined, key: string) => {
  if (!d || (key === 'precipitation' && d.coverage.precipitation_hours !== d.coverage.expected_hours)) return null;
  return (d as unknown as { [key: string]: number | null })[key] ?? null;
};

// Draw unambiguous night shading and the historical/forecast boundary in UTC coordinates.
const contextPlugin = {
  id: 'weatherContext',
  afterDatasetsDraw(chart:Chart){
    if(chart.canvas.id!=='daily-chart'||provider!=='average'||!$<HTMLInputElement>('show-range').checked)return;
    const ctx=chart.ctx;ctx.save();ctx.beginPath();ctx.rect(chart.chartArea.left,chart.chartArea.top,chart.chartArea.width,chart.chartArea.height);ctx.clip();ctx.strokeStyle='#496871';ctx.lineWidth=1.3;
    displayDates().forEach((date:string,i:number)=>{if(date<today)return;const d=average.daily.find(d=>d.date===date);['day_max','day_min','night_min'].forEach((metric,j)=>{const r=d?.metric_ranges?.[metric];if(!r||r.count<2||r.minimum===null||r.maximum===null)return;const bar=chart.getDatasetMeta(j).data[i];if(!bar)return;const x=bar.x,a=chart.scales.y.getPixelForValue(r.minimum),b=chart.scales.y.getPixelForValue(r.maximum);ctx.beginPath();ctx.moveTo(x,a);ctx.lineTo(x,b);ctx.moveTo(x-3,a);ctx.lineTo(x+3,a);ctx.moveTo(x-3,b);ctx.lineTo(x+3,b);ctx.stroke();});});ctx.restore();
  },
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
      if ($<HTMLInputElement>('show-frost').checked) {
        const eventSources = provider === 'reference' ? [reference(), forecastBase()].filter(Boolean) as Source[] : provider === 'consensus' ? [consensus] : shownSources();
        eventSources.slice(0, 7).forEach(source => {
          for (const event of source.frost_events || []) {
            const a = Math.max(left, x.getPixelForValue(Date.parse(event.start))), b = Math.min(right, x.getPixelForValue(Date.parse(event.end)));
            if (b <= a) continue;
            ctx.fillStyle = source.color + '78'; ctx.fillRect(a, bottom - 5, b - a, 3);
          }
        });
      }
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
      const thresholds = [...new Set([settings.frost_threshold,settings.cold_threshold,0])];
      for (const value of thresholds) {
        const zero = value === 0;
        const color = zero ? css('--text') : value === settings.frost_threshold ? '#7b9db6' : '#b6a170';
        const y = scales.y.getPixelForValue(value);
        ctx.strokeStyle = color; ctx.setLineDash(zero ? [] : [4, 4]); ctx.lineWidth = zero ? 2.5 : 1; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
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
function hideChartTooltip() {
  const popup = $('chart-tooltip');
  if (popup.hidden) return;
  popup.hidden = true;
  for (const id of ['daily-chart', 'hourly-chart']) {
    const tooltip = charts.get(id)?.tooltip;
    if (tooltip?.getActiveElements().length) tooltip.setActiveElements([], { x: 0, y: 0 });
  }
}

function showChartTooltip({ chart, tooltip }: { chart: Chart; tooltip: TooltipModel<ChartType> }) {
  if (!tooltip.opacity) {
    hideChartTooltip();
    return;
  }
  const popup = $('chart-tooltip');
  const title = document.createElement('strong');
  title.textContent = tooltip.title.join('\n');
  const body = document.createElement('div');
  body.textContent = [
    ...tooltip.beforeBody,
    ...tooltip.body.flatMap(row => [...row.before, ...row.lines, ...row.after]),
    ...tooltip.afterBody,
    ...tooltip.footer,
  ].join('\n');
  popup.replaceChildren(title, body);
  popup.hidden = false;

  const margin = 8;
  const bounds = chart.canvas.getBoundingClientRect();
  const scrollport = chart.canvas.closest('.chart-scroll')!.getBoundingClientRect();
  const anchorX = Math.max(scrollport.left, Math.min(scrollport.right, bounds.left + tooltip.caretX));
  const anchorY = bounds.top + tooltip.caretY;
  const width = document.documentElement.clientWidth;
  const height = document.documentElement.clientHeight;
  const above = anchorY - popup.offsetHeight - margin;
  const top = above >= margin ? above : anchorY + margin;
  popup.style.left = `${Math.max(margin, Math.min(anchorX - popup.offsetWidth / 2, width - popup.offsetWidth - margin))}px`;
  popup.style.top = `${Math.max(margin, Math.min(top, height - popup.offsetHeight - margin))}px`;
}

function makeChart(id: string, config: any) {
  if (scrollableCharts.matches && (id === 'daily-chart' || id === 'hourly-chart')) {
    // Touch browsers can emit mouseout immediately after a tap.
    config.options.events = ['click'];
    Object.assign(config.options.plugins.tooltip, { enabled: false, external: showChartTooltip });
  }
  charts.get(id)?.destroy();
  const chart = new Chart($(id) as HTMLCanvasElement, config); charts.set(id, chart);
}
function renderDaily() {
  const dates = displayDates(), ds = dates.map(dayFor), opts = chartOptions();
  // Give each date and temperature enough width without skipping labels.
  $('daily-chart').parentElement?.style.setProperty('--daily-min-width', `${dates.length * 58 + 56}px`);
  opts.scales.x.ticks.autoSkip = false;
  opts.events = ['click', 'mouseout'];
  opts.interaction.intersect = true;
  const showRanges = provider === 'average' && $<HTMLInputElement>('show-range').checked;
  // Use exactly the rows read by the custom range renderer, including today's row.
  const rangeDays = showRanges ? dates.filter(date => date >= today).map(date => average.daily.find(day => day.date === date)) : [];
  const bounds = dailyTemperatureBounds([...ds, ...rangeDays], showRanges);
  // Explicit limits keep custom range caps inside the plotting area after tick layout.
  opts.scales.y.min = bounds.suggestedMin;
  opts.scales.y.max = bounds.suggestedMax;
  opts.scales.x.ticks.callback = function (this: Scale, dayIndex: number) {
    return [this.getLabelForValue(dayIndex), fmt(metricValue(ds[dayIndex], 'night_min'), ' °C')];
  };
  opts.onClick = (_event: unknown, elements: any[]) => { if (elements.length) openDay(dates[elements[0].index], !scrollableCharts.matches); };
  opts.plugins.tooltip.callbacks.title = (items: any[]) => { const i = items[0].dataIndex; const d = ds[i]; return `${dateLabel(dates[i], true)} · ${kindName(d?.kind || (dates[i] < today ? 'observation' : 'forecast'))}${d && !d.coverage.complete ? ' · Neúplné období' : ''}`; };
  opts.plugins.tooltip.callbacks.afterBody = (items: any[]) => { const d = ds[items[0].dataIndex]; return d ? `${allSources().find(s => s.id === d.sourceId)?.name}\nDen: ${d.coverage.temperature_hours}/${d.coverage.expected_hours} h · noc: ${d.coverage.night_hours}/${d.coverage.night_expected_hours} h` : 'Data nejsou dostupná'; };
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
  opts.plugins.zoom = { limits: { x: { min: start, max: end, minRange: 6 * HOUR } }, pan: { enabled: !scrollableCharts.matches, mode: 'x', modifierKey: 'shift' }, zoom: { wheel: { enabled: true, modifierKey: 'ctrl' }, pinch: { enabled: !scrollableCharts.matches }, mode: 'x' } };
  const datasets: any[] = [];
  const sources = shownSources();
  const transitionSeries: any[] = [];
  const slots = new Map(consensus.records.map(r => [Date.parse(r.time), r]));
  const envelopeTimes = []; for (let t = Math.floor(start / HOUR) * HOUR; t <= end; t += HOUR) envelopeTimes.push(t);
  if ($<HTMLInputElement>('show-range').checked) {
    datasets.push({ label: 'Minimum jedinečných modelů', data: envelopeTimes.map(x => ({ x, y: (slots.get(x)?.model_count || 0) >= 2 ? slots.get(x)!.minimum : null })), borderWidth: 0, pointRadius: 0, backgroundColor: 'rgba(115,145,151,.10)', fill: false, spanGaps: false });
    datasets.push({ label: 'Maximum jedinečných modelů', data: envelopeTimes.map(x => ({ x, y: (slots.get(x)?.model_count || 0) >= 2 ? slots.get(x)!.maximum : null })), borderWidth: 0, pointRadius: 0, backgroundColor: 'rgba(115,145,151,.15)', fill: '-1', spanGaps: false });
  }
  for (const s of sources) {
    const records = (selectedDay ? fineRecords(s) : s.records).filter(r=>s.records.some(p=>p.kind==='observation'||p.kind==='reanalysis') ? r.kind!=='forecast' && Date.parse(r.time)<=anchorNow() : r.kind==='forecast' && Date.parse(r.time)>=Math.floor(anchorNow()/HOUR)*HOUR).filter(r=>{
      if(historyId!=='era5'||s.id!=='chmi'||visibleSources.has('chmi'))return true;
      const date=localParts(r.time).date;
      return historicalDay(data.sources,date,historyId)?.sourceId==='chmi'||!reference()?.records.some(p=>p.time===r.time&&present(p.temperature));
    });
    const step = selectedDay && s.detail_records?.length ? Math.min(...s.detail_records.map(r => r.interval_hours).filter(v => v > 0 && v <= 1)) * HOUR : HOUR;
    for (const kind of [...new Set(records.map(r => r.kind))]) {
      const map = new Map(records.filter(r => r.kind === kind).map(r => [Date.parse(r.time), r.temperature]));
      const points = [];
      for (let t = Math.floor(start / step) * step; t <= end; t += step) points.push({ x: Math.round(t), y: map.get(Math.round(t)) ?? null });
      transitionSeries.push({id:s.id,name:s.name,color:s.color,kind,step,points});
      datasets.push({ label: `${s.name}${s.id === 'consensus' ? ' · hodinový medián' : ''} · ${kindName(kind)}${health(s).stale ? ' · zastaralá' : ''}`, data: points, borderColor: s.color, backgroundColor: s.color, borderWidth: s.id === 'consensus' ? 3 : kind === 'observation' ? 2.5 : 1.6, borderDash: kind === 'observation' ? [] : kind === 'reanalysis' ? [2, 3] : [6, 3], pointRadius: s.id === 'met' ? 1.6 : 0, pointHitRadius: 8, spanGaps: false, tension: 0 });
    }
  }
  const transitions = sourceTransitions(transitionSeries, (stamp: number) => {
    if(stamp>=Math.floor(anchorNow()/HOUR)*HOUR)return selectedForecast()?.id;
    const date=localParts(stamp).date;
    return historicalDay(data.sources,date,historyId)?.sourceId || reference()?.id;
  });
  for(const [a,b] of transitions) datasets.push({
    label: `Přechod ${a.sourceName} → ${b.sourceName}`, data:[a,b], borderColor:b.color,
    borderWidth:2,borderDash:b.kind==='forecast'?[6,3]:[],pointRadius:0,pointHitRadius:0,spanGaps:false,tension:0,
  });
  makeChart('hourly-chart', { type: 'line', data: { datasets }, options: opts });
  $('hourly-subtitle').textContent = selectedDay ? `${dateLabel(selectedDay, true)} včetně navazující noci do ${settings.day_start}:00. Chybějící hodiny zůstávají prázdné.` : 'Měření plnou čarou · modelová historie tečkovaně · předpovědi přerušovaně.';
  $('resolution-note').textContent = selectedDay && sources.some(s => s.detail_records?.length) ? 'ČHMÚ: původní 10minutové teploty · ostatní zdroje v dostupném kroku.' : 'Přehled: hodinové vzorky · detail dne zachovává 10minutová měření ČHMÚ.';
  $('day-detail').hidden = !selectedDay;
  if (selectedDay) { const d = dayFor(selectedDay); $('day-detail').textContent = d ? `${dateLabel(selectedDay, true)} · ${allSources().find(s => s.id === d.sourceId)?.name} · ${kindName(d.kind)} · Denní maximum ${fmt(d.day_max, ' °C')} · Noční minimum ${fmt(d.night_min, ' °C')} · ${d.coverage.temperature_hours}/${d.coverage.expected_hours} h dne a ${d.coverage.night_hours}/${d.coverage.night_expected_hours} h noci.` : 'Pro vybraný zdroj nejsou tento den dostupná data.'; }
}
function renderComparisons() {
  for (const mode of ['history', 'forecast']) {
    const dates = datesFrom(addDays(today, mode === 'history' ? -14 : 0), 14), metric = $<HTMLSelectElement>(`${mode}-metric`).value;
    const sources = allSources().filter(s => mode === 'forecast' ? isForecast(s) : s.records.some(r => ['observation', 'reanalysis', 'archived_forecast'].includes(r.kind)));
    const opts = chartOptions(); opts.plugins.legend = { display: true, position: 'bottom', labels: { color: css('--muted'), usePointStyle: true, boxWidth: 6, font: { family: 'DM Sans', size: 9 }, padding: 12 } };
    opts.plugins.tooltip.callbacks.title = (items: any[]) => dateLabel(dates[items[0].dataIndex], true);
    opts.plugins.tooltip.callbacks.afterLabel = (ctx: any) => { const d = getDay(sources[ctx.datasetIndex], dates[ctx.dataIndex]); return d ? kindName(d.kind) + (d.coverage.complete ? '' : ' · Neúplné období') : '';  };
    makeChart(`${mode}-chart`, { type: 'line', data: { labels: dates.map((d: string) => dateLabel(d)), datasets: sources.map(s => ({ label: s.name, data: dates.map((d: string) => metricValue(getDay(s, d), metric)), borderColor: s.color, backgroundColor: s.color, borderDash: mode === 'history' && s.id === 'chmi' ? [] : [4, 3], borderWidth: 1.7, pointRadius: 2, tension: 0, spanGaps: false })) }, options: opts });
    if (mode === 'forecast') $('forecast-counts').textContent = `Čerstvé úplné jedinečné modely pro zvolenou veličinu: ${dates.map((d: string) => `${dateLabel(d)}: ${getDay(consensus,d)?.metric_counts?.[metric] || 0}`).join(' · ')}`;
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
  $('table-body').innerHTML = visible.map(d => { const s = allSources().find(s => s.id === d.sourceId)!; return `<tr><td><strong>${esc(dateLabel(d.date, true))}</strong><small>${esc(s.name)}</small></td><td><span class="kind-badge ${d.kind === 'forecast' ? 'forecast' : ''}">${esc(kindName(d.kind))}</span></td>${['maximum', 'minimum', 'day_max', 'day_min', 'night_min', 'mean'].map(k => `<td class="${Number(metricValue(d, k)) < 0 ? 'temperature-negative' : ''}">${fmt(metricValue(d, k), '°')}</td>`).join('')}<td>${duration(d.frost_hours)}</td><td>${duration(d.cold_hours)}</td><td>${duration(d.longest_frost_hours)}</td><td>${fmt(metricValue(d, 'precipitation'), ' mm')}</td><td>${fmt(d.soil_temperature, '°')} / ${esc(d.soil_depth || '—')}</td><td class="${d.coverage.complete ? '' : 'incomplete'}">${d.coverage.temperature_hours}/${d.coverage.expected_hours} h · ${d.coverage.night_hours}/${d.coverage.night_expected_hours} h${d.coverage.complete ? '' : ' *'}</td></tr>`; }).join('');
  $('row-count').textContent = `${visible.length} z ${rs.length} řádků · chybějící hodnota = —`;
  $('more-rows').hidden = rs.length <= 24; $('more-rows').textContent = allRows ? 'Zobrazit méně' : 'Zobrazit všechny řádky';
}
function renderSummary() {
  const obs = measuredReference(), last = [...(obs ? fineRecords(obs) : [])].filter(r => present(r.temperature) && Date.parse(r.time) <= anchorNow()).sort((a, b) => Date.parse(b.time) - Date.parse(a.time))[0];
  const candidate = selectedForecast();
  const f = candidate && health(candidate).available && !health(candidate).stale ? candidate : undefined;
  const future = f?.records.filter(r => r.kind === 'forecast' && Date.parse(r.time) >= anchorNow() && localParts(r.time).date < addDays(today, 7)) || [];
  const nights = f?.daily.filter(d => d.kind === 'forecast' && d.date >= today && d.date < addDays(today, 7) && present(d.night_min)) || [];
  const min7 = future.filter(r => present(r.temperature)).map(r => r.temperature!);
  const hourlyFuture = future.filter(r => r.interval_hours === 1 && present(r.temperature));
  const frost = hourlyFuture.filter(r => r.temperature! < settings.frost_threshold).length;
  const freezingNights = nights.filter(d => present(d.night_min) && d.night_min! < settings.frost_threshold).length;
  const upcoming = getDay(f, today), night = upcoming?.night_min;
  const currentHour = Math.floor(anchorNow() / HOUR) * HOUR;
  const currentConsensus = consensus.records.find(r => Date.parse(r.time) === currentHour);
  const spread = currentConsensus?.spread ?? null;
  const modelCount = currentConsensus?.model_count || 0;
  const fName = esc(f?.name || `${candidate?.name || 'Předpověď'} · ${candidate ? healthLabel(candidate).toLowerCase() : 'nedostupná'}`);
  const obtained = f?.last_success ? timeLabel(f.last_success) : 'není čerstvý zdroj';
  const cards = [
    ['Naměřená teplota', fmt(last?.temperature), '°C', `${esc(obs?.name || 'ČHMÚ')} · ${obs ? healthLabel(obs) : 'nedostupná'}<br>${last ? esc(timeLabel(last.time)) : 'Měření není dostupné'}`, '⌁', ''],
    [isSnapshot ? `Noční minimum ${dateLabel(today)}` : 'Dnešní noční minimum', fmt(night), '°C', `${fName}<br>${upcoming?.coverage.night_hours === upcoming?.coverage.night_expected_hours ? 'Celá noc' : 'Neúplná noc'} · ${settings.night_start}–${settings.day_start} h`, '☾', 'cold'],
    ['Nejnižší teplota za 7 dnů', min7.length ? fmt(Math.min(...min7)) : '—', '°C', `${fName}<br>Minimum dostupných hodin · získáno ${obtained}`, '↓', 'cold'],
    ['Mrazivé noci za 7 dnů', nights.length ? String(freezingNights) : '—', 'nocí', `${fName}<br>Z ${nights.length} nocí · ${nights.filter(d => d.coverage.night_hours === d.coverage.night_expected_hours).length} úplných`, '❄', 'alert'],
    ['Hodiny mrazu za 7 dnů', hourlyFuture.length ? fmt(frost) : '—', 'h', `${fName}<br>Z ${hourlyFuture.length} dostupných hodin pod ${fmt(settings.frost_threshold, ' °C')}`, '◷', 'alert'],
    [isSnapshot ? 'Rozpětí modelů v době dat' : 'Rozpětí aktuálních modelů', fmt(spread), '°C', `${modelCount} jedinečných modelů<br>${esc(timeLabel(currentHour))}${modelCount < 2 ? ' · konsenzus nepotvrzen' : ''}`, '≋', ''],
  ];
  $('summary').innerHTML = cards.map(([label, value, unit, detail, mark, cls]) => `<article class="stat-card ${cls}"><span class="stat-mark" aria-hidden="true">${mark}</span><div class="stat-label">${label}</div><div class="stat-value">${value}<span class="stat-unit">${unit}</span></div><div class="stat-detail">${detail}</div></article>`).join('');
  $('frost-notice').hidden = freezingNights === 0 && nights.length === 7 && nights.every(d => completeHours(d.coverage.night_hours,d.coverage.night_expected_hours));
  $('frost-title').textContent = !f || !nights.length ? 'Čerstvá úplná předpověď mrazu není dostupná. Chybějící údaje nevylučují mráz.' : `Výhled obsahuje ${freezingNights} nocí pod ${fmt(settings.frost_threshold, ' °C')} z ${nights.length} dostupných nocí ${isSnapshot ? 'od data snímku' : 'od dnešního dne'}. Neúplný výhled může další mráz nezachytit.`;
}
function rebuildDerived() {
  for (const source of data.sources) source.frost_events = frostEvents(fineRecords(source), settings.frost_threshold, source.id, anchorNow());
  // The JS helper builds metric fields dynamically; its public shape is covered by parity tests.
  consensus = buildConsensus(data.sources, settings, anchorNow()) as unknown as Source;
  average = buildModelAverage(data.sources,settings,anchorNow()) as unknown as Source;
  average.frost_events = frostEvents(average.records,settings.frost_threshold,'average',anchorNow());
  consensus.frost_events = frostEvents(consensus.records, settings.frost_threshold, 'consensus', anchorNow());
}
function renderWeek() {
  const source = selectedForecast();
  const days = sevenDayOverview(source, today, settings);
  const values = days.flatMap((row: any) => [row.day?.day_max,row.day?.day_min,row.day?.night_min,...['day_max','day_min','night_min'].flatMap(key=>{const r=row.day?.metric_ranges?.[key];return r?[r.minimum,r.maximum]:[]})]).filter(present) as number[];
  const lower = Math.floor(Math.min(-5,settings.frost_threshold-2,...values) / 5) * 5;
  const upper = Math.ceil(Math.max(10,settings.cold_threshold+2,...values) / 5) * 5;
  const position = (v: number) => Math.max(0,Math.min(100,(v-lower)/(upper-lower)*100));
  const stale = source ? health(source).stale : true;
  $('week-method').textContent = source?.id === 'consensus' ? `Nevážený medián úplných statistik jedinečných modelů. Denní extrémy se nepočítají z hodinového mediánu. Rozpětí vyžaduje alespoň dva modely. ${consensus.excluded_sources?.length ? `Vyřazeno kvůli stáří nebo nedostupnosti: ${consensus.excluded_sources.map(s=>s.name).join(', ')}.` : ''}` : `${source?.name || 'Nedostupný zdroj'} · získáno ${source?.last_success ? timeLabel(source.last_success) : '—'} · ${source ? healthLabel(source) : 'nedostupná'} data. Souvislý mráz může přesahovat tento den.`;
  $('week-overview').innerHTML = days.map((row: any) => {
    const d: Daily | null = row.day, temps = [d?.day_max,d?.day_min,d?.night_min].filter(present) as number[];
    const low = temps.length ? Math.min(...temps) : null, high = temps.length ? Math.max(...temps) : null;
    const ranges = ['day_max','day_min','night_min'].map(key=>d?.metric_ranges?.[key]).filter((r):r is MetricRange=>Boolean(r && r.count>=2));
    const rangeLow = ranges.length ? Math.min(...ranges.map(r=>r.minimum!)) : null, rangeHigh = ranges.length ? Math.max(...ranges.map(r=>r.maximum!)) : null;
    const rangeValid = present(rangeLow) && present(rangeHigh);
    const valuesAvailable = present(low) && present(high);
    const modelCounts = d?.metric_counts ? `Den ${d.metric_counts.day_max || 0} / noc ${d.metric_counts.night_min || 0} modelů` : d ? `${fmt(d.coverage.temperature_hours)}/${fmt(d.coverage.expected_hours)} h dne · ${fmt(d.coverage.night_hours)}/${fmt(d.coverage.night_expected_hours)} h noci` : 'Data nejsou dostupná';
    const quality = `${stale ? 'ZASTARALÁ DATA · ' : ''}${d?.model_count===1?'Pouze jeden model · ':''}${d && !d.coverage.complete ? 'Neúplné období · ' : ''}${modelCounts}`;
    return `<button type="button" class="week-row" data-day="${row.date}" aria-label="Detail ${esc(dateLabel(row.date,true))}"><span class="week-date"><strong>${esc(new Intl.DateTimeFormat('cs-CZ',{weekday:'short',timeZone:'Europe/Prague'}).format(new Date(`${row.date}T12:00Z`)))}</strong><small>${esc(dateLabel(row.date))}</small></span><span class="week-temps"><span><small>Den ↑</small><b>${fmt(d?.day_max,'°')}</b></span><span><small>Den ↓</small><b>${fmt(d?.day_min,'°')}</b></span><span><small>Noc ↓</small><b>${fmt(d?.night_min,'°')}</b></span></span><span class="week-scale" role="img" aria-label="Teplotní rozsah ${fmt(low,' °C')} až ${fmt(high,' °C')}; společná stupnice ${lower} až ${upper} °C">${rangeValid ? `<i class="model-range" style="left:${position(rangeLow!)}%;width:${Math.max(0,position(rangeHigh!)-position(rangeLow!))}%" title="Rozpětí modelových extrémů"></i>` : ''}${valuesAvailable ? `<i class="range-fill" style="left:${position(low!)}%;width:${Math.max(0,position(high!)-position(low!))}%"></i>` : ''}<i class="scale-tick" style="left:${position(settings.frost_threshold)}%"><small>${fmt(settings.frost_threshold)}°</small></i><i class="scale-tick" style="left:${position(settings.cold_threshold)}%"><small>${fmt(settings.cold_threshold)}°</small></i></span><span class="week-metric week-frost"><small>Pod ${fmt(settings.frost_threshold)}°</small><b>${duration(d?.frost_hours)}</b></span><span class="week-metric week-cold"><small>Pod ${fmt(settings.cold_threshold)}°</small><b>${duration(d?.cold_hours)}</b></span><span class="week-metric week-duration" title="Délka celé souvislé události zasahující tento den${source?.id === 'consensus' ? '; z hodinového mediánu' : ''}"><small>Událost mrazu</small><b>${duration(row.longest_event_hours)}</b></span><span class="week-metric week-precip"><small>Srážky</small><b>${fmt(d ? metricValue(d,'precipitation') : null,' mm')}</b></span><span class="week-quality ${stale || d && !d.coverage.complete ? 'quality-warning' : ''}">${esc(quality)}${source?.id === 'consensus' ? ' · mrazivé události z hodinového mediánu' : ''}</span></button>`;
  }).join('');
}
function renderFrostEvents() {
  const kind = $<HTMLSelectElement>('frost-kind').value;
  const sources = [reference(),selectedForecast()].filter((s):s is Source=>Boolean(s));
  const [start,end] = hourlyBounds();
  const events = sources.flatMap(source=>(source.frost_events || []).filter(event=>(kind==='all'||event.kind===kind) && Date.parse(event.start)<end && Date.parse(event.end)>start).map(event=>({source,event}))).sort((a,b)=>Date.parse(a.event.start)-Date.parse(b.event.start));
  $('frost-event-list').innerHTML = events.length ? events.map(({source,event})=>`<article class="frost-event"><span><strong>${esc(timeLabel(event.start))} – ${esc(timeLabel(event.end))}</strong><small>${esc(source.name)} · ${kindName(event.kind)}${source.id==='consensus'?' · hodinový medián':''}</small></span><span class="frost-duration">${duration(event.duration_hours)}</span><span>Minimum ${fmt(event.minimum,' °C')} · průměr ${fmt(event.mean,' °C')}<small class="${event.coverage.complete?'':'quality-warning'}">${event.ongoing?'Probíhající mráz · ':event.kind==='forecast'?'Předpovídaná událost · ':''}${event.coverage.complete?'Kontinuita doložena':'Hranice nebo kontinuita nepotvrzené'} · krok ${fmt(event.resolution_minutes)} min${health(source).stale?' · ZASTARALÁ DATA':''}</small></span></article>`).join('') : '<p class="panel-note">V tomto výběru nejsou doložené mrazivé události. Chybějící nebo neúplná data nevylučují mráz.</p>';
}
function renderSources() {
  $('source-status').innerHTML = data.sources.map(s => `<span class="source-pill" title="${esc(`${healthLabel(s)} · získáno ${s.last_success ? timeLabel(s.last_success) : '—'} · stáří ${fmt(health(s).age_hours,' h')}`)}"><i class="status-dot ${health(s).state === 'current' ? '' : health(s).state === 'unavailable' ? 'error' : 'warning'}"></i>${esc(s.name)}${health(s).state==='current'?'':` · ${healthLabel(s).toLowerCase()}`}</span>`).join('');
  $('source-details').innerHTML = data.sources.map(s => `<article class="source-detail"><h3><span class="swatch" style="--swatch:${esc(s.color)}"></span> ${esc(s.name)}</h3><div>${esc(s.model)}</div><span class="source-health ${health(s).state==='current'?'':'quality-warning'}">${healthLabel(s)} · stáří dat ${fmt(health(s).age_hours,' h')} / limit ${fmt(health(s).max_age_hours,' h')}</span><div>Úspěšně získáno: ${s.last_success ? esc(timeLabel(s.last_success)) : 'nedostupné'}</div>${s.health?.last_observation_at ? `<div>Poslední měření: ${esc(timeLabel(s.health.last_observation_at))}</div>`:''}${s.station ? `<div>Stanice ${esc(s.station.name)} · ${fmt(s.station.distance_km)} km · ${s.station.elevation} m n. m.</div>` : ''}<div>${esc(s.native_resolution || '')}</div>${s.error ? `<p class="source-error">${esc(s.error)}</p>` : ''}${s.warnings?.map(w => `<p>${esc(w)}</p>`).join('') || ''}<p>${esc(s.attribution)}</p><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">Dokumentace zdroje</a></article>`).join('');
}
function renderAll() {
  hideChartTooltip();
  try{localStorage.setItem('cilec-filters',JSON.stringify({provider,period,range,showRange:$<HTMLInputElement>('show-range').checked,extra:[...visibleSources]}));}catch{}
  $<HTMLSelectElement>('provider').disabled=period==='history';
  $('main-provenance').textContent=`Historie: ${reference()?.name || 'nedostupná'}; ${historyId==='era5'?'modelová reanalýza pro bod Čilce; chybějící nebo neúplné denní teploty doplňuje měření ČHMÚ Poděbrady (zdroj uveden u každého dne)':'skutečné měření stanice Poděbrady'}. Předpověď: ${selectedForecast()?.name || 'nedostupná'}. Úsečky ukazují rozpětí modelových extrémů, nikoli nejistotu průměru.`;
  $('day-label').textContent = `${settings.day_start}–${settings.night_start} h`;
  $('night-label').textContent = `${settings.night_start}–${settings.day_start} h`;
  $('frost-column').textContent = `Pod ${fmt(settings.frost_threshold, ' °C')}`;
  $('cold-column').textContent = `Pod ${fmt(settings.cold_threshold, ' °C')}`;
  $<HTMLSelectElement>('extra-metric').querySelector<HTMLOptionElement>('option[value="frost_hours"]')!.textContent = `Počet hodin pod ${fmt(settings.frost_threshold, ' °C')}`;
  $<HTMLSelectElement>('extra-metric').querySelector<HTMLOptionElement>('option[value="cold_hours"]')!.textContent = `Počet hodin pod ${fmt(settings.cold_threshold, ' °C')}`;
  $('print-method').textContent = `${mode==='demo'?'Demonstrační režim – fiktivní meteorologická data. ':''}Metodika: den ${settings.day_start}:00–${settings.night_start}:00; noc ${settings.night_start}:00–${settings.day_start}:00 následujícího dne patří datu začátku noci. Hranice ${settings.frost_threshold} °C a ${settings.cold_threshold} °C jsou orientační. ČHMÚ: extrémy a trvání z 10minutových měření, hodinové vzorky jen pro srovnání. Události mrazu pokračují přes půlnoc; mezery nepotvrzují kontinuitu. Průměr: denní agregace z hodinové aritmetické průměrné křivky jedinečných modelů. Medián a rozpětí jednotlivých modelových extrémů jsou samostatná analytika. Modelové rodiny se nezapočítávají vícekrát. Neúplný úhrn srážek se nezobrazuje. Rozpětí není interval spolehlivosti. Europe/Prague. Zpracováno ${timeLabel(data.generated_at)}. Získání a platnost každého zdroje jsou uvedeny u zdrojů.`;
  renderSummary(); renderWeek(); renderDaily(); renderHourly(); renderFrostEvents(); renderComparisons(); renderExtra(); renderTable(); renderSources();
}
function openDay(date: string, scrollToDetail = true) {
  if (!date) return;
  selectedDay = date;
  $<HTMLInputElement>('selected-day').value = date;
  renderHourly();
  renderFrostEvents();
  if (scrollToDetail) $('hodinovy').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function buttonState(id: string, key: string, value: string) { $(id).querySelectorAll<HTMLButtonElement>('button').forEach(b => { const active = b.dataset[key] === value; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); }); }
function reset() { for (const id of ['history-metric', 'forecast-metric']) $<HTMLSelectElement>(id).value = 'night_min'; period = 'all'; provider = 'average'; $<HTMLInputElement>('show-range').checked=true; weekProvider = 'average'; range = 7; selectedDay = null; $<HTMLSelectElement>('provider').value = 'average'; $<HTMLSelectElement>('week-provider').value = 'average'; $<HTMLInputElement>('selected-day').value = today; buttonState('period-control', 'period', period); buttonState('range-control', 'range', '7'); visibleSources.clear(); $('source-toggles').querySelectorAll<HTMLInputElement>('input').forEach(i=>i.checked=false); $('source-toggles').querySelectorAll<HTMLInputElement>('input').forEach(i => i.checked = false); renderAll(); }

async function init() {
  try {
    if (embeddedWeather) {
      data = JSON.parse(embeddedWeather.textContent || '{}');
    } else {
      const demoRequested = new URLSearchParams(location.search).get('demo') === '1';
      const response = await fetch(`${$('prehled').dataset.base}${demoRequested?'demo':'data'}/dashboard.json`, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Soubor dat není dostupný (HTTP ${response.status}).`);
      data = await response.json();
      if (datasetMode(data) !== (demoRequested?'demo':'production')) throw new Error('Režim dat neodpovídá zvolené adrese.');
    }
    if (!data.sources?.length) throw new Error('Zatím nejsou uložená meteorologická data. Spusťte kolektor podle README.');
    mode = datasetMode(data);
    settings = { ...data.settings }; today = localParts(anchorNow()).date;
    document.documentElement.dataset.mode = mode;
    $('demo-banner').hidden = mode !== 'demo';
    if (mode === 'demo') { document.title = 'Demonstrační režim – fiktivní meteorologická data · Čilec'; const footer=document.querySelector('.page-footer>span:nth-child(2)'); if(footer) footer.textContent='Demonstrační režim – fiktivní meteorologická data'; }
    rebuildDerived();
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
      const ref = measuredReference(); const latest = ref ? fineRecords(ref).filter(r => present(r.temperature)).at(-1) : undefined;
      if (latest && anchorNow() - Date.parse(latest.time) > 3 * HOUR) { $('freshness').hidden = false; $('freshness').textContent += ` Poslední měření ČHMÚ pochází z ${timeLabel(latest.time)}; aktuální hodnota může chybět.`; }
    }
    $('history-source').addEventListener('change',event=>{historyId=(event.target as HTMLSelectElement).value;renderAll();});
    const select = $<HTMLSelectElement>('provider'), weekSelect = $<HTMLSelectElement>('week-provider');
    select.innerHTML='';weekSelect.innerHTML='';
    for(const [id,label] of forecastOptions){select.add(new Option(label,id));weekSelect.add(new Option(label,id));}
    try{const saved=normalizeFilters(JSON.parse(localStorage.getItem('cilec-filters')||'{}'));provider=saved.provider;period=saved.period;range=saved.range;$<HTMLInputElement>('show-range').checked=saved.showRange;saved.extra.forEach((id:string)=>visibleSources.add(id));}catch{}
    select.value=provider;weekProvider=provider;weekSelect.value=provider;buttonState('period-control','period',period);
    buttonState('range-control','range',String(range));
    $('source-toggles').innerHTML = allSources().filter(s=>isForecast(s)||s.id==='chmi').map(s=>`<label class="source-toggle" style="--source-color:${esc(s.color)}"><input type="checkbox" value="${esc(s.id)}" ${visibleSources.has(s.id)?'checked':''}/>${esc(s.name)}</label>`).join('');
    $('source-toggles').addEventListener('change', event => { const input = event.target as HTMLInputElement; input.checked ? visibleSources.add(input.value) : visibleSources.delete(input.value); renderAll(); });
    select.addEventListener('change', () => { provider = select.value; const selected=allSources().find(s=>s.id===provider); weekProvider=provider;weekSelect.value=provider; selectedDay = null; renderAll(); });
    weekSelect.addEventListener('change', () => { weekProvider=weekSelect.value; provider=weekProvider; select.value=provider; selectedDay=null; renderAll(); });
    $('week-overview').addEventListener('click', event=>{const day=(event.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day;if(day){provider=weekProvider;select.value=provider;renderDaily();openDay(day);renderFrostEvents();}});
    $('show-frost').addEventListener('change',renderHourly);
    $('show-range').addEventListener('change',renderAll);
    $('frost-kind').addEventListener('change',renderFrostEvents);
    $('summary-toggle').addEventListener('click',()=>{const expanded=$('summary').classList.toggle('expanded');$('summary-toggle').setAttribute('aria-expanded',String(expanded));$('summary-toggle').textContent=expanded?'Sbalit další údaje':'Další souhrnné údaje';});
    $('period-control').addEventListener('click', event => { const value = (event.target as HTMLElement).closest('button')?.dataset.period; if (!value) return; period = value; selectedDay = null; buttonState('period-control', 'period', value); renderAll(); });
    $('range-control').addEventListener('click', event => { const value = (event.target as HTMLElement).closest('button')?.dataset.range; if (!value) return; range = Number(value); selectedDay = null; buttonState('range-control', 'range', value); renderAll(); });
    $<HTMLInputElement>('selected-day').value = today;
    $('open-day').addEventListener('click', () => openDay($<HTMLInputElement>('selected-day').value));
    $('reset').addEventListener('click', reset); $('reset-zoom').addEventListener('click', () => charts.get('hourly-chart')?.resetZoom());
    $('history-metric').addEventListener('change', renderComparisons); $('forecast-metric').addEventListener('change', renderComparisons); $('extra-metric').addEventListener('change', renderExtra);
    $('more-rows').addEventListener('click', () => { allRows = !allRows; renderTable(); });
    $('export').addEventListener('click', () => { const blob = new Blob([csv(rows(), allSources(), settings, data.generated_at, mode)], { type: 'text/csv;charset=utf-8;' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `cilec-pocasi-${mode==='demo'?'DEMO-':''}${today}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
    $('print').addEventListener('click', () => { allRows = true; renderTable(); document.querySelectorAll<HTMLDetailsElement>('details.supplementary').forEach(d => d.open = true); window.print(); });
    for (const [id, key] of [['day-start', 'day_start'], ['night-start', 'night_start'], ['frost-threshold', 'frost_threshold'], ['cold-threshold', 'cold_threshold']]) $<HTMLInputElement>(id).value = String(settings[key as keyof Settings]);
    $('settings-form').addEventListener('submit', event => { event.preventDefault(); const ds = Number($<HTMLInputElement>('day-start').value), ns = Number($<HTMLInputElement>('night-start').value); if (ds >= ns) { $<HTMLInputElement>('night-start').setCustomValidity('Začátek noci musí být po začátku dne.'); $<HTMLInputElement>('night-start').reportValidity(); return; } settings = { ...settings, day_start: ds, night_start: ns, frost_threshold: Number($<HTMLInputElement>('frost-threshold').value), cold_threshold: Number($<HTMLInputElement>('cold-threshold').value) }; data.sources.forEach(s => s.daily = aggregate(fineRecords(s), settings)); rebuildDerived(); $('day-label').textContent = `${ds}–${ns} h`; $('night-label').textContent = `${ns}–${ds} h`; renderAll(); });
    $('night-start').addEventListener('input', () => $<HTMLInputElement>('night-start').setCustomValidity(''));
    $('day-start').addEventListener('input', () => $<HTMLInputElement>('night-start').setCustomValidity(''));
    for (const id of ['history-metric', 'forecast-metric']) $<HTMLSelectElement>(id).value = 'night_min';
    renderSources(); renderAll();
    window.addEventListener('scroll', hideChartTooltip, { capture: true, passive: true });
    for (const scrollport of document.querySelectorAll<HTMLElement>('.chart-scroll')) {
      let start: { x: number; y: number } | undefined;
      let moved = false;
      scrollport.addEventListener('pointerdown', event => {
        start = { x: event.clientX, y: event.clientY };
        moved = false;
        if (event.pointerType === 'touch') hideChartTooltip();
      });
      scrollport.addEventListener('pointermove', event => {
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 8) moved = true;
      });
      scrollport.addEventListener('pointerup', () => { start = undefined; });
      scrollport.addEventListener('pointercancel', () => {
        start = undefined;
        moved = true;
      });
      // Some touch browsers dispatch a click even after a horizontal drag.
      scrollport.addEventListener('click', event => {
        if (moved) event.stopPropagation();
      }, { capture: true });
    }
    document.addEventListener('click', event => {
      if (!(event.target instanceof Element) || !event.target.matches('#daily-chart, #hourly-chart')) hideChartTooltip();
    });
    scrollableCharts.addEventListener('change', renderAll);
    // Refresh a precomputed static artifact; collection remains in Python/Actions.
    if (!isSnapshot && mode !== 'demo') setInterval(async () => { try { const r = await fetch(`${$('prehled').dataset.base}data/dashboard.json`, { cache: 'no-cache' }); if (r.ok) { const next = await r.json(); if (next.generated_at !== data.generated_at) window.location.reload(); } } catch { /* retain visible snapshot */ } }, 5 * 60 * 1000);
  } catch (error) { $('load-error').hidden = false; $('load-error').textContent = `Dashboard nemohl načíst data: ${(error as Error).message}`; $('updated-at').textContent = 'Data nejsou dostupná'; }
}
$('theme-toggle').addEventListener('click', () => { const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme; try { localStorage.setItem('cilec-theme', theme); } catch { /* private storage */ } if (data) renderAll(); });
function resizeChartsForPrint(printing: boolean) {
  const daily = charts.get('daily-chart');
  const ticks = daily?.options.scales?.x?.ticks;
  if (ticks && 'autoSkip' in ticks) ticks.autoSkip = printing;
  charts.forEach(chart => chart.resize());
  daily?.update('none');
}
window.addEventListener('beforeprint', () => { allRows = true; if (data) { renderTable(); resizeChartsForPrint(true); } });
window.addEventListener('afterprint', () => resizeChartsForPrint(false));
init();
