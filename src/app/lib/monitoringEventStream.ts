import type { Alert, BackendLevel, FlowDataPoint } from '../context/WellControlContext';
import { operatorEventPresentation, operatorObservationPresentation } from './operatorEventPresentation.ts';
import { formatSourceDateTime, parseSourceDateMs } from './sourceTime.ts';

export type MonitoringEventKind = 'observation' | 'alarm';
/**
 * Mirrors the backend SafetyIncidentState lifecycle contract
 * (Watch/Open/Hold/Recovery/Resolved/ClosedUnresolved/Normal) projected into
 * operator-facing statuses. Never re-derive these by heuristics: `hold`
 * means the backend switched interpretation frameworks (telemetry gap /
 * hydraulic boundary / pump-rate change) while RETAINING incident identity,
 * and `watching` is the backend Watch state - not merely "level == 1".
 */
export type MonitoringLifecycleStatus =
  | 'active'
  | 'watching'
  | 'hold'
  | 'recovering'
  | 'ended'
  | 'closedUnresolved';
export type MonitoringAckStatus = 'not-required' | 'unacknowledged' | 'acknowledged';

export interface MonitoringEventStreamItem {
  id: string;
  kind: MonitoringEventKind;
  level: BackendLevel;
  currentLevel: BackendLevel;
  peakLevel: BackendLevel;
  startTime: string;
  endTime: string;
  lastTime: string;
  message: string;
  description?: string;
  lifecycleStatus: MonitoringLifecycleStatus;
  ackStatus: MonitoringAckStatus;
  duration: number;
  sampleCount: number;
  /** Canonical backend id accepted by /api/warnings/events/{id}/detail. */
  detailEventId?: string;
  /** Client-side identity used to merge events from multiple wells/sessions. */
  backendEventId?: string;
  activeSignals?: string[];
  isActive: boolean;
  sortTimestamp?: number;
  sourceAlertId?: number;
}

export type MonitoringEventFilter = 'all' | 'alarms' | 'unacknowledged';
export type MonitoringEventVisualTone = 'neutral' | 'amber' | 'orange' | 'red';

// A single L1 frame is an observation, not an operator event. Requiring the
// smallest two-frame span removes one-frame spikes while leaving the backend
// incident engine as the sole source of formal L2+ events.
const MIN_L1_OBSERVATION_SAMPLES = 2;

interface TimedPoint {
  value: FlowDataPoint;
  index: number;
  timestamp: number;
}

function safeLevel(value: unknown): BackendLevel {
  const level = Math.round(Number(value));
  return Number.isFinite(level) && level >= 0 && level <= 4 ? level as BackendLevel : 0;
}

function parseTimestamp(date: string | undefined, time: string | undefined, fallback = Number.NaN) {
  const rawTime = String(time || '').trim();
  if (!rawTime) return fallback;
  const direct = parseSourceDateMs(rawTime);
  if (direct !== null) return direct;
  const rawDate = String(date || '').trim().replaceAll('/', '-');
  const combined = rawDate ? parseSourceDateMs(`${rawDate} ${rawTime}`) : null;
  return combined ?? fallback;
}

function pointTimestamp(point: FlowDataPoint, index: number) {
  if (Number.isFinite(point.timestampMs)) return Number(point.timestampMs);
  return parseTimestamp(undefined, point.time, index);
}

function durationMs(start: number, end: number) {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(0, end - start);
}

function lifecycle(value: string | undefined, currentLevel: BackendLevel): MonitoringLifecycleStatus {
  const normalized = String(value || '').trim().toLowerCase();
  // Backend SafetyIncidentState values are matched explicitly (lowercased):
  // resolved, closedunresolved are terminal; hold keeps the incident alive
  // with interpretation frozen; watch is the advisory-only observation state.
  if (normalized === 'closedunresolved') return 'closedUnresolved';
  if (['resolved', 'closed', 'ended', 'complete', 'completed'].includes(normalized)) return 'ended';
  if (['recovering', 'recovered', 'recovery', 'cooldown', 'cooling'].includes(normalized)) return 'recovering';
  if (normalized === 'hold') return 'hold';
  if (normalized === 'watch') return 'watching';
  if (normalized === 'open') return 'active';
  return currentLevel >= 2 ? 'active' : 'ended';
}

function ackStatus(alert: Alert): MonitoringAckStatus {
  const normalized = String(alert.ackStatus || '').trim().toLowerCase();
  if (alert.acknowledged || ['acknowledged', 'acked', 'confirmed'].includes(normalized)) return 'acknowledged';
  return 'unacknowledged';
}

function alertStartTimestamp(alert: Alert, fallback: number) {
  return parseSourceDateMs(alert.startTime) ?? parseTimestamp(alert.date, alert.time, fallback);
}

function alertLastTimestamp(alert: Alert, fallback: number) {
  return parseSourceDateMs(alert.endTime || alert.lastObservedAt) ?? parseTimestamp(alert.lastDate || alert.date, alert.lastTime || alert.time, fallback);
}

export interface FrameIncident {
  incidentId?: number;
  state?: string;
  /** Engine-reported live level. During Recovery this is the engine's own
   *  (possibly 0) value — the frontend must not substitute the frame's HMI
   *  advisory level here. */
  currentLevel: BackendLevel;
  highestLevel: BackendLevel;
  /** Incident opening time — the authoritative event start; frame timestamps
   *  must never overwrite it. */
  openedAt?: string;
  firstFormalAlertAt?: string;
  lastEvidenceAt?: string;
  resolvedAt?: string;
}

/**
 * Extracts the authoritative incident facts from a realtime frame. The
 * frame-level AdvisoryLevel is an HMI value that lags the incident state (it
 * stays L3 while the incident is recovering at L0); the Incident block is the
 * only source for event identity, timestamps and the live level.
 */
export function readFrameIncident(record: unknown): FrameIncident | null {
  if (!record || typeof record !== 'object') return null;
  const source = record as Record<string, unknown>;
  const incident = (source['Incident'] ?? source['incident']) as Record<string, unknown> | undefined;
  if (!incident || typeof incident !== 'object') return null;
  const readLevel = (...keys: string[]): BackendLevel | undefined => {
    const raw = keys.map((key) => incident[key]).find((value) => value !== undefined && value !== null);
    const level = Math.round(Number(raw));
    return Number.isFinite(level) && level >= 0 && level <= 4 ? level as BackendLevel : undefined;
  };
  const readTime = (...keys: string[]): string | undefined => {
    const raw = keys.map((key) => incident[key]).find((value) => value !== undefined && value !== null && value !== '');
    return formatSourceDateTime(raw as string | number | undefined) || undefined;
  };
  const state = String(incident['State'] ?? incident['state'] ?? '').trim();
  return {
    incidentId: Number(incident['IncidentId'] ?? incident['incidentId']) || undefined,
    state: state || undefined,
    currentLevel: readLevel('CurrentLevel', 'currentLevel') ?? 0,
    highestLevel: readLevel('HighestLevel', 'highestLevel') ?? 0,
    openedAt: readTime('OpenedAt', 'openedAt'),
    firstFormalAlertAt: readTime('FirstFormalAlertAt', 'firstFormalAlertAt'),
    lastEvidenceAt: readTime('LastEvidenceAt', 'lastEvidenceAt'),
    resolvedAt: readTime('ResolvedAt', 'resolvedAt'),
  };
}

/**
 * Projects consecutive backend L1 frames into observation spans. A non-L1 frame
 * or a backend event-id change closes the span; no new detection threshold is introduced.
 *
 * Row identity must survive the lane window sliding: ids are anchored to the
 * span's first-seen sample (via `anchors`) instead of the raw window content,
 * so culling the oldest frame never remounts the row. Spans that slid out of
 * the window stay visible as "已结束" entries for a grace period (`anchors`
 * retains their last projection).
 */
export interface L1SpanAnchor {
  firstTime: string;
  firstTimestamp: number;
  lastTimestamp: number;
  lastItem: MonitoringEventStreamItem;
}

const L1_SPAN_RETENTION_MS = 10 * 60 * 1000;

export function projectL1ObservationWindows(
  flowHistory: FlowDataPoint[],
  anchors?: Map<string, L1SpanAnchor>,
  wellKey?: string,
): MonitoringEventStreamItem[] {
  const ordered: TimedPoint[] = flowHistory
    .map((value, index) => ({ value, index, timestamp: pointTimestamp(value, index) }))
    .sort((a, b) => a.timestamp - b.timestamp || a.index - b.index);
  const projected: MonitoringEventStreamItem[] = [];
  const touchedAnchors = new Set<string>();
  // A terminal observation is an audit fact, not a view of the current chart
  // window. Once it has ended, old source points remaining in a later sliding
  // window must not rebuild it with a smaller count or duration.
  const frozenTerminalAnchors = new Set<string>();
  let current: {
    eventId?: string;
    anchorKey: string;
    startTime: string;
    startTimestamp: number;
    lastTime: string;
    lastTimestamp: number;
    sampleCount: number;
    message: string;
    description?: string;
  } | null = null;

  const close = (isActive: boolean) => {
    if (!current) return;
    if (current.sampleCount < MIN_L1_OBSERVATION_SAMPLES) {
      current = null;
      return;
    }
    const suffix = `${current.anchorKey}-${current.startTimestamp}`;
    const item: MonitoringEventStreamItem = {
      id: `observation-${wellKey || 'well'}-${suffix}`,
      kind: 'observation',
      level: isActive ? 1 : 0,
      currentLevel: isActive ? 1 : 0,
      peakLevel: 1,
      // The first source frame is the canonical start. It is never replaced
      // by a later refresh; only lastTime/endTime advances with the span.
      startTime: current.startTime,
      endTime: current.lastTime,
      lastTime: current.lastTime,
      message: current.message,
      description: current.description,
      lifecycleStatus: isActive ? 'active' : 'ended',
      ackStatus: 'not-required',
      // Duration is bucketed so a same-span refresh produces an identical
      // value for 30 seconds at a time — the row then skips re-rendering.
      duration: Math.floor(durationMs(current.startTimestamp, current.lastTimestamp) / 30_000) * 30_000,
      sampleCount: current.sampleCount,
      backendEventId: current.eventId,
      isActive,
      sortTimestamp: current.startTimestamp,
    };
    anchors?.set(current.anchorKey, {
      firstTime: current.startTime,
      firstTimestamp: current.startTimestamp,
      lastTimestamp: current.lastTimestamp,
      lastItem: item,
    });
    projected.push(item);
    current = null;
  };

  ordered.forEach(({ value, timestamp }, orderedIndex) => {
    const isL1 = safeLevel(value.backendLevel) === 1;
    const eventId = String(value.eventId || '').trim() || undefined;
    const eventChanged = Boolean(current && current.eventId && eventId && current.eventId !== eventId);
    if (!isL1 || eventChanged) close(false);
    if (!isL1) return;

    const anchorKey = `${eventId || 'local'}`;
    const existingAnchor = anchors?.get(anchorKey);
    if (existingAnchor && !existingAnchor.lastItem.isActive) {
      if (!frozenTerminalAnchors.has(anchorKey)) {
        projected.push(existingAnchor.lastItem);
        frozenTerminalAnchors.add(anchorKey);
      }
      touchedAnchors.add(anchorKey);
      return;
    }

    if (!current) {
      const anchor = existingAnchor;
      // Reopening within three samples of the last sighting is the same
      // incident — reuse the anchored start so the row identity is stable.
      const continuesSpan = anchor && timestamp - anchor.lastTimestamp <= 15_000;
      const presentation = operatorObservationPresentation({
        publicLevel: 1,
        eventTitle: value.eventTitle,
        physicalDescription: value.eventDescription,
        abnormalParameters: value.abnormalParameters,
      });
      current = {
        eventId,
        anchorKey,
        startTime: continuesSpan ? anchor.firstTime : value.time,
        startTimestamp: continuesSpan ? anchor.firstTimestamp : timestamp,
        lastTime: value.time,
        lastTimestamp: timestamp,
        sampleCount: 1,
        message: presentation.message,
        description: presentation.description,
      };
      touchedAnchors.add(anchorKey);
    } else {
      const presentation = operatorObservationPresentation({
        publicLevel: 1,
        eventTitle: value.eventTitle,
        physicalDescription: value.eventDescription,
        abnormalParameters: value.abnormalParameters,
      });
      current.lastTime = value.time;
      current.lastTimestamp = timestamp;
      current.sampleCount += 1;
      current.eventId ||= eventId;
      if (presentation.message) current.message = presentation.message;
      if (presentation.description) current.description = presentation.description;
      touchedAnchors.add(current.anchorKey);
    }

    if (orderedIndex === ordered.length - 1) close(true);
  });
  close(false);

  // Retain spans that slid out of the lane window as ended rows for a grace
  // period — a window boundary must never make an event row vanish.
  if (anchors) {
    const present = new Set(projected.map((item) => item.id));
    const oldest = ordered.length ? ordered[0].timestamp : Number.NaN;
    [...anchors.entries()].forEach(([key, anchor]) => {
      if (!touchedAnchors.has(key)) {
        if (Number.isFinite(oldest) && anchor.lastTimestamp < oldest - L1_SPAN_RETENTION_MS) {
          anchors.delete(key);
          return;
        }
        // Retention follows the telemetry clock in both live mode and replay.
        // Comparing a source-clock coordinate with the host's UTC wall clock
        // mixes domains and can expire rows immediately or eight hours late.
        const latestSourceTimestamp = ordered.at(-1)?.timestamp;
        const retentionExpired = latestSourceTimestamp !== undefined
          && latestSourceTimestamp - anchor.lastTimestamp > L1_SPAN_RETENTION_MS;
        if (!retentionExpired && !present.has(anchor.lastItem.id)) {
          projected.push({
            ...anchor.lastItem,
            lifecycleStatus: 'ended',
            isActive: false,
            currentLevel: 0,
            level: 0,
          });
          present.add(anchor.lastItem.id);
        }
      }
    });
    projected.sort((a, b) => (a.sortTimestamp || 0) - (b.sortTimestamp || 0));
  }
  return projected;
}

/** Keeps the existing L2+ queue boundary while aggregating snapshots by backend event id. */
let alarmProjectionCache: { source: Alert[]; result: MonitoringEventStreamItem[] } | null = null;

export function projectAlarmEvents(alerts: Alert[]): MonitoringEventStreamItem[] {
  // alerts keeps its array identity between frame updates, so the cache holds
  // item references stable across renders — alarm rows skip re-rendering while
  // only their bucketed duration (30s granularity) actually changes.
  if (alarmProjectionCache && alarmProjectionCache.source === alerts) return alarmProjectionCache.result;
  const groups = new Map<string, Alert[]>();
  alerts.forEach((alert, index) => {
    const currentLevel = safeLevel(alert.currentBackendLevel ?? alert.backendLevel);
    const peakLevel = safeLevel(alert.peakBackendLevel ?? alert.backendLevel);
    if (Math.max(currentLevel, peakLevel) < 2) return;
    // A formal alarm needs continuity. The first raw SSE frame is only a
    // candidate; keep it out of the operator event list until a second frame
    // confirms the same backend event identity. Terminal lifecycle records
    // are also subject to this rule so a transition cannot appear as a
    // one-frame alarm.
    const observedSamples = Math.max(0, Math.round(Number(alert.count) || 0));
    if (observedSamples < 2) return;
    const backendEventId = String(alert.backendEventId || '').trim() || `local-${alert.id}-${index}`;
    const group = groups.get(backendEventId) || [];
    group.push(alert);
    groups.set(backendEventId, group);
  });

  const items = [...groups.entries()].map(([backendEventId, group], groupIndex) => {
    const ordered = group
      .map((alert, index) => ({ alert, index, last: alertLastTimestamp(alert, index) }))
      .sort((a, b) => a.last - b.last || a.index - b.index);
    const latest = ordered.at(-1)!.alert;
    const clientPrefix = latest.wellId ? `${latest.wellId}:` : '';
    const detailEventId = String(latest.code || '').trim()
      || (clientPrefix && backendEventId.startsWith(clientPrefix)
        ? backendEventId.slice(clientPrefix.length)
        : backendEventId);
    const starts = group.map((alert, index) => alertStartTimestamp(alert, index));
    const lasts = group.map((alert, index) => alertLastTimestamp(alert, starts[index]));
    const startTimestamp = Math.min(...starts);
    const lastTimestamp = Math.max(...lasts);
    const latestCurrentLevel = safeLevel(latest.currentBackendLevel ?? latest.backendLevel);
    const peakLevel = group.reduce<BackendLevel>((peak, alert) => (
      Math.max(peak, safeLevel(alert.peakBackendLevel ?? alert.backendLevel), safeLevel(alert.backendLevel)) as BackendLevel
    ), 0);
    const normalizedLifecycle = lifecycle(latest.lifecycleStatus || latest.eventState, latestCurrentLevel);
    // A held incident is still OPEN: the backend retains its identity and the
    // operator warning while interpretation is frozen (telemetry gap /
    // hydraulic boundary). Recovery is also not resolved — the frontend must
    // not downgrade the engine-reported level to 0; only terminal lifecycles
    // clear the live level.
    const isTerminal = normalizedLifecycle === 'ended' || normalizedLifecycle === 'closedUnresolved';
    const isActive = normalizedLifecycle === 'active' || normalizedLifecycle === 'hold';
    const currentLevel = isTerminal ? 0 : latestCurrentLevel;

    const presentation = operatorEventPresentation({
      publicLevel: latestCurrentLevel,
      eventTitle: latest.title,
      physicalDescription: latest.description,
      primaryParameter: latest.primaryParameter,
      activeSignals: latest.activeSignals,
    }, latestCurrentLevel);
    const canonicalStart = formatSourceDateTime(startTimestamp);
    const canonicalEnd = formatSourceDateTime(lastTimestamp);
    return {
      id: `alarm-${backendEventId}`,
      kind: 'alarm' as const,
      level: currentLevel,
      currentLevel,
      peakLevel,
      startTime: canonicalStart,
      endTime: canonicalEnd,
      lastTime: canonicalEnd,
      message: presentation.title,
      description: presentation.description,
      lifecycleStatus: normalizedLifecycle,
      ackStatus: ackStatus(latest),
      duration: Math.floor(durationMs(startTimestamp, lastTimestamp) / 30_000) * 30_000,
      sampleCount: Math.max(1, ...group.map((alert) => Number(alert.count) || 1)),
      detailEventId,
      backendEventId,
      activeSignals: latest.activeSignals,
      isActive,
      sortTimestamp: startTimestamp + groupIndex * 0,
      sourceAlertId: latest.id,
    };
  }).sort((a, b) => (a.sortTimestamp || 0) - (b.sortTimestamp || 0));
  const result = items;
  alarmProjectionCache = { source: alerts, result };
  return result;
}

export function mergeMonitoringEvents(
  observations: MonitoringEventStreamItem[],
  alarms: MonitoringEventStreamItem[],
): MonitoringEventStreamItem[] {
  const alarmEventIds = new Set(alarms.map((item) => item.backendEventId).filter(Boolean));
  const uniqueObservations = new Map<string, MonitoringEventStreamItem>();
  observations.forEach((item) => {
    if (item.backendEventId && alarmEventIds.has(item.backendEventId)) return;
    const key = item.backendEventId ? `backend:${item.backendEventId}` : item.id;
    const previous = uniqueObservations.get(key);
    if (!previous) {
      uniqueObservations.set(key, item);
      return;
    }
    uniqueObservations.set(key, {
      ...previous,
      endTime: item.endTime,
      lastTime: item.lastTime,
      duration: Math.max(previous.duration, item.duration),
      sampleCount: previous.sampleCount + item.sampleCount,
      lifecycleStatus: item.lifecycleStatus,
      isActive: item.isActive,
    });
  });

  return [...uniqueObservations.values(), ...alarms].sort((a, b) => {
    const left = a.sortTimestamp ?? parseTimestamp(undefined, a.startTime, 0);
    const right = b.sortTimestamp ?? parseTimestamp(undefined, b.startTime, 0);
    return left - right || a.id.localeCompare(b.id);
  });
}

export function filterMonitoringEvents(items: MonitoringEventStreamItem[], filter: MonitoringEventFilter) {
  if (filter === 'alarms') return items.filter((item) => item.kind === 'alarm');
  if (filter === 'unacknowledged') return items.filter((item) => item.kind === 'alarm' && item.ackStatus === 'unacknowledged');
  return items;
}

/**
 * Keeps the realtime sidebar compact without hiding an incident that still
 * requires live attention. Ended observations/alarms are a newest-first
 * window; active incidents remain visible until the backend ends them.
 */
export function selectRecentMonitoringEvents(
  items: MonitoringEventStreamItem[],
  limit = 8,
): MonitoringEventStreamItem[] {
  const safeLimit = Math.max(1, Math.round(limit));
  if (items.length <= safeLimit) return items;
  const selected = new Set(items.filter((item) => item.isActive).map((item) => item.id));
  for (let index = items.length - 1; index >= 0 && selected.size < safeLimit; index -= 1) {
    selected.add(items[index].id);
  }
  return items.filter((item) => selected.has(item.id));
}

export function monitoringEventVisualTone(item: MonitoringEventStreamItem): MonitoringEventVisualTone {
  if (item.kind === 'observation' || !item.isActive) return 'neutral';
  if (item.currentLevel >= 4) return 'red';
  if (item.currentLevel === 3) return 'orange';
  return 'amber';
}

/** Level used by both the row badge and the stream header counters. */
export function monitoringEventDisplayLevel(item: MonitoringEventStreamItem): BackendLevel {
  if (item.kind === 'observation') return 1;
  return item.isActive ? item.currentLevel : item.peakLevel;
}

export interface FollowLatestState {
  isFollowing: boolean;
  newEventCount: number;
  itemCount: number;
}

export function updateFollowLatestForScroll(state: FollowLatestState, isAtBottom: boolean): FollowLatestState {
  return isAtBottom
    ? { ...state, isFollowing: true, newEventCount: 0 }
    : { ...state, isFollowing: false };
}

export function updateFollowLatestForItems(state: FollowLatestState, itemCount: number) {
  const added = Math.max(0, itemCount - state.itemCount);
  return {
    state: {
      isFollowing: state.isFollowing,
      newEventCount: state.isFollowing ? 0 : state.newEventCount + added,
      itemCount,
    },
    shouldScroll: state.isFollowing && added > 0,
  };
}

export function restoreFollowLatest(state: FollowLatestState): FollowLatestState {
  return { ...state, isFollowing: true, newEventCount: 0 };
}
