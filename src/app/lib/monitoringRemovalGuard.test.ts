import assert from 'node:assert/strict';
import test from 'node:test';
import { isMonitoringRuntimeActive, wellRemovalBlockReason } from './monitoringRemovalGuard.ts';

test('a running realtime or replay session blocks well removal', () => {
  assert.match(wellRemovalBlockReason({ isBackendRunning: true }, null) || '', /实时监测/);
  assert.match(wellRemovalBlockReason(null, { status: 'connected' }) || '', /历史回放/);
  assert.match(wellRemovalBlockReason(null, null, true) || '', /实时监测/);
});

test('a manually stopped or paused backend session permits well removal', () => {
  const stopped = {
    isRunning: false,
    isBackendRunning: false,
    status: 'paused',
    backendRuntimeStatus: 'Stopped',
  };
  assert.equal(isMonitoringRuntimeActive(stopped), false);
  assert.equal(wellRemovalBlockReason(stopped, stopped), null);
});

test('catch-up remains active and a completed replay can be removed', () => {
  assert.equal(isMonitoringRuntimeActive({ status:'catchingUp' }), true);
  assert.equal(isMonitoringRuntimeActive({ status:'connected', backendRuntimeStatus:'Completed' }), false);
});
