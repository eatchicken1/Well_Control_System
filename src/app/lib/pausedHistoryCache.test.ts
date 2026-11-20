import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidPausedHistoryCache } from './pausedHistoryCache.ts';
import { canReattachHistoryReplay } from './historyReplayLifecycle.ts';

const entry = { ownerId:'operator-1', wellId:'丰深1', runtime:{ wellId:'丰深1', monitoringMode:'historyReplay', sessionCode:'session-a', isRunning:false, pausedSampleTime:'2025-08-24 00:31:09', shouldAutoRestore:false }, snapshot:{sessionCode:'session-a', currentSampleTime:'2025-08-24 00:31:09', firstSampleTime:'2025-08-24 00:00:00', flowHistory:[{timestampMs:1}], pressureHistory:[]} };
test('same-owner same-well paused session preserves its first sample and cannot auto-attach', () => {
  assert.equal(isValidPausedHistoryCache(entry,'operator-1','丰深1'),true);
  assert.equal(entry.snapshot.firstSampleTime,'2025-08-24 00:00:00');
  assert.equal(canReattachHistoryReplay(entry.runtime,'session-a'),false);
});
test('another owner, well, mode or session cannot be restored', () => {
  assert.equal(isValidPausedHistoryCache(entry,'operator-2','丰深1'),false);
  assert.equal(isValidPausedHistoryCache(entry,'operator-1','J001'),false);
  assert.equal(isValidPausedHistoryCache({...entry, runtime:{...entry.runtime,monitoringMode:'realtime'}},'operator-1','丰深1'),false);
  assert.equal(isValidPausedHistoryCache({...entry, snapshot:{...entry.snapshot,sessionCode:'session-b'}},'operator-1','丰深1'),false);
  assert.equal(isValidPausedHistoryCache({...entry, runtime:{...entry.runtime,isRunning:true}},'operator-1','丰深1'),false);
});
