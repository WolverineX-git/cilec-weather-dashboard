import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFilters,mainRows,forecastOptions} from '../src/scripts/filters.mjs';
test('default filters and persisted settings are validated',()=>{assert.equal(normalizeFilters().provider,'average');assert.equal(normalizeFilters({provider:'era5',period:'bad'}).provider,'average');const s={provider:'met',period:'history',range:14,showRange:false,extra:['icon']};assert.deepEqual(normalizeFilters(JSON.parse(JSON.stringify(s))),s);assert.equal(forecastOptions.length,6)});
test('changing forecast preserves identical historical export rows and never substitutes another forecast',()=>{
 const history={id:'era5',daily:[{date:'2026-12-01',kind:'reanalysis',minimum:2}]},met={id:'met',daily:[{date:'2026-12-03',kind:'forecast',minimum:-2}]};
 const dates=['2026-12-01','2026-12-03'];const a=mainRows([history,met],{id:'average',daily:[]},{provider:'average'},dates),b=mainRows([history,met],{}, {provider:'met'},dates);
 assert.deepEqual(a[0],b[0]);assert.equal(b[1].sourceId,'met');assert.equal(mainRows([history,met],{}, {provider:'gfs'},dates).length,1);
});
