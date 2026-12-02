import {buildConsensus} from './consensus.mjs';
import {aggregate,localParts} from './weather.mjs';

/** Equal-weight arithmetic mean of the same fresh, deduplicated model members. */
export function buildModelAverage(sources,settings,now=Date.now()){
 const median=buildConsensus(sources,settings,now);
 const records=median.records.map(row=>{
  const average=row.members.length?row.members.reduce((sum,m)=>sum+m.value,0)/row.members.length:null;
  const rain=row.members.map(m=>sources.find(s=>s.id===m.source_id)?.records.find(r=>Date.parse(r.time)===Date.parse(row.time))?.precipitation).filter(v=>typeof v==='number'&&Number.isFinite(v));
  return {...row,temperature:average,average,precipitation:rain.length?rain.reduce((a,b)=>a+b,0)/rain.length:null};
 });
 const daily=aggregate(records,settings).map(day=>({...day,model_count:Math.min(...records.filter(r=>localParts(r.time).date===day.date).map(r=>r.model_count)),model_extreme_ranges:median.daily.find(d=>d.date===day.date)?.metric_ranges||{},metric_ranges:median.daily.find(d=>d.date===day.date)?.metric_ranges||{}}));
 return {...median,id:'average',name:'Průměr dostupných modelů',model:'Aritmetický průměr jedinečných modelových rodin',records,daily};
}
