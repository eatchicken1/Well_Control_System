import assert from 'node:assert/strict';
import test from 'node:test';
import { eventDurationLabel } from '../src/eventWorkspace.js';
import { buildEventReferenceLines } from '../src/eventMeasurements.js';
import { selectEventTrendDefinitions } from '../src/eventSelection.js';
import { createBackendRuntime } from '../src/backendRuntime.js';

const trend = [{ sampleTime: '2025-06-07 09:21:33', pitVolume: 142.33 }, { sampleTime: '2025-06-07 09:22:03', pitVolume: 142.5 }];
const anchor = { channel: 'operation_pit_anchor', parameter: '总池体积偏高', basis: 'operation_anchor', unit: 'm³',
  referenceValue: 141.875, referenceStatistic: 'operation_anchor', observationTime: '2025-06-07 09:22:03',
  observedWindowStart: trend[0].sampleTime, observedWindowEnd: trend[1].sampleTime };

test('the actual decision anchor is drawn instead of the first raw measurement', () => {
  const definition = selectEventTrendDefinitions({ primaryParameter: anchor.parameter })[0];
  const [line] = buildEventReferenceLines([anchor], definition, trend);
  assert.ok(line);
  assert.equal(line.value, 141.875);
  assert.deepEqual(line.points.map(point => point.value), [141.875, 141.875]);
  assert.deepEqual(line.points.map(point => point.minute), [0, 30]);
  assert.equal(line.label, '工况锚点');
});

test('a retained anchor ends at its own comparison window rather than the latest sample', () => {
  const definition = selectEventTrendDefinitions({ primaryParameter: anchor.parameter })[0];
  const [line] = buildEventReferenceLines([{ ...anchor, observationTime: '2025-06-07 09:21:43', observedWindowEnd: '2025-06-07 09:21:43', retained: true }], definition, trend);
  assert.ok(line);
  assert.equal(line.points.at(-1).minute, 10);
});

test('a composite-pressure reference cannot be plotted on raw standpipe pressure or another unit', () => {
  const definition = selectEventTrendDefinitions({ primaryParameter: '立压短时下降' })[0];
  const composite = { ...anchor, parameter: '立压＋套压组合量短时下降', quantity: 'standpipe_plus_aligned_casing', unit: 'MPa' };
  assert.deepEqual(buildEventReferenceLines([composite], definition, trend), []);
  assert.deepEqual(buildEventReferenceLines([{ ...anchor, unit: 'L/s' }], selectEventTrendDefinitions({ primaryParameter: anchor.parameter })[0], trend), []);
});

test('elapsed time prefers the complete source observation over a stale display clock', () => {
  assert.equal(eventDurationLabel({ startTime: '2025-08-24T00:16:00+08:00',
    lastObservedAt: '2025-08-24T00:32:45+08:00', lastDate: '2025-08-24', lastTime: '08:32:45', eventState: 'Open' }), '16 分钟');
});

test('leaving an event aborts the in-flight detail fetch', async () => {
  globalThis.document = { addEventListener() {} };
  const runtime = createBackendRuntime().runtime;
  const cancel = new AbortController();
  let received;
  globalThis.fetch = async (_url, options) => {
    received = options.signal;
    return new Response('{}');
  };
  const request = runtime.loadWarningEventDetail('s:candidate-1', undefined, cancel.signal);
  cancel.abort();
  await request;
  assert.equal(received.aborted, true);
});

test('preview curve pagination requests trend without reloading the full detail', async () => {
  globalThis.document = { addEventListener() {} };
  const runtime = createBackendRuntime().runtime;
  let url;
  globalThis.fetch = async value => { url = value; return new Response('{}'); };
  await runtime.loadWarningEventTrend('s:candidate-1', { sampleTime: '2025-08-24T00:32:45+08:00', frameId: 42 });
  assert.equal(url.split('?')[0], '/api/warnings/events/s%3Acandidate-1/trend');
  assert.equal(new URL(url, 'http://fixture.invalid').searchParams.get('beforeSampleTime'), '2025-08-24T00:32:45+08:00');
});
