import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSourceDateMs } from '../../../src/app/lib/sourceTime.ts';
import { canonicalEventRows, projectEventLane, eventStatusLabel, eventCurrentLevel, eventPresentation, layoutLaneLabels, chartClockTicks, eventTrendPoints, eventRelativeMinute, eventStartTime, eventLaneNotice } from '../src/eventWorkspace.js';

test('failed or incomplete event synchronization is never reported as no events', () => {
  assert.equal(eventLaneNotice({ status: 'error' }, true), '事件记录同步失败');
  assert.equal(eventLaneNotice({ status: 'loading' }, true), '正在同步事件记录');
  assert.equal(eventLaneNotice({ status: 'fallback' }, true), '事件记录尚未同步');
  assert.equal(eventLaneNotice({ status: 'connected' }, true), '当前窗口暂无事件');
  assert.equal(eventLaneNotice({ status: 'connected' }, false), '尚未建立监测会话');
});

function row(id, clock, overrides = {}) {
  return [clock, '测试井', 2, '总池体积持续增加', '', '进行中', '未确认', {
    code: id, backendEventId: id, wellId: 'well-1', sessionCode: 'session-1',
    date: '2026-10-12', time: clock, currentBackendLevel: 2, peakBackendLevel: 2,
    ...overrides,
  }];
}

test('adjacent backend incidents remain separate list and detail targets', () => {
  const events = canonicalEventRows([row('session-1:candidate-1', '10:00:00'), row('session-1:candidate-2', '10:01:00')]);
  assert.equal(events.length, 2);
  assert.deepEqual(events.map(event => event[7].code), ['session-1:candidate-2', 'session-1:candidate-1']);
  assert.equal(events.some(event => event[3].includes('连续')), false);
});

const span = (id, start, overrides = {}) => ({ eventId: id, startTime: `2026-10-12 ${start}`, currentLevel: 2, highestLevel: 3, lifecycleStatus: 'open', eventTitle: '总池体积持续增加', ...overrides });

test('lane uses only the matching incident transitions, including ended incidents and L0', () => {
  const [lane] = projectEventLane({ eventSpans: [span('s:candidate-1', '10:10:00', { endTime: '2026-10-12 10:20:00', lifecycleStatus: 'resolved', currentLevel: 0 })],
    lifecycleNodes: [
      { eventId: 's:candidate-2', timestamp: '2026-10-12 10:15:00', publicLevel: 4 },
      { eventId: 's:candidate-1', timestamp: '2026-10-12 10:20:00', publicLevel: 0 },
    ], windowEnd: '2026-10-12 10:30:00', sessionCode: 's' });
  assert.deepEqual(lane.ticks.map(tick => tick.level), [0]);
  assert.equal(lane.ended, true);
  assert.equal(lane.currentLevel, 0);
  assert.equal(lane.level, 3);
});

test('open span extends to the source cursor and keeps its true pre-window start', () => {
  const [lane] = projectEventLane({ eventSpans: [span('s:candidate-1', '09:00:00')], windowEnd: '2026-10-12 10:30:00', range: 15 });
  assert.equal(lane.top, 0);
  assert.equal(lane.bottom, 100);
  assert.equal(lane.startsBeforeWindow, true);
  assert.equal(lane.clock, '09:00:00');
});

test('lane retains a newly opened last-frame event and never clips an outside event onto the axis', () => {
  const items = projectEventLane({ eventSpans: [span('s:candidate-1', '10:30:00'), span('s:candidate-2', '09:00:00', { endTime: '2026-10-12 09:30:00' })], windowEnd: '2026-10-12 10:30:00' });
  assert.equal(items.length, 1);
  assert.equal(items[0].top, 100);
});

test('session isolation does not replace replay spans with whole-well history', () => {
  assert.equal(projectEventLane({ eventSpans: [span('old:candidate-1', '10:20:00')], events: [row('old:candidate-2', '10:21:00')], windowEnd: '2026-10-12 10:30:00', sessionCode: 'current' }).length, 0);
});

test('all backend spans remain reachable when the window contains more than eight incidents', () => {
  const items = projectEventLane({ eventSpans: Array.from({ length: 12 }, (_, i) => span(`s:candidate-${i}`, `10:${String(10 + i).padStart(2, '0')}:00`)), windowEnd: '2026-10-12 10:30:00' });
  assert.equal(items.length, 12);
  const labels = layoutLaneLabels(items.slice(-6), 400);
  assert.ok(labels.every((item, index) => item.labelY >= 0 && (!index || item.labelY - labels[index - 1].labelY >= 46)));
});

test('acknowledgement never conceals hold or recovery lifecycle', () => {
  assert.equal(eventStatusLabel({ acknowledged: true, lifecycleStatus: 'Hold', peakBackendLevel: 3 }), '事件保持');
  assert.equal(eventStatusLabel({ acknowledged: true, lifecycleStatus: 'Recovery', peakBackendLevel: 3 }), '恢复观察');
  assert.equal(eventStatusLabel({ lifecycleStatus: 'ClosedUnresolved', endTime: '2026-10-12 10:30:00' }), '已关闭 · 待复核');
  assert.equal(eventCurrentLevel({ currentBackendLevel: 0, peakBackendLevel: 3 }), 0);
});

test('event identity and supplied factual wording stay consistent at zero current level', () => {
  const event = { title: 'L3：总池体积持续增加', description: '停泵后 5 分钟池量增加 0.8 m³。', primaryParameter: '总池体积持续增加', currentBackendLevel: 0, peakBackendLevel: 3 };
  assert.equal(eventPresentation(event).title, '总池体积持续增加');
  assert.equal(eventPresentation(event).description, event.description);
});

test('events without a canonical identity are never combined by time', () => {
  assert.equal(canonicalEventRows([row('', '10:00:00'), row('', '10:00:01')]).length, 2);
});

test('curve axis and event lane use the same source clock under a 15 minute zoom', () => {
  const rows = [{ time: '2026-10-12T10:00:00Z' }, { time: '2026-10-12 10:21:00' }, { time: '2026-10-12 10:30:00' }];
  const ticks = chartClockTicks(rows, 15);
  assert.equal(ticks[0].clock, '10:15:00');
  assert.equal(ticks.at(-1).clock, '10:30:00');
  assert.equal(ticks[0].row, null);
  const [lane] = projectEventLane({ eventSpans: [span('s:candidate-1', '10:22:30')], range: 15, windowEnd: rows.at(-1).time });
  assert.equal(lane.top, 50);
  assert.equal(ticks[3].clock, '10:22:30');
});

test('monitoring axis reads normalized stream timestamps and the depths of that sample', () => {
  // WellControlContext emits a display-only clock plus the full timestamp.
  const rows = [
    { time: '23:50:00', timestampMs: parseSourceDateMs('2025-01-21 23:50:00'), wellDepth: 6479, bitDepth: 5193 },
    { time: '00:05:00', timestampMs: parseSourceDateMs('2025-01-22 00:05:00'), wellDepth: 6479, bitDepth: 5100 },
    { time: '00:20:00', timestampMs: parseSourceDateMs('2025-01-22 00:20:00'), wellDepth: 6479, bitDepth: 5000 },
  ];
  const ticks = chartClockTicks(rows, 30);
  assert.equal(ticks.length, 7);
  assert.equal(ticks[0].clock, '23:50:00');
  assert.equal(ticks[3].row.bitDepth, 5100);
  assert.equal(ticks.at(-1).clock, '00:20:00');
  assert.equal(ticks.at(-1).row.wellDepth, 6479);
  assert.equal(ticks.at(-1).row.bitDepth, 5000);
});

test('detail curve uses elapsed time instead of evenly spacing irregular samples', () => {
  const points = eventTrendPoints([
    { sampleTime: '2026-10-12 10:00:00', pitVolume: 100 },
    { sampleTime: '2026-10-12 10:01:00', pitVolume: null },
    { sampleTime: '2026-10-12 10:02:00', pitVolume: 101 },
    { sampleTime: '2026-10-12 10:10:00', pitVolume: 103 },
  ], row => row.pitVolume);
  assert.deepEqual(points.map(point => point.minute), [0,6,30]);
  assert.deepEqual(points.map(point => point.value), [100,101,103]);
});

test('detail start marker uses the full event timestamp, never a fallback position', () => {
  const event = {date:'2026-10-12', time:'10:00:00'};
  const rows = [{sampleTime:'2026-10-12 10:00:00'},{sampleTime:'2026-10-12 10:10:00'}];
  assert.equal(eventRelativeMinute(eventStartTime(event), rows), 0);
  assert.equal(eventRelativeMinute('10:00:00', rows), null);
  assert.equal(eventRelativeMinute('2026-10-12 09:00:00', rows), null);
});

test('lane shows transition levels rather than painting its historical peak throughout', () => {
  const [lane] = projectEventLane({ eventSpans: [span('s:candidate-1', '10:00:00', { highestLevel: 4, currentLevel: 0 })],
    lifecycleNodes: [
      { eventId: 's:candidate-1', timestamp: '2026-10-12 10:00:00', publicLevel: 2, eventName: 'Open' },
      { eventId: 's:candidate-1', timestamp: '2026-10-12 10:10:00', publicLevel: 4, eventName: 'open_to_hold' },
      { eventId: 's:candidate-1', timestamp: '2026-10-12 10:20:00', publicLevel: 0, eventName: 'hold_to_recovery' },
    ], windowEnd: '2026-10-12 10:30:00' });
  assert.deepEqual(lane.segments.map(segment => segment.level), [2,4,0]);
  assert.deepEqual(lane.segments.map(segment => segment.startTime), ['2026-10-12 10:00:00','2026-10-12 10:10:00','2026-10-12 10:20:00']);
  assert.deepEqual(lane.segments.map(segment => segment.state), ['open','hold','recovery']);
  const [zoom] = projectEventLane({ eventSpans: [span('s:candidate-1', '10:00:00')], lifecycleNodes: [
    { eventId: 's:candidate-1', timestamp: '2026-10-12 10:10:00', publicLevel: 3, eventName: 'Hold' },
  ], windowEnd: '2026-10-12 10:30:00', range: 15 });
  assert.equal(zoom.segments[0].level, 3);
});

test('partial event-span refresh does not discard another authoritative current-session incident', () => {
  const items = projectEventLane({ events: [row('s:candidate-2','10:12:00',{ sessionCode:'s' })],
    eventSpans: [span('s:candidate-1','10:10:00')], windowEnd:'2026-10-12 10:30:00', sessionCode:'s' });
  assert.equal(items.length, 2);
  assert.equal(items.find(item => item.key === 's:candidate-2').segments[0].level, null);
});

test('detail plotting preserves missing values and gaps instead of drawing a continuous signal', () => {
  const points = eventTrendPoints([{ time:'2026-10-12 10:00:00', value:100 }, { time:'2026-10-12 10:00:10', value:null },
    { time:'2026-10-12 10:03:00', value:101 }], row=>row.value, { preserveGaps:true });
  assert.deepEqual(points.map(point=>point.value), [100,null,null,101]);
});

test('an unknown lifecycle is not inferred from the peak alarm level', () => {
  assert.equal(eventStatusLabel({ peakBackendLevel:4 }), '状态待更新');
});
