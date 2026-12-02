/** Join actual endpoints at source changes; a recent observation may hand off to a forecast. */
export function sourceTransitions(series, preferredSource) {
  const slots = new Map();
  for (const source of series) for (const point of source.points) {
    if (!Number.isFinite(point.y) || source.id !== preferredSource(point.x)) continue;
    slots.set(point.x, { ...point, sourceId: source.id, sourceName: source.name, color: source.color, step: source.step, kind: source.kind });
  }
  const points = [...slots.values()].sort((a,b)=>a.x-b.x), transitions=[];
  for (let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i];
    const forecastHandoff = a.kind==='observation' && b.kind==='forecast' && b.x-a.x<=3*3600000;
    if(a.sourceId!==b.sourceId && (b.x-a.x<=a.step || forecastHandoff)) transitions.push([a,b]);
  }
  return transitions;
}
