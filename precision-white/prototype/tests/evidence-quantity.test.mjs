import assert from 'node:assert/strict';
import test from 'node:test';
import { selectEventTrendDefinitions } from '../src/eventSelection.js';
import { readEventMetric, buildParameterProgression, buildEvidenceComparisonRows, formatValue } from '../src/eventMeasurements.js';

const alert = { primaryParameter: '立压＋套压组合量短时下降' };
test('the real 143.445 median rounds consistently with the backend 143.45 description', () => {
  assert.equal(formatValue({}, 143.445), '143.45');
});
test('composite-pressure evidence selects its own backend quantity rather than the raw pressure channels', () => {
  assert.deepEqual(selectEventTrendDefinitions(alert).map(row => row.key), ['comparedPressureMpa']);
  assert.equal(readEventMetric(alert, { standpipePressure: 8.3, casingPressure: 1.12 }).value, null);
  assert.equal(readEventMetric(alert, { standpipePressure: 8.3, comparedPressureMpa: 9.4 }).value, 9.4);
});
test('composite-pressure statistics cannot silently summarize raw standpipe pressure', () => {
  const trend = [
    { sampleTime: '2025-01-22 19:54:50', standpipePressure: 8.2, comparedPressureMpa: 9.6 },
    { sampleTime: '2025-01-22 19:54:53', standpipePressure: 8.3, comparedPressureMpa: 9.4 },
  ];
  const result = buildParameterProgression(trend, [], alert.primaryParameter);
  assert.equal(result.length, 1);
  assert.equal(result[0].channel.key, 'comparedPressureMpa');
  assert.ok(Math.abs(result[0].net + .2) < 1e-9);
});

test('the actual Pengyang statistic is separate from the instantaneous pit measurement', () => {
  const [row] = buildEvidenceComparisonRows([{ parameter: '总池体积偏高', channel: 'operation_pit_anchor', unit: 'm³',
    observationTime: '2025-06-07T09:22:03+08:00', referenceValue: 141.875, observedValue: 143.445, change: 1.57,
    observedStatistic: 'median', observedWindowStart: '2025-06-07T09:21:33+08:00', observedWindowEnd: '2025-06-07T09:22:03+08:00' }],
  [{sampleTime: '2025-06-07 09:22:03', pitVolume: 142.5}]);
  assert.equal(row.observedValue, 143.445);
  assert.equal(row.rawValue, 142.5);
  assert.equal(row.observedLabel, '中位数');
  assert.match(row.observedWindow, /09:21:33/);
});
test('a missing exact observation never borrows a nearby or latest value', () => {
  const [row] = buildEvidenceComparisonRows([{ parameter: '总池体积短时增加', unit: 'm³', observationTime: '2025-08-25 04:51:38' }],
    [{ sampleTime: '2025-08-25 04:52:01', pitVolume: 203.69 }]);
  assert.equal(row.rawValue, null);
  assert.equal(row.observedLabel, '统计方式未记录');
});
