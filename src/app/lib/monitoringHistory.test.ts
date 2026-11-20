import test from 'node:test';
import assert from 'node:assert/strict';
import { retainMonitoringWindow, retainedMonitoringWindowMs, firstMonitoringSampleTime } from './monitoringHistory.ts';

test('15 and 30 minute displays retain an hour of one-second history', () => {
  const rows = Array.from({length: 3601}, (_, index) => ({timestampMs: index * 1000}));
  for (const selected of [15,30,60]) assert.equal(retainMonitoringWindow(rows, retainedMonitoringWindowMs(selected), 30000).length,3601);
});
test('one hour at 200ms and 90 minutes remain within the persisted point cap', () => {
  const hour = Array.from({length: 18001}, (_, index) => ({timestampMs: index * 200}));
  const ninety = Array.from({length: 27001}, (_, index) => ({timestampMs: index * 200}));
  assert.equal(retainMonitoringWindow(hour, retainedMonitoringWindowMs(60), 30000).length,18001);
  assert.equal(retainMonitoringWindow(ninety, retainedMonitoringWindowMs(90), 30000).length,27001);
});


test('the earliest timestamp in an initial multi-frame batch remains the anchor after clipping', () => {
  const start = Date.UTC(2025, 0, 21, 23, 50, 0);
  const batch = [{timestampMs:start + 10_000}, {timestampMs:start}, {timestampMs:start + 20_000}];
  const anchor = firstMonitoringSampleTime(null, [[], batch], '2025-01-21 23:50:20');
  assert.equal(anchor, '2025-01-21 23:50:00');
  assert.equal(firstMonitoringSampleTime(anchor, [[{timestampMs:start + 3_600_000}]], '2025-01-22 00:50:00'), anchor);
  assert.equal(firstMonitoringSampleTime(null, [[]], ''), null);
});
