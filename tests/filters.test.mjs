import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeFilters,mainRows,forecastOptions,historicalDay} from '../src/scripts/filters.mjs';

test('missing and partial ERA5 days use measured daily rows with their actual provenance',()=>{
 const date='2026-11-28';
 const measured={date,kind:'observation',day_max:1.2,day_min:-2,night_min:-7.2,coverage:{complete:true}};
 const era5={id:'era5',daily:[]},chmi={id:'chmi',daily:[measured]};
 const sources=[era5,chmi];
 assert.deepEqual(historicalDay(sources,date),{...measured,sourceId:'chmi'});
 era5.daily=[{date,kind:'reanalysis',day_max:null,day_min:null,night_min:null}];
 assert.equal(historicalDay(sources,date).sourceId,'chmi');
 const rows=mainRows(sources,{id:'average',daily:[]},{provider:'average'},[date]);
 assert.equal(rows.length,1);assert.equal(rows[0].kind,'observation');assert.equal(rows[0].night_min,-7.2);
 era5.daily=[{date,kind:'reanalysis',day_max:2,day_min:1,night_min:-3}];
 assert.equal(historicalDay(sources,date).sourceId,'era5');
 assert.equal(historicalDay(sources,date,'chmi').sourceId,'chmi');
 assert.equal(historicalDay(sources,'2026-11-29'),undefined);
});
test('default filters and persisted settings are validated',()=>{assert.equal(normalizeFilters().provider,'average');assert.equal(normalizeFilters({provider:'era5',period:'bad'}).provider,'average');const s={provider:'met',period:'history',range:14,showRange:false,extra:['icon']};assert.deepEqual(normalizeFilters(JSON.parse(JSON.stringify(s))),s);assert.equal(forecastOptions.length,6)});
test('changing forecast preserves identical historical export rows and never substitutes another forecast',()=>{
 const history={id:'era5',daily:[{date:'2026-12-01',kind:'reanalysis',minimum:2}]},met={id:'met',daily:[{date:'2026-12-03',kind:'forecast',minimum:-2}]};
 const dates=['2026-12-01','2026-12-03'];const a=mainRows([history,met],{id:'average',daily:[]},{provider:'average'},dates),b=mainRows([history,met],{}, {provider:'met'},dates);
 assert.deepEqual(a[0],b[0]);assert.equal(b[1].sourceId,'met');assert.equal(mainRows([history,met],{}, {provider:'gfs'},dates).length,1);
});
