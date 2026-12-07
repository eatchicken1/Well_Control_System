const scaleNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2, useGrouping: false });

export const formatScale = (value: number) => scaleNumber.format(value === 0 ? 0 : value);

export function measurementBounds(low: number, high: number): [number, number] {
  const padding = Math.max((high - low) * .08, Math.max(Math.abs(low), Math.abs(high)) * .005, .005);
  const idealStep = Math.max(.01, (high - low + 2 * padding) / 4);
  const order = 10 ** Math.floor(Math.log10(idealStep));
  const step = ([1, 2, 5, 10].find(factor => factor * order >= idealStep) ?? 10) * order;
  const first = low >= 0 ? Math.max(0, Math.floor((low - padding) / step)) : Math.floor((low - padding) / step);
  const last = Math.ceil((high + padding) / step);
  const intervals = Math.max(2, last - first);
  // Two equal halves give the middle tick the same precision as the endpoints.
  const end = first + intervals + intervals % 2;
  return [Number((first * step).toFixed(2)), Number((end * step).toFixed(2))];
}

export function middleScaleLabel(min: number, max: number) {
  const midpoint = (min + max) / 2;
  return Math.abs(midpoint * 100 - Math.round(midpoint * 100)) < 1e-7 ? formatScale(midpoint) : '';
}

const stepsSeconds = [1, 2, 5, 10, 15, 20, 30, 60, 120, 180, 300, 600, 900, 1800, 3600];

export function timeTicks(start: number, end: number) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  const idealSeconds = (end - start) / 6000;
  const interval = (stepsSeconds.find(seconds => seconds >= idealSeconds) ?? Math.ceil(idealSeconds / 3600) * 3600) * 1000;
  const ticks: number[] = [];
  for (let tick = Math.ceil(start / interval) * interval; tick <= end; tick += interval) ticks.push(tick);
  return ticks;
}
