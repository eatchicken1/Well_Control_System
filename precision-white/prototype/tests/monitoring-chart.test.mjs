import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSourceDateMs } from '../../../src/app/lib/sourceTime.ts';
import { monitoringTimestamp, monitoringRows, monitoringWindowEnd, monitoringPoints, monitoringPointAt } from '../src/monitoringChart.js';

const at = clock => parseSourceDateMs(`2025-01-21 ${clock}`);
const row = (clock, value) => ({time:clock, timestampMs:at(clock), flowIn:value});

test('irregular stream samples retain their actual times and are not stretched by index', () => {
  const rows = [row('19:55:00',12),row('20:00:00',13),row('20:29:57',14),row('20:30:00',15)];
  const points = monitoringPoints(rows,'flowIn');
  assert.deepEqual(points.filter(p=>p.time).map(p=>p.minute), [-5,0,29.95,30]);
  assert.equal(points.at(-1).time,'2025-01-21 20:30:00');
  assert.equal(points.at(-2).value,14);
});

test('all lanes share one source window even when pressure has no last-frame sample', () => {
  const runtime = {selectedWellView:{flowHistory:[row('20:30:00',15)],pressureHistory:[row('20:29:00',10)]}};
  const end = monitoringWindowEnd(runtime);
  assert.equal(end,at('20:30:00'));
  assert.equal(monitoringPoints(monitoringRows(runtime,'pressureHistory'),'flowIn',end)[0].minute,29);
});

test('selected-view empty history is isolated from another runtime buffer', () => {
  const fallback = [row('20:30:00',15)];
  assert.deepEqual(monitoringRows({selectedWellView:{flowHistory:[]},flowHistory:fallback}),[]);
  assert.equal(monitoringRows({flowHistory:fallback}),fallback);
  assert.equal(monitoringTimestamp({time:'20:30:00'}),null);
  assert.equal(monitoringTimestamp({time:'2025-01-21 20:30:00'}),at('20:30:00'));
});

test('hover selects the measurement at the pointer time, including zero and missing values', () => {
  const points = monitoringPoints([row('20:29:30',9),row('20:29:40',null),row('20:29:50',0),row('20:30:00',15)],'flowIn');
  assert.equal(monitoringPointAt(points,29.5).value,9);
  assert.equal(monitoringPointAt(points,29+40/60).value,null);
  assert.equal(monitoringPointAt(points,29+50/60).value,0);
  assert.equal(monitoringPointAt(points,30).value,15);
  assert.equal(monitoringPointAt(points,20),null);
});

test('data gaps break the curve and never substitute a current measurement on hover', () => {
  const points = monitoringPoints([row('20:00:00',1),row('20:10:00',10)],'flowIn');
  assert.equal(points.length,3);
  assert.equal(points[1].value,null);
  assert.equal(monitoringPointAt(points,25).value,null);
  assert.equal(monitoringPointAt(points,22),null);
  assert.equal(monitoringPointAt(points,20.2),null);
});

test('the full thirty minute window retains measurements beyond the former 360-point limit', () => {
  const rows = Array.from({length:1801},(_,i)=>({time:'display only',timestampMs:at('20:00:00')+i*1000,flowIn:i}));
  const points=monitoringPoints(rows,'flowIn');
  assert.equal(points.length,1801);
  assert.equal(points[0].minute,0);
  assert.equal(monitoringPointAt(points,15).value,900);
});
