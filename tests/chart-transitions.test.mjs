import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceTransitions } from '../src/scripts/chart-transitions.mjs';
const hour=3600000;
const source=(id,points)=>({id,name:id,color:id,step:hour,points:points.map(([x,y])=>({x:x*hour,y}))});
test('adjacent real samples connect across sources with original values and identity',()=>{
 const edges=sourceTransitions([source('era5',[[0,2],[1,1]]),source('chmi',[[2,-3],[3,-4]])],x=>x<2*hour?'era5':'chmi');
 assert.equal(edges.length,1);
 assert.deepEqual(edges[0].map(p=>[p.x,p.y,p.sourceId]),[[hour,1,'era5'],[2*hour,-3,'chmi']]);
});
test('missing samples and same-source samples never create transition bridges',()=>{
 assert.equal(sourceTransitions([source('era5',[[0,2],[1,1]]),source('chmi',[[2,null],[3,-4]])],x=>x<2*hour?'era5':'chmi').length,0);
 assert.equal(sourceTransitions([source('era5',[[0,2],[1,1]])],()=> 'era5').length,0);
});
test('hourly reanalysis can hand over to the first actual ten-minute observation',()=>{
 const measured={...source('chmi',[[1,-3],[1+1/6,-4]]),step:hour/6};
 assert.equal(sourceTransitions([source('era5',[[0,2]]),measured],x=>x<hour?'era5':'chmi').length,1);
});
test('recent last measurement connects to first forecast despite collection lag',()=>{
 const measured={...source('chmi',[[0,-4],[1,-4.2]]),kind:'observation'};
 const forecast={...source('average',[[3,-4.8],[4,-5.1]]),kind:'forecast'};
 const edges=sourceTransitions([measured,forecast],x=>x<3*hour?'chmi':'average');
 assert.equal(edges.length,1);
 assert.deepEqual(edges[0].map(p=>[p.x,p.y]),[[hour,-4.2],[3*hour,-4.8]]);
 // The connection adds no invented samples and does not change either series.
 assert.equal(measured.points.length,2);assert.equal(forecast.points.length,2);
});
test('stale measurements and gaps within a measured series remain disconnected',()=>{
 const measured={...source('chmi',[[0,-4],[1,-4.2]]),kind:'observation'};
 const forecast={...source('average',[[5,-4.8]]),kind:'forecast'};
 assert.equal(sourceTransitions([measured,forecast],x=>x<5*hour?'chmi':'average').length,0);
 assert.equal(sourceTransitions([source('chmi',[[0,-4],[3,-5]])],()=> 'chmi').length,0);
});
