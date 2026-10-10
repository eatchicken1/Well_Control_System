export interface QueueAlertLike {
  wellId?: string;
  backendEventId: string;
  backendLevel: number;
  peakBackendLevel?: number;
}

export interface AcknowledgementQueueAlertLike extends QueueAlertLike {
  warningId?: number;
  code?: string;
  acknowledged?: boolean;
  ackStatus?: string;
  acknowledgedAt?: string;
  acknowledgementCount?: number;
}

export interface FrameQueueCandidate {
  eventId: string;
  candidateId?: number;
  advisoryLevel?: number;
  publicLevel: number;
  formalEvalLevel: number;
  reason: string;
  activeSignals: string[];
  eventState: string;
  pumpState: string;
  timestamp: string;
  startTime?: string;
  endTime?: string;
  sampleCount?: number;
}

/** Match a warning row against the selected realtime well across backend
 * identity namespaces (standard well name, well key, and numeric id). */
export function matchesWarningResponseWell(
  row: { wellKey?: unknown; wellName?: unknown; wellId?: unknown; well_key?: unknown; well_name?: unknown; well_id?: unknown },
  well: { wellId?: unknown; wellName?: unknown },
) {
  const actual = [row.wellKey ?? row.well_key, row.wellName ?? row.well_name, row.wellId ?? row.well_id]
    .map((value) => String(value ?? '').trim())
    .filter(Boolean);
  const expected = [well.wellId, well.wellName]
    .map((value) => String(value ?? '').trim())
    .filter(Boolean);
  return expected.length > 0 && actual.some((value) => expected.includes(value));
}

/** A warning projection may enter the realtime queue only when the selected
 * well still owns an active, backend-running realtime session. */
export function acceptsRealtimeWarningScope(scope: {
  activeViewMode: string;
  currentWellId: string;
  monitoredWellIds: string[];
  monitoringMode?: string;
  sessionCode?: string;
  responseSessionCode?: string;
  runtimeActive: boolean;
  backendRunning?: boolean;
}) {
  const sessionCode = String(scope.sessionCode || '').trim();
  const responseSessionCode = String(scope.responseSessionCode || '').trim();
  return scope.activeViewMode === 'realtime'
    && scope.monitoringMode === 'realtime'
    && Boolean(scope.currentWellId)
    && scope.monitoredWellIds.includes(scope.currentWellId)
    && Boolean(sessionCode)
    && scope.runtimeActive
    && scope.backendRunning !== false
    && (!responseSessionCode || responseSessionCode === sessionCode);
}

function queueLevel(alert: QueueAlertLike) {
  return Math.max(Number(alert.backendLevel) || 0, Number(alert.peakBackendLevel ?? alert.backendLevel) || 0);
}

export function mergeQueueAlertSnapshot<T extends QueueAlertLike>(
  current: T[],
  refreshed: T[],
  wellId: string,
  limit = 120,
) {
  const refreshedIds = new Set(refreshed.map((alert) => alert.backendEventId));
  const localQueueAlerts = current.filter((alert) => {
    return alert.wellId === wellId
      && queueLevel(alert) >= 2
      && !refreshedIds.has(alert.backendEventId);
  });
  const alertsForOtherWells = current.filter((alert) => alert.wellId !== wellId);
  return [
    ...refreshed,
    ...localQueueAlerts,
    ...alertsForOtherWells,
  ].slice(0, limit);
}

/**
 * Applies a successful detail-page acknowledgement to the already rendered
 * realtime queue. The review API remains the durable authority; this avoids a
 * stale SSE frame leaving the operator-facing row marked "未确认" until the
 * next polling refresh.
 */
export function applyAcknowledgementToQueueAlerts<T extends AcknowledgementQueueAlertLike>(
  alerts: T[],
  eventId: string,
  warningId?: number,
  acknowledgedAt?: string,
) {
  const canonicalEventId = String(eventId || '').trim();
  const numericWarningId = Number(warningId);
  const hasWarningId = Number.isFinite(numericWarningId) && numericWarningId > 0;
  if (!canonicalEventId && !hasWarningId) return alerts;

  return alerts.map((alert) => {
    const matchesEvent = Boolean(canonicalEventId) && String(alert.code || '').trim() === canonicalEventId;
    const matchesWarning = hasWarningId && Number(alert.warningId) === numericWarningId;
    if (!matchesEvent && !matchesWarning) return alert;
    return {
      ...alert,
      acknowledged: true,
      ackStatus: 'acknowledged',
      acknowledgedAt: acknowledgedAt || alert.acknowledgedAt,
      acknowledgementCount: Math.max(1, Number(alert.acknowledgementCount) || 0),
    };
  });
}

export function fallbackQueueCandidateFromFrame(candidate: FrameQueueCandidate): FrameQueueCandidate | null {
  const eventId = String(candidate.eventId || '').trim();
  const advisoryLevel = Math.max(0, Math.min(4, Math.round(Number(candidate.advisoryLevel ?? candidate.publicLevel) || 0)));
  const normalizedState = String(candidate.eventState || '').trim().toLowerCase().replace(/[-\s]/g, '_');
  const terminal = normalizedState === 'resolved'
    || normalizedState === 'closedunresolved'
    || normalizedState === 'closed_unresolved';
  const lifecycleUpdate = ['watch', 'open', 'hold', 'recovery', 'recovering', 'resolved', 'closedunresolved', 'closed_unresolved'].includes(normalizedState);
  // Live SSE carries a raw frame rather than log_entries.  Keep any frame
  // with a canonical event id when it represents lifecycle state, including
  // L0 Recovery/Resolved updates; only ordinary L0 frames are ignored.
  if (!eventId || (advisoryLevel < 2 && !terminal && !lifecycleUpdate)) return null;

  return {
    ...candidate,
    eventId,
    advisoryLevel,
    publicLevel: Math.max(0, Math.min(4, Math.round(Number(candidate.publicLevel) || 0))),
    formalEvalLevel: Math.max(0, Math.min(4, Math.round(Number(candidate.formalEvalLevel) || advisoryLevel))),
    activeSignals: candidate.activeSignals.filter(Boolean),
  };
}
