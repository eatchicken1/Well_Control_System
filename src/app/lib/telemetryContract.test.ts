import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeObservedFlowDelta,
  inletFlowDisplayUnit,
  outletDisplayLabel,
  outletDisplayUnit,
  outletParameterText,
  wellMasterOutletProfile,
  isTrueFlowSemantic,
  isValveOpeningSemantic,
  readNullableNumber,
} from './telemetryContract.ts';

test('inlet display uses the protocol unit for legacy profiles and preserves explicit native volume units', () => {
  for (const unit of [undefined, '', 'unknown', 'L/s']) assert.equal(inletFlowDisplayUnit(unit), 'L/s');
  assert.equal(inletFlowDisplayUnit('m^3/s'), 'm³/s');
});

test('well_master outlet profile keeps each well own unit and semantic', () => {
  assert.deepEqual(wellMasterOutletProfile({
    outletSignalType: 'FLOW_PADDLE_OPENING',
    outletSignalUnit: '%',
    outletCalibrated: false,
  }), { outletUnit: '%', outletSemantic: 'ValveOpeningProxy' });
  assert.deepEqual(wellMasterOutletProfile({
    outlet_signal_type: 'TRUE_FLOW_RATE',
    outlet_signal_unit: 'L/s',
    outlet_calibrated: true,
  }), { outletUnit: 'L/s', outletSemantic: 'TrueVolumetricFlow' });
  assert.deepEqual(wellMasterOutletProfile({
    outletSignalType: 'TRUE_FLOW_RATE',
    outletSignalUnit: 'L/s',
    outletCalibrated: false,
  }), { outletUnit: 'L/s', outletSemantic: 'UnknownProxy' });
});

test('Qout=null Qin=40 → flowDelta=null', () => {
  assert.equal(computeObservedFlowDelta(40, null, 'TrueVolumetricFlow'), null);
});

test('Qin=null Qout=38 → flowDelta=null', () => {
  assert.equal(computeObservedFlowDelta(null, 38, 'TrueVolumetricFlow'), null);
});

test('TrueFlow: Qin=40 Qout=38 → flowDelta=-2', () => {
  assert.equal(computeObservedFlowDelta(40, 38, 'TrueVolumetricFlow'), -2);
});

test('TrueFlow: Qin=40 Qout=43 → flowDelta=+3', () => {
  assert.equal(computeObservedFlowDelta(40, 43, 'TrueReturnFlow'), 3);
});

test('ValveOpeningProxy: Qin=40 Qout=45(%) → flowDelta=null', () => {
  assert.equal(computeObservedFlowDelta(40, 45, 'ValveOpeningProxy'), null);
});

test('UnknownProxy → flowDelta=null', () => {
  assert.equal(computeObservedFlowDelta(40, 42, 'UnknownProxy'), null);
});

test('undefined semantic → flowDelta=null', () => {
  assert.equal(computeObservedFlowDelta(40, 42, undefined), null);
});

test('outlet semantic label: TrueFlow → 出口流量', () => {
  assert.equal(outletDisplayLabel('TrueVolumetricFlow'), '出口流量');
  assert.equal(outletDisplayLabel('TrueReturnFlow'), '出口流量');
});

test('outlet semantic label: proxy → 出口流量', () => {
  assert.equal(outletDisplayLabel('ValveOpeningProxy'), '出口流量');
});

test('outlet semantic label: Unknown → 出口流量', () => {
  assert.equal(outletDisplayLabel('UnknownProxy'), '出口流量');
  assert.equal(outletDisplayLabel(undefined), '出口流量');
});

test('legacy outlet labels use the log sheet name without altering values or units', () => {
  assert.equal(outletParameterText('出口挡板开度由 20% 升至 32%'), '出口流量由 20% 升至 32%');
  assert.equal(outletParameterText('出口开度、出口信号、出口流量信号'), '出口流量、出口流量、出口流量');
  assert.equal(outletParameterText('出口流量 18 L/s'), '出口流量 18 L/s');
});

test('outlet display unit: ValveOpening → %', () => {
  assert.equal(outletDisplayUnit('ValveOpeningProxy', 'L/s'), '%');
});

test('outlet display unit: TrueFlow with configured unit', () => {
  assert.equal(outletDisplayUnit('TrueVolumetricFlow', 'L/s'), 'L/s');
});

test('outlet display unit: TrueFlow without configured unit → L/s default', () => {
  assert.equal(outletDisplayUnit('TrueVolumetricFlow', undefined), 'L/s');
  assert.equal(outletDisplayUnit('TrueReturnFlow', 'unknown'), 'L/s');
});

test('outlet display unit: Unknown → --', () => {
  assert.equal(outletDisplayUnit('UnknownProxy', undefined), '--');
  assert.equal(outletDisplayUnit(undefined, 'unknown'), '--');
});

test('readNullableNumber returns null for missing key', () => {
  assert.equal(readNullableNumber({ a: 1 }, ['b', 'c']), null);
});

test('readNullableNumber returns value for present key', () => {
  assert.equal(readNullableNumber({ flowIn: 40 }, ['flowIn']), 40);
});

test('readNullableNumber returns null for empty string', () => {
  assert.equal(readNullableNumber({ x: '' }, ['x']), null);
});

test('readNullableNumber returns null for non-finite', () => {
  assert.equal(readNullableNumber({ x: 'NaN' }, ['x']), null);
  assert.equal(readNullableNumber({ x: Infinity }, ['x']), null);
});

test('readNullableNumber keeps the previous finite measurement for sparse frames', () => {
  assert.equal(readNullableNumber({}, ['flowIn'], 16.5), 16.5);
  assert.equal(readNullableNumber({ flowIn: null }, ['flowIn'], 16.5), null);
  assert.equal(readNullableNumber({ flowIn: '' }, ['flowIn'], 16.5), null);
  assert.equal(readNullableNumber({ flowIn: 0 }, ['flowIn'], 16.5), 0);
});

test('isTrueFlowSemantic identifies true flow variants', () => {
  assert.equal(isTrueFlowSemantic('TrueVolumetricFlow'), true);
  assert.equal(isTrueFlowSemantic('TrueReturnFlow'), true);
  assert.equal(isTrueFlowSemantic('ValveOpeningProxy'), false);
  assert.equal(isTrueFlowSemantic('UnknownProxy'), false);
  assert.equal(isTrueFlowSemantic(undefined), false);
});

test('isValveOpeningSemantic identifies valve opening', () => {
  assert.equal(isValveOpeningSemantic('ValveOpeningProxy'), true);
  assert.equal(isValveOpeningSemantic('TrueVolumetricFlow'), false);
  assert.equal(isValveOpeningSemantic(undefined), false);
});
