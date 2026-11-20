import assert from 'node:assert/strict';
import test from 'node:test';
import type { Alert, FlowDataPoint } from '../context/WellControlContext.tsx';
import {
  mergeMonitoringEvents,
  monitoringEventDisplayLevel,
  monitoringEventVisualTone,
  projectAlarmEvents,
  projectL1ObservationWindows,
  restoreFollowLatest,
  selectRecentMonitoringEvents,
  updateFollowLatestForItems,
  updateFollowLatestForScroll,
  type MonitoringEventStreamItem,
} from './monitoringEventStream.ts';

function flow(time: string, backendLevel: 0 | 1 | 2 = 1, eventId: string | null = 'observation-1'): FlowDataPoint {
  return { time, backendLevel, eventId, flowIn: 0, flowOut: 0 };
}

test('alarm stream duration and labels use full source timestamps rather than shifted display fragments', () => {
  const [item] = projectAlarmEvents([alert({ startTime: '2025-08-24T00:16:00+08:00',
    lastObservedAt: '2025-08-24T00:32:45+08:00', date: '2025-08-24', time: '00:16:00',
    lastDate: '2025-08-24', lastTime: '08:32:45', count: 10 })]);
  assert.equal(item.duration, 16.5 * 60_000); // existing 30-second display bucket
  assert.equal(item.startTime, '2025-08-24 00:16:00');
  assert.equal(item.lastTime, '2025-08-24 00:32:45');
});

function alert(overrides: Partial<Alert> = {}): Alert {
  return {
    id: 1,
    date: '2026-08-13',
    time: '10:02:00',
    lastDate: '2026-08-13',
    lastTime: '10:03:00',
    level: 'warning',
    message: '出口流量持续异常',
    acknowledged: false,
    backendEventId: 'alarm-1',
    currentBackendLevel: 2,
    backendLevel: 2,
    peakBackendLevel: 2,
    formalEvalLevel: 2,
    peakFormalEvalLevel: 2,
    activeSignals: ['flow'],
    eventState: 'active',
    pumpState: 'Drilling',
    count: 3,
    ...overrides,
  };
}

test('single L1 frame is not projected as an event', () => {
  assert.equal(projectL1ObservationWindows([flow('2026-08-13 10:00:00')]).length, 0);
});

test('L1IsNeutralObservation', () => {
  const [item] = projectL1ObservationWindows([
    flow('2026-08-13 10:00:00'),
    flow('2026-08-13 10:00:30'),
  ]);
  assert.equal(item.kind, 'observation');
  assert.equal(monitoringEventVisualTone(item), 'neutral');
});

test('L1DoesNotEnterBackendAlertQueue', () => {
  assert.deepEqual(projectAlarmEvents([alert({ currentBackendLevel: 1, backendLevel: 1, peakBackendLevel: 1 })]), []);
});

test('BackendHoldStateKeepsTheIncidentLive', () => {
  // A held L2+ event is still open: backend retains incident identity while
  // interpretation is frozen. It must not fall into the level-based
  // active/ended fallback (which previously showed it as a plain active row).
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 2,
    backendLevel: 2,
    peakBackendLevel: 2,
    eventState: 'Hold',
    lifecycleStatus: 'hold',
  })]);
  assert.equal(item.lifecycleStatus, 'hold');
  assert.equal(item.isActive, true);
  assert.equal(item.currentLevel, 2);
});

test('ClosedUnresolvedIsTerminalNotActive', () => {
  // Previously 'closedunresolved' matched no branch and an L2+ event fell
  // back to 'active' - showing a closed-unresolved incident as ongoing.
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 2,
    backendLevel: 2,
    peakBackendLevel: 3,
    eventState: 'ClosedUnresolved',
    lifecycleStatus: 'closedunresolved',
  })]);
  assert.equal(item.lifecycleStatus, 'closedUnresolved');
  assert.equal(item.isActive, false);
  assert.equal(item.currentLevel, 0);
});

test('WatchStateMapsToObservationLifecycle', () => {
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 2,
    backendLevel: 2,
    peakBackendLevel: 2,
    eventState: 'Watch',
    lifecycleStatus: 'watch',
  })]);
  assert.equal(item.lifecycleStatus, 'watching');
});

test('L1AndL2AppearInSameChronologicalStream', () => {
  const observations = projectL1ObservationWindows([
    flow('2026-08-13 10:00:00'),
    flow('2026-08-13 10:00:30'),
    flow('2026-08-13 10:01:00', 0),
  ]);
  const merged = mergeMonitoringEvents(observations, projectAlarmEvents([alert()]));
  assert.deepEqual(merged.map((item) => item.kind), ['observation', 'alarm']);
});

test('SameBackendEventIdProducesOneRow', () => {
  const projected = projectAlarmEvents([
    alert({ id: 1, lastTime: '10:03:00', currentBackendLevel: 2 }),
    alert({ id: 2, lastTime: '10:04:00', currentBackendLevel: 3, backendLevel: 3, peakBackendLevel: 3 }),
  ]);
  assert.equal(projected.length, 1);
  assert.equal(projected[0].currentLevel, 3);
  assert.equal(projected[0].lastTime, '2026-08-13 10:04:00');
});

test('monitoring row keeps client merge identity separate from detail route id', () => {
  const [item] = projectAlarmEvents([alert({
    wellId: 'J001',
    code: 'rt_000004',
    backendEventId: 'J001:rt_000004',
  })]);
  assert.equal(item.backendEventId, 'J001:rt_000004');
  assert.equal(item.detailEventId, 'rt_000004');
});

test('monitoring row can recover detail route id from a well-prefixed merge key', () => {
  const [item] = projectAlarmEvents([alert({
    wellId: 'J001',
    code: undefined,
    backendEventId: 'J001:rt_000005',
  })]);
  assert.equal(item.detailEventId, 'rt_000005');
});

test('SameBackendEventIdProducesOneRow across L1 and L2 projections', () => {
  const observations = projectL1ObservationWindows([
    flow('2026-08-13 10:00:00', 1, 'shared-event'),
    flow('2026-08-13 10:00:30', 1, 'shared-event'),
    flow('2026-08-13 10:01:00', 0),
  ]);
  const alarms = projectAlarmEvents([alert({ backendEventId: 'shared-event' })]);
  const merged = mergeMonitoringEvents(observations, alarms);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].kind, 'alarm');
});

test('L2UsesAlarmVisualPriority', () => {
  const [item] = projectAlarmEvents([alert()]);
  assert.equal(item.kind, 'alarm');
  assert.equal(monitoringEventVisualTone(item), 'amber');
});

test('RecoveredL4DoesNotRemainFullRedActiveRow', () => {
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 0,
    backendLevel: 0,
    peakBackendLevel: 4,
    lifecycleStatus: 'ended',
  })]);
  assert.equal(item.isActive, false);
  assert.equal(monitoringEventVisualTone(item), 'neutral');
});

test('ended alarm normalizes current urgency while preserving peak', () => {
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 4,
    backendLevel: 4,
    peakBackendLevel: 4,
    lifecycleStatus: 'ended',
  })]);
  assert.equal(item.currentLevel, 0);
  assert.equal(item.peakLevel, 4);
  assert.equal(monitoringEventVisualTone(item), 'neutral');
  assert.equal(monitoringEventDisplayLevel(item), 4);
});

test('PeakLevelIsPreservedSeparatelyFromCurrentLevel', () => {
  const [item] = projectAlarmEvents([alert({ currentBackendLevel: 2, backendLevel: 2, peakBackendLevel: 4 })]);
  assert.equal(item.currentLevel, 2);
  assert.equal(item.peakLevel, 4);
});

test('UserScrollPausesAutoFollow', () => {
  const next = updateFollowLatestForScroll({ isFollowing: true, newEventCount: 0, itemCount: 3 }, false);
  assert.equal(next.isFollowing, false);
});

test('NewEventsDoNotStealScrollPosition', () => {
  const result = updateFollowLatestForItems({ isFollowing: false, newEventCount: 0, itemCount: 3 }, 5);
  assert.equal(result.shouldScroll, false);
  assert.equal(result.state.newEventCount, 2);
});

test('FollowLatestRestoresAutoScroll', () => {
  const restored = restoreFollowLatest({ isFollowing: false, newEventCount: 4, itemCount: 8 });
  const result = updateFollowLatestForItems(restored, 9);
  assert.equal(restored.isFollowing, true);
  assert.equal(restored.newEventCount, 0);
  assert.equal(result.shouldScroll, true);
});

test('EmptyStateOnlyWhenNoObservationAndNoAlarm', () => {
  assert.equal(mergeMonitoringEvents([], []).length, 0);
  assert.equal(mergeMonitoringEvents(projectL1ObservationWindows([flow('2026-08-13 10:00:00')]), []).length, 0);
  assert.equal(mergeMonitoringEvents([], projectAlarmEvents([alert()])).length, 1);
});

test('L1DoesNotRequireAck', () => {
  const [item] = projectL1ObservationWindows([
    flow('2026-08-13 10:00:00'),
    flow('2026-08-13 10:00:30'),
  ]);
  assert.equal(item.ackStatus, 'not-required');
});

test('consecutive L1 frames form one span and non-L1 closes it', () => {
  const items = projectL1ObservationWindows([
    flow('2026-08-13 10:00:00'),
    flow('2026-08-13 10:00:30'),
    flow('2026-08-13 10:01:00', 0),
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0].sampleCount, 2);
  assert.equal(items[0].lifecycleStatus, 'ended');
});

test('ended L1 span keeps its frame count when the chart window slides', () => {
  const anchors = new Map();
  const firstWindow = projectL1ObservationWindows([
    flow('2026-08-13 10:00:00', 1, 'terminal-observation'),
    flow('2026-08-13 10:00:30', 1, 'terminal-observation'),
    flow('2026-08-13 10:01:00', 1, 'terminal-observation'),
    flow('2026-08-13 10:01:30', 0),
  ], anchors, 'J001');
  const slidWindow = projectL1ObservationWindows([
    flow('2026-08-13 10:00:30', 1, 'terminal-observation'),
    flow('2026-08-13 10:01:00', 1, 'terminal-observation'),
    flow('2026-08-13 10:01:30', 0),
    flow('2026-08-13 10:02:00', 0),
  ], anchors, 'J001');

  assert.equal(firstWindow[0].lifecycleStatus, 'ended');
  assert.equal(firstWindow[0].sampleCount, 3);
  assert.equal(slidWindow[0].lifecycleStatus, 'ended');
  assert.equal(slidWindow[0].sampleCount, 3);
});

test('historical replay retains a recent observation by source time rather than the host clock', () => {
  const anchors = new Map();
  const first = projectL1ObservationWindows([
    flow('2019-05-31 17:00:00',1,'historic-watch'),
    flow('2019-05-31 17:00:30',1,'historic-watch'),
    flow('2019-05-31 17:01:00',0),
  ],anchors,'well-1');
  const next = projectL1ObservationWindows([
    flow('2019-05-31 17:01:00',0),flow('2019-05-31 17:02:00',0),
  ],anchors,'well-1');
  assert.equal(first.length,1);
  assert.ok(next.some(item=>item.id===first[0].id));
});

test('recent sidebar keeps active acknowledged incidents while older ended events are trimmed', () => {
  const ended = Array.from({ length: 9 }, (_, index): MonitoringEventStreamItem => ({
    id: `ended-${index}`,
    kind: 'alarm',
    level: 0,
    currentLevel: 0,
    peakLevel: 2,
    startTime: `2026-08-13 10:${String(index).padStart(2, '0')}:00`,
    endTime: `2026-08-13 10:${String(index).padStart(2, '0')}:30`,
    lastTime: `2026-08-13 10:${String(index).padStart(2, '0')}:30`,
    message: `ended ${index}`,
    lifecycleStatus: 'ended',
    ackStatus: 'acknowledged',
    duration: 30_000,
    sampleCount: 2,
    isActive: false,
  }));
  const active = {
    ...ended[0],
    id: 'active-acknowledged',
    message: 'active acknowledged',
    lifecycleStatus: 'active' as const,
    currentLevel: 2 as const,
    level: 2 as const,
    isActive: true,
  };

  const visible = selectRecentMonitoringEvents([active, ...ended], 8);
  assert.equal(visible.length, 8);
  assert.equal(visible.some((item) => item.id === active.id), true);
  assert.equal(visible.some((item) => item.id === 'ended-0'), false);
  assert.equal(visible.some((item) => item.id === 'ended-8'), true);
});

test('visual tones encode L3 and active L4 independently of peak history', () => {
  const base: MonitoringEventStreamItem = {
    id: 'x', kind: 'alarm', level: 3, currentLevel: 3, peakLevel: 4,
    startTime: '10:00:00', endTime: '10:01:00', lastTime: '10:01:00',
    message: 'event', lifecycleStatus: 'active', ackStatus: 'unacknowledged',
    duration: 60_000, sampleCount: 2, isActive: true,
  };
  assert.equal(monitoringEventVisualTone(base), 'orange');
  assert.equal(monitoringEventVisualTone({ ...base, currentLevel: 4 }), 'red');
});
