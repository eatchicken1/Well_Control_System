import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_MEASUREMENT_CONTRACT,
  defaultInletUnitForSignalType,
  defaultUnitForSignalType,
  normalizeMeasurementContract,
  validateMeasurementContract,
  type WellMeasurementContract,
} from './wellMeasurementContract.ts';

const REQUIRED = { requirePitCalibration: true };
const CREATE = { requirePitCalibration: false };

function contract(overrides: Partial<WellMeasurementContract>): WellMeasurementContract {
  return { ...DEFAULT_MEASUREMENT_CONTRACT, ...overrides };
}

test('default contract is accepted on create (backend allowUnconfigured)', () => {
  assert.equal(validateMeasurementContract(DEFAULT_MEASUREMENT_CONTRACT, CREATE), '');
});

test('default contract is rejected on update: backend requires a pit calibration identity', () => {
  assert.match(validateMeasurementContract(DEFAULT_MEASUREMENT_CONTRACT, REQUIRED), /池体积标定标识/);
});

test('update accepts an approved pit calibration identity', () => {
  assert.equal(validateMeasurementContract(contract({ pitCalibrationIdentity: 'CAL-PIT-2026-01' }), REQUIRED), '');
});

test('outlet: paddle opening requires the % unit', () => {
  assert.match(validateMeasurementContract(contract({ outletSignalUnit: 'L/s' }), CREATE), /必须是 %/);
  assert.equal(validateMeasurementContract(contract({ outletSignalUnit: '%', outletCalibrated: false }), CREATE), '');
});

test('outlet: true flow requires calibration and a true-flow unit', () => {
  const base = { outletSignalType: 'TRUE_FLOW_RATE' };
  assert.match(validateMeasurementContract(contract({ ...base, outletSignalUnit: 'L/s' }), CREATE), /现场标定/);
  assert.match(
    validateMeasurementContract(contract({ ...base, outletCalibrated: true, outletSignalUnit: '%' }), CREATE),
    /L\/s 或 m3\/s/,
  );
  assert.equal(
    validateMeasurementContract(contract({ ...base, outletCalibrated: true, outletSignalUnit: 'L/s' }), CREATE),
    '',
  );
});

test('outlet: unknown signal type is refused', () => {
  assert.match(validateMeasurementContract(contract({ outletSignalType: 'SOMETHING_ELSE' }), CREATE), /出口信号类型/);
});

test('inlet: the source unit is L/s even without a calibration record', () => {
  assert.match(validateMeasurementContract(contract({ inletCalibrated: true }), CREATE), /不能标记为已标定/);
  assert.equal(validateMeasurementContract(contract({ inletSignalUnit: 'L/s' }), CREATE), '');
  assert.equal(normalizeMeasurementContract(contract({ inletSignalUnit: 'unknown' })).inletSignalUnit, 'L/s');
});

test('inlet: true flow requires calibration, unit and a real profile version', () => {
  const base = { inletSignalType: 'TRUE_FLOW_RATE', inletCalibrated: true, inletSignalUnit: 'L/s' };
  assert.match(validateMeasurementContract(contract(base), CREATE), /入口配置版本/);
  assert.equal(
    validateMeasurementContract(contract({ ...base, inletProfileVersion: 'inlet-cal-2026-03' }), CREATE),
    '',
  );
  assert.match(
    validateMeasurementContract(contract({ ...base, inletProfileVersion: 'inlet-cal-2026-03', inletCalibrated: false }), CREATE),
    /现场标定/,
  );
});

test('normalize maps units to the canonical true-flow vocabulary', () => {
  const normalized = normalizeMeasurementContract(contract({
    outletSignalType: ' true_flow_rate ',
    outletSignalUnit: 'l/s',
    inletSignalType: 'true_flow_rate',
    inletSignalUnit: 'm³/s',
    inletProfileVersion: ' inlet-2026 ',
    pitCalibrationIdentity: ' CAL-01 ',
  }));
  assert.equal(normalized.outletSignalType, 'TRUE_FLOW_RATE');
  assert.equal(normalized.outletSignalUnit, 'L/s');
  assert.equal(normalized.inletSignalType, 'TRUE_FLOW_RATE');
  assert.equal(normalized.inletSignalUnit, 'm3/s');
  assert.equal(normalized.inletProfileVersion, 'inlet-2026');
  assert.equal(normalized.pitCalibrationIdentity, 'CAL-01');
});

test('normalize keeps the operator calibration assertion explicit', () => {
  const normalized = normalizeMeasurementContract(contract({ outletSignalType: 'TRUE_FLOW_RATE', outletCalibrated: false }));
  assert.equal(normalized.outletCalibrated, false);
});

test('signal-type changes propose a compatible unit', () => {
  assert.equal(defaultUnitForSignalType('TRUE_FLOW_RATE'), 'L/s');
  assert.equal(defaultUnitForSignalType('FLOW_PADDLE_OPENING'), '%');
  assert.equal(defaultInletUnitForSignalType('TRUE_FLOW_RATE'), 'L/s');
  assert.equal(defaultInletUnitForSignalType('UNKNOWN'), 'L/s');
});


test('an existing unconfigured calibration may be preserved but not cleared', () => {
  const options = { requirePitCalibration: true, allowExistingUnconfigured: true };
  assert.equal(validateMeasurementContract(DEFAULT_MEASUREMENT_CONTRACT, options), '');
  assert.match(validateMeasurementContract(contract({ pitCalibrationIdentity: '' }), options), /不能为空/);
  assert.match(validateMeasurementContract(DEFAULT_MEASUREMENT_CONTRACT, REQUIRED), /不能清除/);
  assert.equal(validateMeasurementContract(contract({ pitCalibrationIdentity: 'CAL-PIT-2026-01' }), options), '');
});
