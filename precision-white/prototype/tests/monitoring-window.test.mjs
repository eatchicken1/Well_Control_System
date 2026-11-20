import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSourceDateMs, formatSourceDateTime } from '../../../src/app/lib/sourceTime.ts';
import { createMonitoringWindow, monitoringPoints, monitoringPointAt, freezeMonitoringWindow, windowMinuteAt, windowPositionAt, windowTimeAt } from '../src/monitoringChart.js';
import { chartClockTicks } from '../src/eventWorkspace.js';
import { projectWarningLevelCurve, eventLevelHover, latestWarningSample } from '../src/eventLevelCurve.js';

const origin = parseSourceDateMs('2025-01-21 23:50:00');
const frame = (minutes, value = minutes) => ({timestampMs:origin + minutes * 60000, time:formatSourceDateTime(origin + minutes * 60000), flowIn:value, wellDepth:1000 + minutes, bitDepth:900 + minutes, backendLevel:minutes ? 2 : 0});
const windowFor = (rows, range=30, anchor=origin) => createMonitoringWindow({rows,range,anchor});

test('a single sample has a finite zero-span window and appears at the bottom', () => {
  const rows=[frame(0,0)]; const window=windowFor(rows); const points=monitoringPoints(rows,'flowIn',window);
  assert.equal(window.start,origin); assert.equal(window.end,origin); assert.equal(points[0].minute,30); assert.equal(windowPositionAt(window,origin),100);
  assert.equal(points[0].value,0); assert.equal(monitoringPointAt(points,30).value,0);
  const ticks=chartClockTicks(rows,30,7,window.latest,window); assert.equal(ticks[0].clock,''); assert.equal(ticks[6].clock,'23:50:00');
  const event=projectWarningLevelCurve({rows,window,range:30}); assert.equal(event.samples[0].minute,30); assert.deepEqual(event.data,[[0,100],[0,100]]);
  assert.equal(windowTimeAt(window,0),origin);
});

test('underfilled, full and rolling 30-minute windows end at the latest point', () => {
  for (const [elapsed,expectedStart] of [[10,0],[30,0],[31,1]]) {
    const rows=[frame(0),frame(elapsed)]; const window=windowFor(rows);
    assert.equal(window.start,origin+expectedStart*60000); assert.equal(window.end,origin+elapsed*60000);
    assert.equal(windowPositionAt(window,window.latest),100);
  }
  const window=windowFor([frame(0),frame(3),frame(10)]);
  assert.equal(windowPositionAt(window,origin),0); assert.equal(windowPositionAt(window,origin+3*60000),30);
  assert.equal(windowMinuteAt(window,origin+3*60000),9); assert.equal(windowTimeAt(window,9),origin+3*60000);
});

test('15, 60 and 90 minute windows use actual source span until full', () => {
  for (const range of [15,60,90]) {
    const short=windowFor([frame(0),frame(3),frame(10)],range);
    assert.equal(short.start,origin); assert.equal(short.end,origin+10*60000);
    assert.equal(windowPositionAt(short,origin+3*60000),30); assert.equal(windowMinuteAt(short,short.latest),30);
  }
  const full=windowFor([frame(0),frame(60)],60); assert.equal(full.start,origin);
  const rolled=windowFor([frame(0),frame(61)],60); assert.equal(rolled.start,origin+60000); assert.equal(rolled.end,origin+61*60000);
  const historic=createMonitoringWindow({rows:[frame(0),frame(100)],range:30}); assert.equal(historic.start,origin+70*60000);
});

test('persisted first-sample anchor prevents crop and pause from reanchoring', () => {
  const full=[frame(0),frame(10),frame(31)]; const cropped=[frame(5),frame(10),frame(31)];
  assert.equal(windowFor(full).start,windowFor(cropped).start);
  assert.equal(windowFor(cropped,60).start,origin); assert.equal(windowFor(cropped,60).end,origin+31*60000);
  assert.equal(windowFor(cropped,60).start,windowFor([...cropped],60).start);
  assert.equal(windowFor([frame(10),frame(11)],30,origin+10*60000).start,origin+10*60000);
});

test('left clock, measurements and event levels share source positions across midnight', () => {
  const rows=[frame(0,0),frame(5,3),frame(10,7)]; const window=windowFor(rows); const points=monitoringPoints(rows,'flowIn',window);
  const delayed=monitoringPoints([frame(5,3)],'flowIn',window);
  assert.equal(delayed[0].minute,15); assert.equal(points.at(-1).minute,30);
  const ticks=chartClockTicks(rows,30,7,window.latest,window);
  assert.equal(ticks[0].clock,'23:50:00'); assert.equal(ticks[3].clock,'23:55:00'); assert.equal(ticks[3].row.wellDepth,1005); assert.equal(ticks[6].clock,'00:00:00');
  const event=projectWarningLevelCurve({rows,window,range:30});
  assert.equal(event.samples[0].minute,0); assert.equal(event.samples[1].minute,15); assert.equal(event.samples.at(-1).minute,30);
  assert.equal(eventLevelHover(event,15).level,2); assert.equal(eventLevelHover(event,35).kind,'missing'); assert.equal(monitoringPointAt(points,35),null);
});

test('scaled hover keeps real zero and missing values without bridging telemetry gaps', () => {
  const rows=[frame(0,0),frame(0.1,null),frame(0.2,2)]; const window=windowFor(rows);
  const points=monitoringPoints(rows,'flowIn',window);
  assert.equal(monitoringPointAt(points,0).value,0); assert.equal(monitoringPointAt(points,15).value,null); assert.equal(monitoringPointAt(points,30).value,2);
  const sparse=[frame(0,1),frame(1,2)]; const gapWindow=windowFor(sparse); const gapPoints=monitoringPoints(sparse,'flowIn',gapWindow);
  assert.equal(monitoringPointAt(gapPoints,15).value,null);
});

test('paused follow freezes displayed points without freezing latest grade and resumes to live window', () => {
  const flow=[frame(0),frame(10)]; const frozen=freezeMonitoringWindow('J001:monitoring:session-a',flow,[],origin);
  flow.push(frame(31)); assert.equal(frozen.flow.length,2); assert.equal(windowFor(frozen.flow).latest,origin+10*60000);
  assert.equal(windowPositionAt(windowFor(frozen.flow),origin+10*60000),100);
  assert.equal(latestWarningSample(flow).at,origin+31*60000); assert.equal(windowFor(flow).start,origin+60000);
});
