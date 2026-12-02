import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { datasetMode } from '../src/scripts/consensus.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeJSON = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

export async function exportHTML({ dist = resolve(root, 'dist'), output = resolve(root, 'cilec-weather-dashboard.html'), mode = 'production' } = {}) {
  let html = await readFile(resolve(dist, 'index.html'), 'utf8');
  if (!['production','demo'].includes(mode)) throw new Error('Neznámý režim exportu.');
  const weather = JSON.parse(await readFile(resolve(dist, mode === 'demo' ? 'demo/dashboard.json' : 'data/dashboard.json'), 'utf8'));
  if (datasetMode(weather) !== mode) throw new Error('Režim exportu neodpovídá datům.');
  if (!weather.sources?.some(s => s.records?.length) || !Number.isFinite(Date.parse(weather.generated_at))) throw new Error('Export vyžaduje skutečná data a platný čas zpracování.');
  const asset = async url => {
    if (/^(?:[a-z]+:)?\/\//i.test(url)) throw new Error(`Externí asset nelze vložit: ${url}`);
    const astroIndex = url.indexOf('/_astro/');
    const path = astroIndex >= 0 ? url.slice(astroIndex + 1) : url.replace(/^\/+/, '');
    const absolute = resolve(dist, path);
    const fromDist = relative(dist, absolute);
    if (fromDist.startsWith('..') || isAbsolute(fromDist)) throw new Error('Asset musí být uvnitř dist.');
    return readFile(absolute);
  };

  for (const match of [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi)]) {
    const url = /href="([^"]+)"/i.exec(match[0])?.[1];
    if (!url) throw new Error('Stylesheet nemá cestu.');
    let css = (await asset(url)).toString('utf8');
    // The font URL contains semicolons inside quotes; match the entire import.
    css = css.replace(/@import\s*(?:"[^"]*"|'[^']*'|url\([^)]*\))[^;]*;/gi, '');
    if (/@import\b/i.test(css) || /url\(\s*["']?(?!data:)[^"')\s]/i.test(css)) throw new Error('CSS obsahuje nevložený externí zdroj.');
    html = html.replace(match[0], () => `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`);
  }
  const icon = await readFile(resolve(dist, 'favicon.svg'));
  html = html.replace(/<link\b[^>]*rel="icon"[^>]*>/gi, () => `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${icon.toString('base64')}">`);

  const scripts = [];
  for (const match of [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/gi)]) {
    const js = (await asset(match[1])).toString('utf8').replace(/<\/script/gi, '<\\/script');
    // A standalone classic script must have no module imports or exports.
    new Script(js, { filename: match[1] });
    scripts.push(`<script>${js}</script>`);
    html = html.replace(match[0], '');
  }
  if (!scripts.length) throw new Error('Chybí klientský JavaScript dashboardu.');
  const stamp = new Intl.DateTimeFormat('cs-CZ', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Prague' }).format(new Date(weather.generated_at));
  const demoNotice = 'Demonstrační režim – fiktivní meteorologická data';
  html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${mode === 'demo' ? demoNotice + ' · ' : ''}Čilec · MVP 1.1 · Sdílený přehled · ${escapeHTML(stamp)}</title>`);
  html = html.replace('<html ', `<html data-mode="${mode}" `);
  if (mode === 'demo') html = html.replace(/(<div\b[^>]*\bid="demo-banner"[^>]*?)\s+hidden([^>]*>)/, '$1$2');
  html = html.replace('</body>', () => `<noscript><p>${mode === 'demo' ? demoNotice + '. ' : ''}Pro interaktivní grafy tohoto offline přehledu povolte JavaScript v prohlížeči. Data snímku: ${escapeHTML(stamp)}.</p></noscript><script id="embedded-weather" type="application/json">${safeJSON(weather)}</script>${scripts.join('\n')}</body>`);
  if (/<script\b[^>]*\bsrc\s*=/i.test(html) || /<link\b[^>]*rel="(?:stylesheet|modulepreload)"/i.test(html)) throw new Error('V exportu zůstala závislost na dalším souboru.');
  await writeFile(output, html, 'utf8');
  return { output, bytes: Buffer.byteLength(html), generated_at: weather.generated_at, sources: weather.sources.length, mode };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv.includes('--demo') ? 'demo' : 'production';
  const result = await exportHTML({ mode, output: resolve(root, mode==='demo'?'cilec-weather-dashboard-demo.html':'cilec-weather-dashboard.html') });
  console.log(`Vytvořeno: ${result.output}\nVelikost: ${(result.bytes / 1024).toFixed(0)} kB · ${result.sources} zdrojů · data ${result.generated_at}`);
}
