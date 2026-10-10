import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mergeAlertSources,
  persistedEventAlert,
  persistedEventAlerts,
} from '../../../src/app/lib/persistedEventAlerts.ts';

/**
 * The warning-review table normalises well keys (`磨溪019H9`, `威204H494`)
 * while the workspace identifies a well by its display key (`磨溪019-H9`,
 * `威204H49-4`). Every dashed well used to lose its real events to that
 * mismatch, so the adapter is pinned here.
 */
const reviewRow = {
  eventId: 'realtime-磨溪019-H9-1e32600b8e3e46fe98c8d24cf0daae33:candidate-1',
  warningId: 58645,
  wellKey: '磨溪019H9',
  wellName: '磨溪019-H9',
  sessionCode: 'realtime-磨溪019-H9-1e32600b8e3e46fe98c8d24cf0daae33',
  startTime: '2025-06-01T00:00:00.0000000+00:00',
  endTime: '2025-06-01T00:20:00.0000000+00:00',
  highestLevel: 3,
  currentLevel: 3,
  status: 'ended',
  incidentState: 'resolved',
  eventTitle: 'L3：总池体积异常变化、出口流量异常变化',
  physicalDescription: '总池体积在近期窗口内增加约1.39m³。',
  primaryParameter: '总池体积异常变化',
  abnormalParameters: ['总池体积异常变化', '出口流量异常变化'],
  activeSignals: ['总池体积异常变化'],
  sampleCount: 15729,
  isAcknowledged: false,
};

test('a normalised well key is re-keyed to the workspace well id', () => {
  for (const well of ['磨溪019-H9', '威204H49-4', '足201H6-1', 'J001', '丰深1']) {
    const alerts = persistedEventAlerts([{ ...reviewRow, wellName: well }], {
      wellId: well,
      wellName: well,
    });
    assert.equal(alerts.length, 1, `${well} lost its persisted event`);
    assert.equal(alerts[0].wellId, well);
    assert.equal(alerts[0].wellName, well);
  }
});

test('a row belonging to another well is never relabelled', () => {
  const alerts = persistedEventAlerts([reviewRow], { wellId: '丰深1', wellName: '丰深1' });
  assert.deepEqual(alerts, []);
});

test('persisted rows expose the canonical identity and the peak level', () => {
  const alert = persistedEventAlert(reviewRow, { wellId: '磨溪019-H9', wellName: '磨溪019-H9' });
  assert.equal(alert.code, reviewRow.eventId);
  assert.equal(alert.backendEventId, reviewRow.eventId);
  assert.equal(alert.warningId, 58645);
  assert.equal(alert.formalEvalLevel, 3);
  assert.equal(alert.peakBackendLevel, 3);
  assert.equal(alert.count, 15729);
  assert.equal(alert.lifecycleStatus, 'ended');
  assert.match(alert.title, /总池体积/);
});

test('date and time describe the same source-civil clock', () => {
  // 2025-06-01T00:00:00Z is 08:00:00 on the China site.
  const alert = persistedEventAlert(reviewRow, { wellId: '磨溪019-H9', wellName: '磨溪019-H9' });
  assert.equal(alert.date, '2025-06-01');
  assert.equal(alert.time, '08:00:00');
  assert.equal(alert.lastTime, '08:20:00');
  assert.equal(alert.lastDate, '2025-06-01');
});

test('an unresolved persisted event does not fabricate a duration', () => {
  const alert = persistedEventAlert(
    { ...reviewRow, status: 'active', incidentState: 'open', endTime: '' },
    { wellId: '磨溪019-H9', wellName: '磨溪019-H9' },
  );
  assert.equal(alert.endTime, undefined);
  assert.equal(alert.lastTime, '');
  assert.equal(alert.lastDate, '');
});

test('live rows win on identity collisions and persisted rows fill the rest', () => {
  const alert = persistedEventAlert(reviewRow, { wellId: '磨溪019-H9', wellName: '磨溪019-H9' });
  const live = [{
    id: 1,
    code: reviewRow.eventId,
    backendEventId: reviewRow.eventId,
    wellId: '磨溪019-H9',
    time: '',
    date: '',
    level: 'warning',
    message: '',
    acknowledged: false,
    backendLevel: 3,
    peakBackendLevel: 3,
    formalEvalLevel: 3,
    peakFormalEvalLevel: 3,
    activeSignals: [],
    eventState: 'open',
    pumpState: 'Unknown',
  }];
  const merged = mergeAlertSources(live, [alert, { ...alert, code: 'other', backendEventId: 'other' }]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0], live[0]);
  assert.equal(merged[1].code, 'other');
});
