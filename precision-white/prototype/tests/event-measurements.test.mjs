import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEventStages, buildParameterProgression, readEventMetric, stageClock } from '../src/eventMeasurements.js';
import { detailMatchesSelection } from '../src/eventSelection.js';

test('missing or blank measurements stay unavailable while measured zero stays zero', () => {
  const alert = { primaryParameter: '总池体积持续增加' };
  for (const pitVolume of [null, undefined, '', ' ']) assert.equal(readEventMetric(alert, { pitVolume }).value, null);
  assert.equal(readEventMetric(alert, { pitVolume: 0 }).value, 0);
});

test('primary density and outlet measurements cannot be replaced by a pit mentioned in the narrative', () => {
  const metric = readEventMetric({ primaryParameter: '出口钻井液密度降低', description: '总池体积基本稳定' }, { outletDensity: 1.32, pitVolume: 100 });
  assert.equal(metric.label, '出口钻井液密度');
  assert.equal(metric.value, 1.32);
  assert.equal(readEventMetric({ primaryParameter: '出口流量持续升高' }, { outletFlow: 36, outletUnit: 'm³/h' }).unit, 'm³/h');
  assert.equal(readEventMetric({ primaryParameter: '入口钻井液密度升高' }, { inletDensity: 1.3, outletDensity: 1.4 }).value, 1.3);
  assert.equal(readEventMetric({ primaryParameter: '停泵后出口持续不断流' }, { outletFlow: 15, outletUnit: '%' }).value, 15);
});

const trend = Array.from({ length: 5 }, (_, index) => ({ sampleTime: `2026-10-12 10:00:${String(index * 10).padStart(2, '0')}`, pitVolume: [100, 90, 96, 98, 99][index], standpipePressure: 20 - index, outletFlow: 30 + index }));
test('descriptive endpoint changes do not follow the direction claimed by the title', () => {
  const [pit] = buildParameterProgression(trend, [], '总池体积持续增加');
  assert.equal(pit.baseline, 100);
  assert.equal(pit.last, 99);
  assert.equal(pit.net, -1);
  assert.equal(pit.minimum, 90);
  assert.equal(pit.maximum, 100);
  assert.equal(pit.headline, undefined);
  const mixed = buildParameterProgression(trend, [], '总池体积持续增加、立压降低');
  assert.equal(mixed.find(item => item.channel.key === 'standpipePressure').net, -4);
});

test('measurement statistics preserve supplied units and use percentage points for percentage differences', () => {
  const [flow] = buildParameterProgression(trend, [], '出口流量升高', { outletUnit: 'm³/h' });
  assert.equal(flow.channel.unit, 'm³/h');
  assert.equal(flow.channel.deltaUnit, 'm³/h');
  const [proxy] = buildParameterProgression(trend, [], '出口流量升高', { outletUnit: '%' });
  assert.equal(proxy.channel.deltaUnit, '个百分点');
});

test('parameter rates do not bridge missing telemetry', () => {
  const [pit] = buildParameterProgression([
    ...trend.slice(0, 2), ...trend.slice(2).map(row => ({ ...row, sampleTime: row.sampleTime.replace('10:00', '10:10') })),
  ], [], '总池体积');
  assert.equal(pit.gaps, 1);
  assert.equal(pit.phases.length, 2);
  assert.equal(pit.phases[0].endClock, '10:00:10');
  assert.equal(pit.phases[1].startClock, '10:10:20');
});

test('measurement endpoint labels follow valid channel samples instead of trailing missing frames', () => {
  const [pit] = buildParameterProgression([
    {...trend[0],pitVolume:null}, ...trend.slice(1,4), {...trend[4],pitVolume:null},
  ], [], '总池体积');
  assert.equal(pit.first.clock, '10:00:10');
  assert.equal(pit.lastPoint.clock, '10:00:30');
  assert.equal(pit.last, 98);
  assert.equal(pit.net, 8);
});

test('timeline preserves repeated server states at distinct times and deduplicates exact deliveries', () => {
  const a = { eventId: 's:candidate-1', eventName: 'open_to_hold', sampleTime: '2026-10-12 10:00:10', publicLevel: 2 };
  const b = { ...a, sampleTime: '2026-10-12 10:00:20', revisionSequence: 2 };
  const stages = buildEventStages([b, a, a]);
  assert.equal(stages.length, 2);
  assert.deepEqual(stages.map(stage => stage.text), ['事件保持', '事件保持']);
  assert.equal(stageClock(a.sampleTime), '10:00:10');
});

test('server eventState describes lifecycle even when eventName is an internal revision label', () => {
  const [stage] = buildEventStages([{ eventName: 'revision', eventState: 'Recovery', sampleTime: '2026-10-12 10:00:10', publicLevel: 0 }]);
  assert.equal(stage.text, '进入恢复观察');
  assert.equal(stage.level, 0);
  assert.deepEqual(buildEventStages([], [{ firstDeviation: { ms: 1 } }]), []);
});

test('a detail response must match the requested canonical id or warning id', () => {
  const detail = { event: { eventId: 's:candidate-1', warningId: 42 } };
  assert.equal(detailMatchesSelection(detail, 's:candidate-1'), true);
  assert.equal(detailMatchesSelection(detail, '42'), true);
  assert.equal(detailMatchesSelection(detail, 's:candidate-2'), false);
});
