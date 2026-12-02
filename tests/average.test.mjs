import test from 'node:test';
import assert from 'node:assert/strict';
import {buildModelAverage} from '../src/scripts/average.mjs';
const now=Date.parse('2026-12-03T00:00Z');
const model=(id,value,family=id)=>({id,name:id,model:id,model_family:family,last_success:new Date(now).toISOString(),status:'ok',mode:'production',records:[{time:new Date(now).toISOString(),temperature:value,kind:'forecast',interval_hours:1,acquired_at:new Date(now).toISOString(),issued_at:null}],daily:[]});
const settings={day_start:6,night_start:18,frost_threshold:0,cold_threshold:5};
test('arithmetic mean differs from median and deduplicates model families',()=>{
 const result=buildModelAverage([model('a',0),model('b',0),model('c',9),model('duplicate',100,'a')],settings,now);
 assert.equal(result.records[0].temperature,3);assert.equal(result.records[0].median,0);assert.equal(result.records[0].model_count,3);
});
test('unavailable forecasts never become a zero average',()=>{assert.equal(buildModelAverage([],settings,now).records.length,0)});
