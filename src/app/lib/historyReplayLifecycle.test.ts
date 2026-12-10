import assert from 'node:assert/strict';
import test from 'node:test';
import { canReattachHistoryReplay, canRestoreActiveHistoryReplay } from './historyReplayLifecycle.ts';

test('reattaches only the same explicitly owned active replay session', () => {
  assert.equal(canReattachHistoryReplay({
    sessionCode: 'history-1',
    shouldAutoRestore: true,
    backendRuntimeStatus: 'Running',
    pausedSampleTime: null,
  }, 'history-1'), true);
  assert.equal(canReattachHistoryReplay({ sessionCode: 'history-1', shouldAutoRestore: true }, 'history-2'), false);
  assert.equal(canReattachHistoryReplay(undefined, 'history-1'), false);
});

test('manual pause, stop, and terminal sessions never reattach', () => {
  assert.equal(canReattachHistoryReplay({
    sessionCode: 'history-1',
    shouldAutoRestore: false,
    pausedSampleTime: '2026-09-10 01:10:00',
  }, 'history-1'), false);
  assert.equal(canReattachHistoryReplay({
    sessionCode: 'history-1',
    runtimeStopReason: 'ManualBackendStop',
  }, 'history-1'), false);
  assert.equal(canReattachHistoryReplay({
    sessionCode: 'history-1',
    backendRuntimeStatus: 'Completed',
  }, 'history-1'), false);
});

test('a server-confirmed active replay restores a fresh page without local session state', () => {
  assert.equal(canRestoreActiveHistoryReplay(undefined, 'history-1'), true);
  assert.equal(canRestoreActiveHistoryReplay({ shouldAutoRestore: false }, 'history-1'), true);
  assert.equal(canRestoreActiveHistoryReplay(undefined, ''), false);
  assert.equal(canRestoreActiveHistoryReplay({ sessionCode: 'history-1', pausedSampleTime: '2026-09-10 01:10:00' }, 'history-1'), false);
  assert.equal(canRestoreActiveHistoryReplay({ sessionCode: 'history-2' }, 'history-1'), false);
});
