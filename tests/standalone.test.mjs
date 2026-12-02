import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { exportHTML, safeJSON } from '../scripts/standalone.mjs';

test('embedded JSON cannot close its HTML script element and round-trips exactly', () => {
  const value = { label: '</script><script>window.injected=true</script>\u2028\u2029', text: 'Čilec & < 0 °C' };
  const encoded = safeJSON(value);
  assert.ok(!encoded.includes('<'));
  assert.deepEqual(JSON.parse(encoded), value);
});

test('HTML export embeds CSS, classic JS, icon and exact data without external loading dependencies', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'cilec-export-'));
  try {
    await mkdir(join(temp, '_astro')); await mkdir(join(temp, 'data'));
    const weather = { generated_at: '2026-12-02T13:42:16Z', sources: [{ id: 'test-fixture', records: [{ temperature: -1 }], label: '</script>' }] };
    await writeFile(join(temp, 'data/dashboard.json'), JSON.stringify(weather));
    await writeFile(join(temp, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await writeFile(join(temp, '_astro/main.css'), '@import"https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600&display=swap";body{color:teal;background:url("data:image/svg+xml,test")}');
    await writeFile(join(temp, '_astro/main.js'), 'const escaped="</script>";globalThis.testLiteral="$&";');
    await writeFile(join(temp, 'index.html'), '<!doctype html><html lang="cs"><head><title>Test</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/project/_astro/main.css"></head><body><div id="demo-banner" hidden>Demonstrační režim – fiktivní meteorologická data</div><canvas></canvas><script type="module" src="/project/_astro/main.js"></script></body></html>');
    const output = join(temp, 'share.html');
    const result = await exportHTML({ dist: temp, output });
    const html = await readFile(output, 'utf8');
    assert.equal(result.sources, 1);
    assert.ok(!/<script[^>]+src=/.test(html));
    assert.ok(!html.includes('@import')); assert.ok(!html.includes('googleapis'));
    assert.ok(html.includes('data:image/svg+xml;base64,')); assert.ok(html.includes('body{color:teal;'));
    assert.deepEqual(JSON.parse(/<script id="embedded-weather" type="application\/json">([\s\S]*?)<\/script>/.exec(html)[1]), weather);
    const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(js.length, 1); new Script(js[0][1]);
    assert.ok(js[0][1].includes('"$&"'));
    assert.ok(html.indexOf('id="embedded-weather"') < html.indexOf('<script>'));

    await mkdir(join(temp, 'demo'));
    const demo = { ...weather, mode: 'demo', sources: weather.sources.map(s=>({...s,mode:'demo'})) };
    await writeFile(join(temp, 'demo/dashboard.json'), JSON.stringify(demo));
    const demoOutput = join(temp, 'demo.html');
    await exportHTML({dist:temp,output:demoOutput,mode:'demo'});
    const demoHTML = await readFile(demoOutput,'utf8');
    assert.ok(demoHTML.includes('<html data-mode="demo"'));
    assert.ok(demoHTML.includes('<div id="demo-banner">'));
    assert.ok(demoHTML.includes('<title>Demonstrační režim – fiktivní meteorologická data'));
    assert.ok(demoHTML.includes('<noscript><p>Demonstrační režim – fiktivní meteorologická data'));
    assert.deepEqual(JSON.parse(/<script id="embedded-weather" type="application\/json">([\s\S]*?)<\/script>/.exec(demoHTML)[1]),demo);
    await writeFile(join(temp, 'data/dashboard.json'), JSON.stringify(demo));
    await assert.rejects(exportHTML({dist:temp,output}),/Režim exportu/);
    await writeFile(join(temp, 'demo/dashboard.json'), JSON.stringify({...demo,sources:weather.sources}));
    await assert.rejects(exportHTML({dist:temp,output:demoOutput,mode:'demo'}),/nelze míchat/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
