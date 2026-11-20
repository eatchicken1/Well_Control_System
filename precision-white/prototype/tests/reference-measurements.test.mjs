import assert from 'node:assert/strict';
import test from 'node:test';
import { referenceComparisonValue, referenceExpectedValue, referenceSiToDisplay, referenceSessionIdentity, appendReferenceSample } from '../src/referenceMeasurements.js';

test('reference samples are isolated by account, mode, session and measurement contract', () => {
  const runtime = { user: { id: 'A' }, selectedWellId: 'W1', activeViewMode: 'historyReplay',
    historyRuntimeStates: { W1: { sessionCode: 'S1' } }, selectedWellView: { currentData: { outletUnit: '%' } } };
  const identity = referenceSessionIdentity(runtime);
  let cache = appendReferenceSample(null, identity, 'W1', { time: '2026-10-29 10:00:00', expected: 10 });
  const restarted = { ...runtime, historyRuntimeStates: { W1: { sessionCode: 'S2' } } };
  cache = appendReferenceSample(cache, referenceSessionIdentity(restarted), 'W1', { time: '2026-10-29 10:00:00', expected: 99 });
  assert.deepEqual(cache.rows.map(row => row.expected), [99]);
  for (const changed of [{ ...runtime, user: { id: 'B' } }, { ...runtime, activeViewMode: 'realtime' },
    { ...runtime, selectedWellView: { currentData: { outletUnit: 'L/s' } } }]) {
    assert.notEqual(referenceSessionIdentity(changed), identity);
  }
});

test('composite pressure compares the backend aligned quantity with its own reference', () => {
  const record = { spp: 8.3, cp: 1.12, baseline: { channels: [
    { channel: 'standpipe_pressure', quantity: 'standpipe_plus_aligned_casing', currentSiValue: 9.4e6, expectedSiValue: 10.26e6 },
  ] } };
  assert.equal(referenceComparisonValue(record, 'standpipe_pressure', 'standpipe_plus_aligned_casing'), 9.4);
  assert.equal(referenceExpectedValue(record, 'standpipe_pressure', 'standpipe_plus_aligned_casing'), 10.26e6);
  assert.equal(referenceExpectedValue(record, 'standpipe_pressure', 'standpipe_pressure'), null);
});

test('missing pressure provenance never substitutes the raw standpipe value for the composite', () => {
  assert.equal(referenceComparisonValue({ spp: 8.3, cp: 1.12 }, 'standpipe_pressure', 'standpipe_plus_aligned_casing'), null);
});


test('reference units preserve real zero and do not invent an unknown outlet interpretation', () => {
  assert.equal(referenceSiToDisplay('outlet_flow', 0, '%', 'ValveOpeningProxy'), 0);
  assert.equal(referenceSiToDisplay('outlet_flow', 0.012, 'L/s', 'TrueVolumetricFlow'), 12);
  assert.equal(referenceSiToDisplay('outlet_flow', 0.012, 'm³/s', 'TrueVolumetricFlow'), 0.012);
  assert.equal(referenceSiToDisplay('outlet_flow', null, 'L/s', 'TrueVolumetricFlow'), null);
  assert.equal(referenceSiToDisplay('outlet_flow', 0.012, 'L/s', ''), null);
  assert.equal(referenceSiToDisplay('standpipe_pressure', 0, '', ''), 0);
});
