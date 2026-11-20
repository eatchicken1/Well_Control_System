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

test('closed L1 observations retain the backend manual-review requirement', () => {
  const alert = persistedEventAlert({ ...reviewRow, highestLevel: 1, currentLevel: 0,
    incidentState: 'closedunresolved', needsManualReview: true });
  assert.equal(alert.needsManualReview, true);
});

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
  // API suffixes do not shift the literal source-civil clock.
  const alert = persistedEventAlert(reviewRow, { wellId: '磨溪019-H9', wellName: '磨溪019-H9' });
  assert.equal(alert.date, '2025-06-01');
  assert.equal(alert.time, '00:00:00');
  assert.equal(alert.lastTime, '00:20:00');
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

test('an explicit server end time survives stale active and recovery labels', () => {
  const alert = persistedEventAlert({ ...reviewRow, status:'active', incidentState:'Recovery' }, { wellId:'磨溪019-H9' });
  assert.equal(alert.endTime, reviewRow.endTime);
  assert.equal(alert.lifecycleStatus, 'ended');
  assert.equal(alert.lastTime,'00:20:00');
});

test('server acknowledgement and warning id enrich a live event without replacing its current warning', () => {
  const [event] = mergeAlertSources([
    { code:'s:candidate-1', backendEventId:'well:s:candidate-1', backendLevel:2, acknowledged:false },
  ], [
    { code:'s:candidate-1', backendEventId:'s:candidate-1', backendLevel:0, warningId:17, acknowledged:true, acknowledgedBy:'operator' },
  ]);
  assert.equal(event.backendLevel, 2);
  assert.equal(event.warningId, 17);
  assert.equal(event.acknowledged, true);
  assert.equal(event.acknowledgedBy, 'operator');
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
  assert.equal(merged[0].backendLevel, live[0].backendLevel);
  assert.equal(merged[0].eventState, live[0].eventState);
  assert.equal(merged[0].warningId, alert.warningId);
  assert.equal(merged[1].code, 'other');
});

test('a newer server closure replaces a stale live lifecycle without losing acknowledgement or peak', () => {
  const [event] = mergeAlertSources([{ code:'s:1', backendEventId:'well:s:1', lastObservedAt:'2026-10-12 10:00:00', eventState:'hold', backendLevel:3, peakBackendLevel:4, acknowledged:true }],
    [{ code:'s:1', backendEventId:'s:1', endTime:'2026-10-12 10:05:00', eventState:'resolved', lifecycleStatus:'ended', backendLevel:0, peakBackendLevel:3, acknowledged:false, warningId:12 }]);
  assert.equal(event.eventState, 'resolved');
  assert.equal(event.backendLevel, 0);
  assert.equal(event.peakBackendLevel, 4);
  assert.equal(event.acknowledged, true);
});

test('an older persisted closure does not replace a newer source observation', () => {
  const [event] = mergeAlertSources([{ code:'s:1', lastObservedAt:'2026-10-12 10:10:00', backendLevel:2, eventState:'open' }],
    [{ code:'s:1', endTime:'2026-10-12 10:05:00', backendLevel:0, eventState:'resolved' }]);
  assert.equal(event.eventState,'open');
});

test('new review records refresh an already-acknowledged event without reverting its lifecycle', () => {
  const live = { code:'s:1', warningId:12, acknowledged:true, acknowledgementCount:1, acknowledgedBy:'a', acknowledgedAt:'2026-10-12 10:00:00', eventState:'resolved' };
  const [event] = mergeAlertSources([live], [{ ...live, acknowledgementCount:2, acknowledgedBy:'b', acknowledgedAt:'2026-10-12 10:01:00' }]);
  assert.equal(event.acknowledgementCount,2);
  assert.equal(event.acknowledgedBy,'b');
  assert.equal(event.eventState,'resolved');
  const [notReverted] = mergeAlertSources([event],[live]);
  assert.equal(notReverted.acknowledgedBy,'b');
  assert.equal(notReverted.acknowledgementCount,2);
});


test('persisted events sort by full source time across midnight rather than by identity', () => {
  const rows = [
    {...reviewRow, eventId:'z-old', startTime:'2025-06-01T23:59:00'},
    {...reviewRow, eventId:'a-new', startTime:'2025-06-02T00:01:00'},
  ];
  assert.deepEqual(persistedEventAlerts(rows).map(row => row.code), ['a-new', 'z-old']);
});
