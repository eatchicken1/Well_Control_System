import { parseSourceDateMs, formatSourceDateTime } from '../../../src/app/lib/sourceTime.ts';

// Stream rows carry a display-only `time` and a full source timestamp.
export function monitoringTimestamp(row) {
  if (typeof row?.timestampMs === 'number' && Number.isFinite(row.timestampMs)) return row.timestampMs;
  return parseSourceDateMs(row?.sampleTime || row?.time || row?.timestamp);
}

export function monitoringRows(runtime, key = 'flowHistory') {
  return runtime?.selectedWellView?.[key] ?? runtime?.[key] ?? [];
}

export function monitoringWindowEnd(runtime) {
  const times = ['flowHistory', 'pressureHistory'].flatMap(key => monitoringRows(runtime, key).map(monitoringTimestamp)).filter(at => at !== null);
  return times.length ? Math.max(...times) : null;
}

/** One source-clock window shared by every lane and pointer. */
export function createMonitoringWindow({ rows = [], anchor = null, range = 30 } = {}) {
  const times = rows.map(monitoringTimestamp).filter(at => at !== null);
  if (!times.length) return null;
  const latest = Math.max(...times);
  const earliest = Math.min(...times);
  const parsedAnchor = parseSourceDateMs(anchor);
  const first = parsedAnchor === null ? earliest : Math.min(parsedAnchor, earliest);
  const minutes = Number.isFinite(Number(range)) && Number(range) > 0 ? Number(range) : 30;
  const start = Math.max(first, latest - minutes * 60_000);
  return { first, latest, start, end: latest, range: minutes, axisMin: 30 - minutes, axisMax: 30 };
}
export function freezeMonitoringWindow(identity, flow, pressure, anchor, currentData = {}) {
  return { identity, flow: [...flow], pressure: [...pressure], anchor: anchor || null, currentData: { ...currentData } };
}

// Every lane shares one proportional source-time mapping. A single point has
// no elapsed span and is intentionally anchored at the bottom of the lane.
export const windowMinuteAt = (window, at) => window.end === window.start ? window.axisMax
  : window.axisMin + (at - window.start) / (window.end - window.start) * window.range;
export const windowTimeAt = (window, minute) => window.end === window.start ? window.latest
  : window.start + (minute - window.axisMin) / window.range * (window.end - window.start);
export const windowPositionAt = (window, at) => window.end === window.start ? 100
  : (at - window.start) / (window.end - window.start) * 100;
export const windowCoordinateScale = (window) => window && window.end > window.start
  ? window.range * 60_000 / (window.end - window.start) : 1;

export function monitoringPoints(rows, key, windowEnd) {
  const timed = rows.map(row => ({ row, at: monitoringTimestamp(row) })).filter(item => item.at !== null).sort((a, b) => a.at - b.at);
  const window = windowEnd && typeof windowEnd === 'object' ? windowEnd : null;
  const end = window ? window.latest : (windowEnd ?? timed.at(-1)?.at);
  if (end == null) return [];
  const start = window ? window.start : end - 30 * 60_000;
  const result = [];
  for (let i = 0; i < timed.length; i++) {
    const { row, at } = timed[i];
    if (at > end || (at < start && timed[i + 1]?.at < start)) continue;
    // Every channel, the left clock and the grade lane share elapsed minutes.
    // A short or delayed channel must never stretch its samples independently.
    const minute = window ? windowMinuteAt(window, at) : 30 - (end - at) / 60_000;
    if (result.length && at - timed[i - 1].at > 30_000) {
      result.push({ value: null, minute: (result.at(-1).minute + minute) / 2, time: '' });
    }
    const raw = row[key];
    const value = raw == null || raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
    result.push({ value, minute, time: formatSourceDateTime(at), coordinateScale: windowCoordinateScale(window) });
  }
  return result;
}

// Never replace a missing hovered sample with the latest measurement.
export function monitoringPointAt(points, minute) {
  let nearest = null;
  let distance = Infinity;
  let index = -1;
  const list = points || [];
  const minuteOf = point => Array.isArray(point) ? point[1] : point?.minute;
  const observed = list.filter(point => (Array.isArray(point) ? true : point?.time) && Number.isFinite(minuteOf(point)));
  if (observed.length && (minute < minuteOf(observed[0]) || minute > minuteOf(observed.at(-1)))) return null;
  for (let i = 0; i < list.length; i++) {
    const point = list[i];
    const at = Array.isArray(point) ? point[1] : point.minute;
    const gap = Math.abs(at - minute);
    if (Number.isFinite(gap) && gap < distance) { nearest = point; distance = gap; index = i; }
  }
  const coordinateScale = Number.isFinite(nearest?.coordinateScale) && nearest.coordinateScale > 0 ? nearest.coordinateScale : 1;
  const spacing = [minuteOf(list[index]) - minuteOf(list[index - 1]), minuteOf(list[index + 1]) - minuteOf(list[index])]
    .filter(gap => Number.isFinite(gap) && gap > 0 && gap <= 0.5 * coordinateScale);
  const tolerance = spacing.length ? Math.min(...spacing) / 2 : coordinateScale / 60;
  return distance <= tolerance + 1e-7 ? nearest : null;
}
