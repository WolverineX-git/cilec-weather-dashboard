export const forecastOptions=[['average','Průměr dostupných modelů'],['aladin','ČHMÚ – ALADIN'],['met','Yr.no'],['openmeteo','ECMWF'],['icon','ICON'],['gfs','GFS']];
export const defaults={provider:'average',period:'all',range:7,showRange:true,extra:[]};
export function normalizeFilters(value={}){return {provider:forecastOptions.some(([id])=>id===value.provider)?value.provider:'average',period:['all','history','forecast'].includes(value.period)?value.period:'all',range:[1,3,7,14,28].includes(value.range)?value.range:7,showRange:value.showRange!==false,extra:Array.isArray(value.extra)?value.extra.filter(id=>[...forecastOptions.map(([id])=>id),'consensus','chmi'].includes(id)):[]};}
export function historicalSource(sources,id='era5'){return sources.find(s=>s.id===id);}
export function selectedSource(sources,average,id){return id==='average'?average:sources.find(s=>s.id===id);}
export function mainRows(sources,average,state,dates,historyId='era5'){
 const history=historicalSource(sources,historyId),forecast=selectedSource(sources,average,state.provider);
 return [history,forecast].filter(Boolean).flatMap(s=>s.daily.filter(d=>dates.includes(d.date)&&(s===history?d.kind!=='forecast'&&d.kind!=='archived_forecast':d.kind==='forecast')).map(d=>({...d,sourceId:s.id}))).sort((a,b)=>a.date.localeCompare(b.date));
}
