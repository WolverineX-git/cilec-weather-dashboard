import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateProduction, prepareProductionDist } from '../scripts/validate-production.mjs';

const production = () => ({ mode: 'production', generated_at: '2026-12-02T12:00:00Z', sources: [{ id: 'test-fixture', mode: 'production', status: 'ok', health: { state: 'current', stale: false }, records: [{ time: '2026-12-02T11:00:00Z', acquired_at: '2026-12-02T12:00:00Z', temperature: 1 }] }] });
test('publication guard accepts explicitly labelled actual data', () => assert.equal(validateProduction(production()).mode, 'production'));
test('publication guard rejects demo, mixed and legacy unlabelled data', () => {
  const d = production(); d.mode = 'demo'; assert.throws(() => validateProduction(d), /Publikace odmítnuta/);
  const mixed = production(); mixed.sources[0].mode = 'demo'; assert.throws(() => validateProduction(mixed), /smíšený/);
  const legacy = production(); delete legacy.mode; assert.throws(() => validateProduction(legacy), /produkční režim/);
});
test('all-source outage prevents publication even when last good records remain', () => {
  const d = production(); d.sources[0].status = 'stale'; assert.throws(() => validateProduction(d), /výpadek všech/);
});
test('all stale scientific data prevent publication despite successful cache processing', () => {
  const d = production(); d.sources[0].health = { state: 'stale', stale: true }; assert.throws(() => validateProduction(d), /zastaraly/);
});
test('preparing a production artifact removes only its generated demo subtree', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'cilec-publish-'));
  try {
    await mkdir(join(temp, 'dist/data'), { recursive: true }); await mkdir(join(temp, 'dist/demo'));
    await writeFile(join(temp, 'dist/data/dashboard.json'), JSON.stringify(production()));
    await writeFile(join(temp, 'dist/demo/dashboard.json'), JSON.stringify({ mode: 'demo' }));
    await writeFile(join(temp, 'dist/index.html'), 'preserve');
    await prepareProductionDist(join(temp, 'dist/data/dashboard.json'));
    await assert.rejects(access(join(temp, 'dist/demo'))); await access(join(temp, 'dist/index.html'));
    await assert.rejects(prepareProductionDist(join(temp, 'dashboard.json')), /Očekáván/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
