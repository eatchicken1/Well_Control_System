import test from 'node:test';
import assert from 'node:assert/strict';
import { projectWarningLevelCurve, eventLevelHover } from '../src/eventLevelCurve.js';
import { monitoringPointAt } from '../src/monitoringChart.js';
const row = (time,backendLevel) => ({ time:`2026-10-19 10:${time}`,backendLevel });

test('grade curve follows public L2/L4/L0 at the actual transition times', () => {
  const curve = projectWarningLevelCurve({ rows:[row('00:00',2),row('00:10',4),row('00:20',0),row('00:30',0)],windowEnd:'2026-10-19 10:00:30',range:1 });
  assert.deepEqual(curve.samples.map(sample=>sample.value),[2,4,0,0]);
  assert.deepEqual(curve.intervals.map(interval=>interval.level),[2,4,0]);
  assert.deepEqual(curve.data.filter(point=>Math.abs(point[1]-(100-100/3))<1e-7).map(point=>point[0]),[2,4]);
  assert.equal(curve.data.at(-1)[0],0);
  assert.equal(monitoringPointAt(curve.samples,curve.samples[1].minute).value,4);
});
test('a telemetry gap breaks the curve instead of drawing a continuous warning or L0', () => {
  const curve = projectWarningLevelCurve({rows:[row('00:00',2),row('00:10',2),row('01:00',4)],windowEnd:'2026-10-19 10:01:00',range:2});
  assert.equal(curve.intervals.length,1);
  assert.equal(curve.intervals[0].endAt-curve.intervals[0].startAt,10_000);
  assert.ok(curve.data.some(point=>point[0]===null));
});
test('missing and invalid public levels stay unknown; publicLevel is supported for the prototype stream', () => {
  const curve = projectWarningLevelCurve({rows:[row('00:00',undefined),row('00:10',9),{...row('00:20',undefined),publicLevel:3},row('00:30',null)],windowEnd:'2026-10-19 10:00:30'});
  assert.deepEqual(curve.samples.map(sample=>sample.value),[null,null,3,null]);
  assert.ok(curve.data.every(point=>point[0]===null||point[0]===3));
});
test('zoom clips at the window boundary using a preceding valid observation and source timestamps', () => {
  const curve = projectWarningLevelCurve({rows:[row('00:00',2),row('00:20',2),row('00:40',4),row('01:00',4),row('01:20',0)],windowEnd:'2026-10-19 10:01:20',range:1});
  assert.equal(curve.data[0][1],0);
  assert.equal(curve.intervals[0].level,2);
  assert.equal(curve.samples.at(-1).minute,30);
  assert.equal(curve.samples.at(-1).time,'2026-10-19 10:01:20');
});

test('hover reads the sample event summary and its observed level without changing the latest sample', () => {
  const curve = projectWarningLevelCurve({ rows:[
    {...row('00:00',3),eventId:'s:candidate-1',eventTitle:'总池体积异常变化',eventDescription:'总池体积增加 1.2 m³。'},
    {...row('00:10',2),eventId:'s:candidate-1'},
  ],windowEnd:'2026-10-19 10:00:10'});
  const before = JSON.stringify(curve);
  const hover = eventLevelHover(curve,curve.samples[0].minute,[{eventId:'s:candidate-1',physicalDescription:'末次说明'}]);
  assert.equal(hover.kind,'event');
  assert.equal(hover.title,'总池体积异常变化');
  assert.equal(hover.description,'总池体积增加 1.2 m³。');
  assert.equal(hover.level,3);
  assert.equal(curve.samples.at(-1).value,2);
  assert.equal(JSON.stringify(curve),before);
});

test('hover matches canonical server identity rather than a nearby event or another replay session', () => {
  const curve = projectWarningLevelCurve({ rows:[{...row('00:00',2),eventId:'J001:s:candidate-1'}],windowEnd:'2026-10-19 10:00:00'});
  const events = [
    {eventId:'other:candidate-1',eventTitle:'另一会话的事件'},
    {eventId:'s:candidate-2',eventTitle:'相邻事件'},
    {eventId:'s:candidate-1',eventTitle:'出口流量异常变化',physicalDescription:'出口流量升高。',sessionCode:'s'},
  ];
  const hover = eventLevelHover(curve,30,events,'s');
  assert.equal(hover.title,'出口流量异常变化');
  assert.equal(hover.description,'出口流量升高。');
  assert.equal(eventLevelHover(curve,30,events.slice(0,2),'s').kind,'unavailable');
});

test('hover never substitutes the latest sample or fabricates an event through telemetry gaps', () => {
  const curve = projectWarningLevelCurve({ rows:[row('00:00',0),row('00:10',null),row('01:00',2)],windowEnd:'2026-10-19 10:01:00',range:2});
  assert.equal(eventLevelHover(curve,curve.samples[0].minute).kind,'none');
  assert.equal(eventLevelHover(curve,curve.samples[1].minute).kind,'missing');
  assert.equal(eventLevelHover(curve,29.5).kind,'missing');
  assert.equal(eventLevelHover(curve,30).kind,'unavailable');
});


test('a normalized fallback level is not shown when the source advisory is unavailable', () => {
  const curve = projectWarningLevelCurve({rows:[{...row('00:00',0),advisoryAvailable:false}, {...row('00:10',0),advisoryAvailable:true}],windowEnd:'2026-10-19 10:00:10'});
  assert.deepEqual(curve.samples.map(sample => sample.value), [null,0]);
});
