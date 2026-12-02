// HTTP smoke check, independent of browser rendering or visual QA.
const origin = process.argv[2] || 'http://127.0.0.1:4321/';
const page = await fetch(origin);
if (!page.ok) throw new Error(`Dashboard HTTP ${page.status}`);
const html = await page.text();
const weather = await fetch(new URL('data/dashboard.json', origin));
if (!weather.ok) throw new Error(`Weather JSON HTTP ${weather.status}`);
const data = await weather.json();
if (!Array.isArray(data.sources) || !data.sources.some(s => s.records.length)) throw new Error('No real weather records');
const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => new URL(m[1], origin));
for (const url of scripts) {
  const asset = await fetch(url);
  if (!asset.ok) throw new Error(`Script ${url.pathname}: HTTP ${asset.status}`);
}
console.log(JSON.stringify({ html: page.status, json: weather.status, sources: data.sources.length, chartCanvases: (html.match(/<canvas /g) || []).length, scriptsChecked: scripts.length, generatedAt: data.generated_at }, null, 2));
