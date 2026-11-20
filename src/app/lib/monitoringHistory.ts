import { formatSourceDateTime, parseSourceDateMs } from './sourceTime.ts';

/** Retain a source-time window with an independent bound on point count. */
export function retainMonitoringWindow<T extends { timestampMs?: number }>(items: T[], windowMs: number, maxPoints: number): T[] {
  const bounded = items.length > maxPoints ? items.slice(-maxPoints) : items;
  const latest = bounded.at(-1)?.timestampMs;
  if (!Number.isFinite(latest)) return bounded;
  const cutoff = Number(latest) - windowMs;
  const byTime = bounded.filter((item) => !Number.isFinite(item.timestampMs) || Number(item.timestampMs) >= cutoff);
  return byTime.length > maxPoints ? byTime.slice(-maxPoints) : byTime;
}

/** A short display window must not discard the user's available one-hour history. */
export const retainedMonitoringWindowMs = (selectedMinutes: number) => Math.max(60, selectedMinutes) * 60_000;

/** Freeze the first actual source timestamp, including the earliest frame in an initial batch. */
export function firstMonitoringSampleTime(previous: string | null | undefined, histories: Array<Array<{ timestampMs?: number }>>, sampleTime: string): string | null {
  if (previous && parseSourceDateMs(previous) !== null) return previous;
  let earliest = parseSourceDateMs(sampleTime);
  for (const history of histories) {
    for (const row of history) {
      const at = row.timestampMs;
      if (typeof at === 'number' && Number.isFinite(at) && (earliest === null || at < earliest)) earliest = at;
    }
  }
  return earliest === null ? null : formatSourceDateTime(earliest);
}
