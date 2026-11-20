/** A paused replay cache is usable only for its owner, well, mode and exact session. */
export interface CachedHistoryRuntime {
  wellId: string;
  monitoringMode: string;
  sessionCode?: string | null;
  pausedSampleTime?: string | null;
  isRunning: boolean;
}
export interface CachedHistorySnapshot {
  sessionCode: string | null;
  currentSampleTime: string;
  flowHistory: unknown[];
  pressureHistory: unknown[];
}
export interface PausedHistoryCache<R extends CachedHistoryRuntime, S extends CachedHistorySnapshot> {
  ownerId: string;
  wellId: string;
  runtime: R;
  snapshot: S;
}
export function isValidPausedHistoryCache<R extends CachedHistoryRuntime, S extends CachedHistorySnapshot>(
  entry: PausedHistoryCache<R, S>, ownerId: string, wellId: string,
): boolean {
  const runtime = entry?.runtime;
  const snapshot = entry?.snapshot;
  return Boolean(ownerId && wellId && entry?.ownerId === ownerId && entry?.wellId === wellId
    && runtime?.wellId === wellId && runtime?.monitoringMode === 'historyReplay'
    && runtime.isRunning === false && runtime.pausedSampleTime
    && runtime.sessionCode && snapshot?.sessionCode === runtime.sessionCode
    && (snapshot.currentSampleTime || snapshot.flowHistory?.length || snapshot.pressureHistory?.length));
}
