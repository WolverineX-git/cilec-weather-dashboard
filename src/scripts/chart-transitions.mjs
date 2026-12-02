/** Join adjacent real samples at a source change; never bridge missing samples. */
export function sourceTransitions(series, preferredSource) {
  const slots = new Map();
  for (const source of series) for (const point of source.points) {
    if (!Number.isFinite(point.y) || source.id !== preferredSource(point.x)) continue;
    slots.set(point.x, { ...point, sourceId: source.id, sourceName: source.name, color: source.color, step: source.step });
  }
  const points = [...slots.values()].sort((a,b)=>a.x-b.x), transitions=[];
  for (let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i];
    if(a.sourceId!==b.sourceId && b.x-a.x<=a.step) transitions.push([a,b]);
  }
  return transitions;
}
