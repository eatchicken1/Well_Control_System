export interface HistoryReplayRuntimeIdentity {
  sessionCode?: string;
  shouldAutoRestore?: boolean;
  runtimeStopReason?: string;
  backendRuntimeStatus?: string;
  pausedSampleTime?: string | null;
}

const TERMINAL_BACKEND_STATES = new Set(['completed', 'stopped', 'faulted']);

/**
 * Reattach only a replay that this browser explicitly started and still owns.
 * Discovery alone must never make an idle history page begin replaying.
 */
export function canReattachHistoryReplay(
  runtime: HistoryReplayRuntimeIdentity | null | undefined,
  activeSessionCode: string,
) {
  if (!runtime || !activeSessionCode || runtime.sessionCode !== activeSessionCode) return false;
  if (runtime.shouldAutoRestore === false || runtime.pausedSampleTime) return false;
  if (runtime.runtimeStopReason === 'ManualBackendStop') return false;
  return !TERMINAL_BACKEND_STATES.has(String(runtime.backendRuntimeStatus || '').toLowerCase());
}

/** The authenticated active-replay endpoint supplies ownership after a reload. */
export function canRestoreActiveHistoryReplay(
  runtime: HistoryReplayRuntimeIdentity | null | undefined,
  sessionCode: string,
) {
  return Boolean(sessionCode) && (!runtime?.sessionCode || canReattachHistoryReplay(runtime, sessionCode));
}
