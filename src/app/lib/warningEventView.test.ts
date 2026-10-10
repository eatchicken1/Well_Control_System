import assert from 'node:assert/strict';
import test from 'node:test';
import { isEnded, lifecycleKey, lifecycleLabel } from './warningEventView.ts';
import type { WarningEventReviewItem } from '../api/warningsApi';

/**
 * The review API answers with `incidentState` (the backend SafetyIncidentState);
 * `candidateState` only exists on older payloads. Reading the wrong name used to
 * collapse every row to the coarse persisted `status`.
 */
function event(overrides: Partial<WarningEventReviewItem>): WarningEventReviewItem {
  return {
    eventId: 'rt-000004:candidate-9',
    warningId: 9,
    warningCode: 'W9',
    sessionId: 1,
    wellId: 23,
    wellKey: 'rt_000004',
    wellName: '测试井',
    sessionCode: 's-1',
    startTime: '2026-09-01 10:00:00',
    endTime: '',
    highestLevel: 3,
    currentLevel: 3,
    status: 'active',
    needsManualReview: false,
    eventTitle: 'L3：总池体积持续增加',
    physicalDescription: '总池体积持续增加。',
    primaryParameter: '总池体积持续增加',
    abnormalParameters: [],
    primarySignal: '',
    activeSignals: [],
    reason: '',
    sampleCount: 12,
    isAcknowledged: false,
    acknowledgedBy: '',
    acknowledgedAt: '',
    acknowledgementCount: 0,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  };
}

test('lifecycleKey prefers the canonical incidentState', () => {
  assert.equal(lifecycleKey(event({ incidentState: 'Hold', status: 'active' })), 'hold');
  assert.equal(lifecycleKey(event({ incidentState: 'Recovery', status: 'active' })), 'recovery');
  assert.equal(lifecycleKey(event({ incidentState: 'ClosedUnresolved', status: 'ended' })), 'closedunresolved');
});

test('lifecycleKey still reads the legacy candidateState alias', () => {
  assert.equal(lifecycleKey(event({ candidateState: 'Hold', status: 'active' })), 'hold');
});

test('lifecycleKey falls back to the persisted status when no incident state is sent', () => {
  assert.equal(lifecycleKey(event({ status: 'ended' })), 'ended');
});

test('hold and recovery keep their operator wording instead of plain 预警中', () => {
  assert.equal(lifecycleLabel(event({ incidentState: 'Hold', status: 'active' })), '保持（解释冻结）');
  assert.equal(lifecycleLabel(event({ incidentState: 'Recovery', status: 'active' })), '恢复观察');
  assert.equal(lifecycleLabel(event({ incidentState: 'Watch', status: 'active' })), '异常观察');
  assert.equal(lifecycleLabel(event({ incidentState: 'Open', status: 'active' })), '预警中');
});

test('terminal incident states are detected as ended', () => {
  assert.equal(isEnded(event({ incidentState: 'Resolved', status: 'active' })), true);
  assert.equal(isEnded(event({ incidentState: 'ClosedUnresolved', status: 'active' })), true);
  assert.equal(isEnded(event({ incidentState: 'Open', status: 'active' })), false);
  assert.equal(lifecycleLabel(event({ incidentState: 'ClosedUnresolved', status: 'ended' })), '已关闭·未解除');
});

test('an acknowledged row keeps the acknowledgement label regardless of state', () => {
  assert.equal(lifecycleLabel(event({ incidentState: 'Open', status: 'active', isAcknowledged: true })), '已确认');
});
