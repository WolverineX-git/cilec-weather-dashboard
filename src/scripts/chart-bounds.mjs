const metrics = ['day_max', 'day_min', 'night_min'];

/** Include custom-drawn model ranges, which Chart.js cannot autoscale itself. */
export function dailyTemperatureBounds(days, showRanges) {
  const values = [-5, 10];
  for (const day of days) {
    for (const metric of metrics) {
      const value = day?.[metric];
      if (Number.isFinite(value)) values.push(value);
      const range = day?.metric_ranges?.[metric];
      if (showRanges && range?.count >= 2) {
        for (const endpoint of [range.minimum, range.maximum]) {
          if (Number.isFinite(endpoint)) values.push(endpoint);
        }
      }
    }
  }
  const low = Math.min(...values), high = Math.max(...values);
  const padding = Math.max(1, (high - low) * .05);
  return { suggestedMin: Math.floor(low - padding), suggestedMax: Math.ceil(high + padding) };
}
