export const forecastOptions=[['average','Průměr dostupných modelů'],['aladin','ČHMÚ – ALADIN'],['met','Yr.no'],['openmeteo','ECMWF'],['icon','ICON'],['gfs','GFS']];
export const defaults={provider:'average',period:'all',range:7,showRange:true,extra:[]};
export function normalizeFilters(value={}){return {provider:forecastOptions.some(([id])=>id===value.provider)?value.provider:'average',period:['all','history','forecast'].includes(value.period)?value.period:'all',range:[1,3,7,14,28].includes(value.range)?value.range:7,showRange:value.showRange!==false,extra:Array.isArray(value.extra)?value.extra.filter(id=>[...forecastOptions.map(([id])=>id),'consensus','chmi'].includes(id)):[]};}
export function historicalSource(sources,id='era5'){return sources.find(s=>s.id===id);}
/** Select a whole daily row so measurement and reanalysis never share a label. */
export function historicalDay(sources,date,id='era5'){
 const find=source=>source?.daily.find(d=>d.date===date&&(d.kind==='observation'||d.kind==='reanalysis'));
 const primary=historicalSource(sources,id),row=find(primary);
 const measured=id==='era5'?sources.find(s=>s.id==='chmi'):undefined,fallback=find(measured);
 const score=d=>['day_max','day_min','night_min'].filter(k=>Number.isFinite(d?.[k])).length;
 if(fallback&&(!row||score(fallback)>score(row)))return {...fallback,sourceId:measured.id};
 return row?{...row,sourceId:primary.id}:undefined;
}
export function selectedSource(sources,average,id){return id==='average'?average:sources.find(s=>s.id===id);}
export function mainRows(sources,average,state,dates,historyId='era5'){
 const forecast=selectedSource(sources,average,state.provider);
 const history=dates.map(date=>historicalDay(sources,date,historyId)).filter(Boolean);
 return [...history,...(forecast?.daily||[]).filter(d=>dates.includes(d.date)&&d.kind==='forecast').map(d=>({...d,sourceId:forecast.id}))].sort((a,b)=>a.date.localeCompare(b.date));
}
