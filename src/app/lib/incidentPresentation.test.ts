import assert from 'node:assert/strict';
import test from 'node:test';
import { retainIncidentPresentation } from './incidentPresentation.ts';
const previous = { title: '总池体积持续增加', description: '5 分钟增加 0.8 m³。', primaryParameter: '总池体积持续增加', activeSignals: ['总池体积持续增加'] };
test('normal closure frames do not replace an event narrative', () => {
  assert.deepEqual(retainIncidentPresentation(previous, { advisoryLevel: 0, title: '当前无告警', description: '当前无异常', activeSignals: [] }), previous);
});
test('held warnings without fresh parameters preserve the incident narrative', () => {
  assert.deepEqual(retainIncidentPresentation(previous, { advisoryLevel: 3, title: '事件保持', activeSignals: [] }), previous);
});
test('new formal evidence updates the same event narrative', () => {
  assert.equal(retainIncidentPresentation(previous, { advisoryLevel: 3, title: '总池体积持续增加、立压降低', activeSignals: ['总池体积持续增加', '立压降低'] }).title, '总池体积持续增加、立压降低');
});
