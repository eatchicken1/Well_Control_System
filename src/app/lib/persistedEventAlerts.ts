import type { Alert, BackendLevel } from '../context/WellControlContext';
import type { WarningEventReviewItem } from '../api/warningsApi';
import { formatSourceDate, formatSourceTime, parseSourceDateMs } from './sourceTime.ts';
import { operatorEventPresentation } from './operatorEventPresentation.ts';

/**
 * The event workspace reads a *live* alert queue that only exists while a
 * realtime session is streaming. The backend, however, persists every formal
 * L2+ event in the warning-review table and keeps it queryable through
 * `/api/warnings/events` regardless of the current session state.
 *
 * This module adapts those persisted review rows into the same `Alert`
 * contract the live queue uses, so the 报警与事件 list and the `#event` detail
 * page can show real backend events even when no realtime session is running
 * (no field telemetry, a stopped well, or a historical well selected).
 */

const TERMINAL_LIFECYCLE = new Set([
  'resolved',
  'ended',
  'closed',
  'closedunresolved',
  'closed_unresolved',
]);

export interface PersistedEventScope {
  /** Well key as used by `runtime.selectedWellId` (for example `J001`). */
  wellId?: string;
  wellName?: string;
}

function safeLevel(value: unknown): BackendLevel {
  const level = Math.round(Number(value));
  return Number.isFinite(level) && level > 0 && level <= 4 ? level as BackendLevel : 0;
}

function imageLevel(level: BackendLevel): Alert['level'] {
  return level >= 4 ? 'critical' : 'warning';
}

function text(value: unknown) {
  return String(value ?? '').trim();
}

/**
 * The review table normalises well keys (`威204H494`, `磨溪019H9`, `足201H61`)
 * while the workspace identifies a well by its display key (`威204H49-4`,
 * `磨溪019-H9`, `足201H6-1`). Compare them without separators so an event is
 * never dropped from, or attributed to, the wrong well.
 */
function normalizeWellKey(value: unknown) {
  return text(value).toLowerCase().replace(/[\s_-]/g, '');
}

/**
 * Persisted rows carry the incident lifecycle in `incidentState` and the review
 * status in `status`. The operator UI treats an explicit terminal review status
 * (or a terminal incident state) as "已结束"; everything else stays active.
 */
function lifecycleOf(row: WarningEventReviewItem) {
  const incidentState = text(row.incidentState || row.candidateState).toLowerCase();
  const status = text(row.status).toLowerCase();
  const terminal = Boolean(text(row.endTime)) || TERMINAL_LIFECYCLE.has(status) || TERMINAL_LIFECYCLE.has(incidentState);
  return {
    eventState: incidentState || status || 'tracking',
    lifecycleStatus: incidentState === 'closedunresolved' ? 'closedunresolved' : terminal ? 'ended' : (incidentState || status || 'active'),
    ended: terminal,
  };
}

function splitSignals(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  return text(value).split(/[,、;；]/g).map((item) => item.trim()).filter(Boolean);
}

/**
 * Convert one persisted warning-review row into the live alert shape.
 * Returns `null` for rows without a usable identity so the queue never gains a
 * keyless row.
 */
export function persistedEventAlert(row: unknown, scope: PersistedEventScope = {}): Alert | null {
  if (!row || typeof row !== 'object') return null;
  const source = row as WarningEventReviewItem;
  const warningId = Number(source.warningId);
  const eventId = text(source.eventId) || (Number.isFinite(warningId) ? String(warningId) : '');
  if (!eventId) return null;

  const currentLevel = safeLevel(source.currentLevel);
  const peakLevel = Math.max(safeLevel(source.highestLevel), currentLevel) as BackendLevel;
  const formalLevel = Math.max(safeLevel(source.currentLevel), safeLevel(source.highestLevel)) as BackendLevel;
  const presentation = operatorEventPresentation(source, peakLevel || currentLevel);
  const { eventState, lifecycleStatus, ended } = lifecycleOf(source);

  const sourceWellKey = text(source.wellKey);
  const scopeWellKey = text(scope.wellId);
  const sourceWellName = text(source.wellName);
  // The reviewer query is already scoped to one well, so the workspace key wins.
  // Reusing the row's normalised `wellKey` made every well whose key contains a
  // separator fail the selected-well match, so its real events silently
  // disappeared from the workspace. A row naming a different well is rejected.
  if (
    scopeWellKey &&
    sourceWellKey &&
    normalizeWellKey(sourceWellKey) !== normalizeWellKey(scopeWellKey) &&
    normalizeWellKey(sourceWellName) !== normalizeWellKey(scopeWellKey)
  ) {
    return null;
  }
  const wellKey = scopeWellKey || sourceWellKey || sourceWellName;
  const wellName = sourceWellName || text(scope.wellName) || wellKey;
  const startTime = text(source.startTime);
  const endTime = text(source.endTime);

  const signals = presentation.abnormalParameters.length
    ? presentation.abnormalParameters
    : splitSignals(source.abnormalParameters).concat(splitSignals(source.activeSignals));

  return {
    id: Number.isFinite(warningId) && warningId > 0 ? Math.round(warningId) : 1,
    warningId: Number.isFinite(warningId) && warningId > 0 ? Math.round(warningId) : undefined,
    wellId: wellKey,
    wellName,
    sessionCode: text(source.sessionCode) || undefined,
    startTime: text(source.startTime),
    lastObservedAt: endTime || undefined,
    // `time`/`date` must describe the same civil clock the rest of the
    // workspace uses: the list derives elapsed time from these two fields, and
    // pairing a civil date with a raw offset-aware clock was off by the source
    // offset (an 8-hour error in every duration).
    time: formatSourceTime(startTime),
    date: formatSourceDate(startTime),
    // An unresolved event has no persisted end; reusing the start would make the
    // UI fabricate a zero-length duration.
    lastTime: ended ? formatSourceTime(endTime || startTime) : '',
    lastDate: ended ? formatSourceDate(endTime || startTime) : '',
    level: imageLevel(formalLevel || peakLevel),
    title: presentation.title,
    description: presentation.description,
    primaryParameter: presentation.primaryParameter,
    message: presentation.title,
    acknowledged: source.isAcknowledged === true,
    needsManualReview: source.needsManualReview === true,
    code: eventId,
    backendEventId: eventId,
    currentBackendLevel: currentLevel,
    backendLevel: currentLevel,
    peakBackendLevel: peakLevel,
    formalEvalLevel: formalLevel,
    peakFormalEvalLevel: peakLevel,
    activeSignals: signals,
    eventState,
    pumpState: 'Unknown',
    ackStatus: source.isAcknowledged ? 'acknowledged' : 'unacknowledged',
    acknowledgedBy: text(source.acknowledgedBy) || undefined,
    acknowledgedAt: text(source.acknowledgedAt) || undefined,
    acknowledgementCount: Math.max(0, Math.round(Number(source.acknowledgementCount) || 0)),
    count: Math.max(1, Math.round(Number(source.sampleCount) || 1)),
    lifecycleStatus,
    endTime: ended ? (endTime || undefined) : undefined,
    // Marks the row as coming from the durable review table rather than the
    // live frame stream; the workspace shows it as a "历史事件".
    persisted: true,
  } as Alert & { persisted: true };
}

/** Persisted formal events for one well, newest first. */
export function persistedEventAlerts(rows: unknown, scope: PersistedEventScope = {}): Alert[] {
  const list = Array.isArray(rows) ? rows : [];
  return list
    .map((row) => persistedEventAlert(row, scope))
    .filter((alert): alert is Alert => alert !== null)
    .filter((alert) => !scope.wellId || !alert.wellId || alert.wellId === scope.wellId)
    .sort((left, right) => {
      const leftTime = parseSourceDateMs(left.startTime || `${left.date || ''} ${left.time || ''}`.trim()) ?? 0;
      const rightTime = parseSourceDateMs(right.startTime || `${right.date || ''} ${right.time || ''}`.trim()) ?? 0;
      if (leftTime !== rightTime) return rightTime - leftTime;
      return String(right.code || '').localeCompare(String(left.code || ''));
    });
}

/**
 * Live rows win on identity collisions: they carry the freshest level/state for
 * an event that is still being tracked. Persisted rows fill the rest of the
 * history so the workspace never renders an empty queue while the backend holds
 * real events.
 */
export function mergeAlertSources(live: Alert[], persisted: Alert[]): Alert[] {
  if (!persisted.length) return live;
  if (!live.length) return persisted;
  const identity = (alert: Alert) => String(alert.code || alert.backendEventId || alert.warningId || alert.id);
  const persistedById = new Map(persisted.map(alert => [identity(alert), alert]));
  const observedAt = (alert: Alert) => parseSourceDateMs(alert.lastObservedAt || alert.endTime
    || (alert.lastDate && alert.lastTime ? `${alert.lastDate} ${alert.lastTime}` : alert.lastTime));
  const mergedLive = live.map(alert => {
    const stored = persistedById.get(identity(alert));
    if (!stored) return alert;
    const liveTime = observedAt(alert), storedTime = observedAt(stored);
    const storedNewer = liveTime !== null && storedTime !== null
      && (storedTime > liveTime || storedTime === liveTime && Boolean(stored.endTime));
    const latest = storedNewer ? { ...alert, ...stored } : alert;
    const reviewChanged = (stored.acknowledgementCount || 0) > (alert.acknowledgementCount || 0)
      || Boolean(stored.acknowledgedAt && !alert.acknowledgedAt);
    const storedReviewNewer = (stored.acknowledgementCount || 0) >= (alert.acknowledgementCount || 0);
    if (!storedNewer && !reviewChanged && ((!stored.acknowledged || alert.acknowledged) && (alert.warningId || !stored.warningId))) return alert;
    return { ...latest, warningId: alert.warningId || stored.warningId,
      acknowledged: alert.acknowledged || stored.acknowledged,
      ackStatus: alert.acknowledged || stored.acknowledged ? 'acknowledged' : alert.ackStatus,
      acknowledgedBy: storedReviewNewer ? stored.acknowledgedBy || alert.acknowledgedBy : alert.acknowledgedBy || stored.acknowledgedBy,
      acknowledgedAt: storedReviewNewer ? stored.acknowledgedAt || alert.acknowledgedAt : alert.acknowledgedAt || stored.acknowledgedAt,
      acknowledgementCount: Math.max(alert.acknowledgementCount || 0, stored.acknowledgementCount || 0),
      peakBackendLevel: Math.max(alert.peakBackendLevel || 0, stored.peakBackendLevel || 0) as BackendLevel };
  });
  const seen = new Set(live.map(identity));
  const extra = persisted.filter((alert) => {
    const key = String(alert.code || alert.backendEventId || alert.warningId || alert.id);
    return !seen.has(key);
  });
  return extra.length ? [...mergedLive, ...extra] : mergedLive.every((item,index) => item === live[index]) ? live : mergedLive;
}

/** Civil start/end strings for the detail header, tolerating missing ends. */
export function persistedEventWindow(alert: Alert | null | undefined) {
  if (!alert) return { start: '', end: '' };
  return {
    start: `${alert.date || ''} ${alert.time || ''}`.trim(),
    end: alert.endTime
      ? `${formatSourceDate(alert.endTime)} ${formatSourceTime(alert.endTime)}`.trim()
      : '',
  };
}
