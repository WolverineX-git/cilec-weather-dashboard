import { readFile, lstat, rm } from 'node:fs/promises';
import { resolve, dirname, basename, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Fail closed: publishing must explicitly opt into actual, unmixed data. */
export function validateProduction(data) {
  if (data?.mode !== 'production') throw new Error('Publikace odmítnuta: chybí výslovný produkční režim nebo jde o demonstraci.');
  if (!Number.isFinite(Date.parse(data.generated_at))) throw new Error('Publikace odmítnuta: neplatný čas zpracování.');
  if (!Array.isArray(data.sources) || !data.sources.length) throw new Error('Publikace odmítnuta: chybí zdroje.');
  const ids = new Set();
  for (const source of data.sources) {
    if (source.mode !== 'production') throw new Error(`Publikace odmítnuta: smíšený nebo neoznačený zdroj ${source.id}.`);
    if (!source.id || ids.has(source.id)) throw new Error('Publikace odmítnuta: nejednoznačná identita zdroje.');
    ids.add(source.id);
    if (!Array.isArray(source.records)) throw new Error(`Zdroj ${source.id} nemá časovou řadu.`);
    if (!source.health || typeof source.health.stale !== 'boolean') throw new Error(`Zdroj ${source.id} nemá pravidla a stav čerstvosti.`);
    for (const record of [...source.records, ...(source.detail_records || [])]) {
      if (record.mode && record.mode !== 'production') throw new Error(`Publikace odmítnuta: demonstrační záznam ve zdroji ${source.id}.`);
      if (!Number.isFinite(Date.parse(record.time)) || !Number.isFinite(Date.parse(record.acquired_at))) throw new Error(`Neplatný původ nebo čas ve zdroji ${source.id}.`);
    }
  }
  if (!data.sources.some(s => s.status === 'ok' && !s.health.stale && s.health.state !== 'unavailable' && s.records.some(r => Number.isFinite(r.temperature)))) throw new Error('Publikace odmítnuta: výpadek všech zdrojů nebo všechny údaje zastaraly; poslední publikovaná verze se zachová.');
  return { mode: data.mode, sources: data.sources.length, generated_at: data.generated_at };
}

/** Only this generated, explicitly checked child of dist may be removed. */
export async function prepareProductionDist(jsonFile) {
  const jsonPath = resolve(jsonFile);
  if (basename(jsonPath) !== 'dashboard.json' || basename(dirname(jsonPath)) !== 'data') throw new Error('Očekáván dist/data/dashboard.json.');
  const dist = dirname(dirname(jsonPath));
  const target = resolve(dist, 'demo');
  const child = relative(dist, target);
  if (child !== 'demo' || isAbsolute(child) || !dist || dist === dirname(dist)) throw new Error('Neplatný cíl přípravy produkčního výstupu.');
  const data = JSON.parse(await readFile(jsonPath, 'utf8'));
  validateProduction(data);
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink()) throw new Error('Demonstrační adresář nesmí být symbolický odkaz.');
    await rm(target, { recursive: true, force: true });
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return dist;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2] || 'public/data/dashboard.json';
  const data = JSON.parse(await readFile(file, 'utf8'));
  const result = validateProduction(data);
  if (process.argv.includes('--prepare-dist')) await prepareProductionDist(file);
  console.log(`Produkční kontrola OK: ${result.sources} zdrojů · ${result.generated_at}`);
}
