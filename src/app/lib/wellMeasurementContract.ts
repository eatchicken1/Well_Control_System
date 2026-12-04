/**
 * Mirrors the backend's well measurement-channel contract
 * (`WellMasterOutletSignalContract`, `WellMasterInletSignalContract` and
 * `MySqlWellProfileService.RequiredPitCalibrationIdentity`) so the operator sees
 * a field-level message instead of an HTTP 400 from the well-management API.
 *
 * The vocabulary is versioned server state, never a client invention: the
 * values written here are persisted verbatim into `well_master` and decide
 * whether an absolute Qout-Qin assessment is authorized for the well.
 */

export const OUTLET_SIGNAL_TYPE_FLOW_PADDLE = 'FLOW_PADDLE_OPENING';
export const OUTLET_SIGNAL_TYPE_TRUE_FLOW = 'TRUE_FLOW_RATE';
export const INLET_SIGNAL_TYPE_UNKNOWN = 'UNKNOWN';
/** The inlet true-flow vocabulary reuses the outlet's TRUE_FLOW_RATE literal. */
export const INLET_SIGNAL_TYPE_TRUE_FLOW = OUTLET_SIGNAL_TYPE_TRUE_FLOW;
export const DEFAULT_OUTLET_PROFILE_VERSION = 'well-master-v1';
export const DEFAULT_INLET_PROFILE_VERSION = 'unconfigured';
/** An explicit marker for a well that has no approved pit calibration. */
export const UNCONFIGURED_PIT_CALIBRATION = 'unconfigured';

export interface WellMeasurementContract {
  outletSignalType: string;
  outletSignalUnit: string;
  outletCalibrated: boolean;
  outletProfileVersion: string;
  inletSignalType: string;
  inletSignalUnit: string;
  inletCalibrated: boolean;
  inletProfileVersion: string;
  pitCalibrationIdentity: string;
}

/** Matches the C# property initializers, so an untouched create form keeps the
 *  exact payload the backend used before this contract was exposed. */
export const DEFAULT_MEASUREMENT_CONTRACT: WellMeasurementContract = {
  outletSignalType: OUTLET_SIGNAL_TYPE_FLOW_PADDLE,
  outletSignalUnit: '%',
  outletCalibrated: false,
  outletProfileVersion: DEFAULT_OUTLET_PROFILE_VERSION,
  inletSignalType: INLET_SIGNAL_TYPE_UNKNOWN,
  inletSignalUnit: 'unknown',
  inletCalibrated: false,
  inletProfileVersion: DEFAULT_INLET_PROFILE_VERSION,
  pitCalibrationIdentity: UNCONFIGURED_PIT_CALIBRATION,
};

export const OUTLET_SIGNAL_TYPE_OPTIONS = [
  { value: OUTLET_SIGNAL_TYPE_FLOW_PADDLE, label: '挡板开度代理量（%，不代表体积流量）' },
  { value: OUTLET_SIGNAL_TYPE_TRUE_FLOW, label: '真实体积流量（已标定 L/s 或 m3/s）' },
];

export const INLET_SIGNAL_TYPE_OPTIONS = [
  { value: INLET_SIGNAL_TYPE_UNKNOWN, label: '未定（禁止绝对流量差）' },
  { value: INLET_SIGNAL_TYPE_TRUE_FLOW, label: '真实体积流量（已标定 L/s 或 m3/s）' },
];

export const MEASUREMENT_CONTRACT_FIELDS: Array<keyof WellMeasurementContract> = [
  'outletSignalType',
  'outletSignalUnit',
  'outletCalibrated',
  'outletProfileVersion',
  'inletSignalType',
  'inletSignalUnit',
  'inletCalibrated',
  'inletProfileVersion',
  'pitCalibrationIdentity',
];

function isTrueFlowUnit(unit: string) {
  return /^(l\/s|l\/sec|m3\/s|m³\/s)$/i.test(unit.trim());
}

function normalizeTrueFlowUnit(unit: string) {
  return /^l\//i.test(unit.trim()) ? 'L/s' : 'm3/s';
}

/**
 * Returns the canonical unit implied by a signal type, so a type change can
 * never leave an unsupported type/unit pair behind.
 */
export function defaultUnitForSignalType(signalType: string) {
  return signalType === OUTLET_SIGNAL_TYPE_TRUE_FLOW ? 'L/s' : '%';
}

export function defaultInletUnitForSignalType(signalType: string) {
  return signalType === OUTLET_SIGNAL_TYPE_TRUE_FLOW ? 'L/s' : 'unknown';
}

/** Normalizes an operator-editable contract into the shape the backend expects. */
export function normalizeMeasurementContract(contract: WellMeasurementContract): WellMeasurementContract {
  const outletSignalType = contract.outletSignalType.trim().toUpperCase();
  const inletSignalType = contract.inletSignalType.trim().toUpperCase();
  return {
    outletSignalType,
    outletSignalUnit: outletSignalType === OUTLET_SIGNAL_TYPE_TRUE_FLOW
      ? normalizeTrueFlowUnit(contract.outletSignalUnit)
      : contract.outletSignalUnit.trim(),
    // Calibration stays an explicit operator assertion: it is never inferred
    // from the selected signal type, because a falsely calibrated inlet/outlet
    // profile authorizes an absolute Qout-Qin assessment.
    outletCalibrated: contract.outletCalibrated,
    outletProfileVersion: contract.outletProfileVersion.trim() || DEFAULT_OUTLET_PROFILE_VERSION,
    inletSignalType,
    inletSignalUnit: inletSignalType === OUTLET_SIGNAL_TYPE_TRUE_FLOW
      ? normalizeTrueFlowUnit(contract.inletSignalUnit)
      : contract.inletSignalUnit.trim(),
    inletCalibrated: contract.inletCalibrated,
    inletProfileVersion: contract.inletProfileVersion.trim() || DEFAULT_INLET_PROFILE_VERSION,
    pitCalibrationIdentity: contract.pitCalibrationIdentity.trim(),
  };
}

/**
 * Client-side mirror of the backend rules. An empty string means "the backend
 * will accept this"; anything else is shown to the operator before submitting.
 *
 * Updates may preserve the explicit unconfigured marker only when it was
 * already present; a configured identity may not be cleared.
 */
export function validateMeasurementContract(
  contract: WellMeasurementContract,
  options: { requirePitCalibration: boolean; allowExistingUnconfigured?: boolean },
): string {
  const outletType = contract.outletSignalType.trim().toUpperCase();
  const outletUnit = contract.outletSignalUnit.trim();
  const inletType = contract.inletSignalType.trim().toUpperCase();
  const inletUnit = contract.inletSignalUnit.trim();
  const inletVersion = contract.inletProfileVersion.trim();

  if (outletType === OUTLET_SIGNAL_TYPE_FLOW_PADDLE) {
    if (outletUnit !== '%') return '出口信号类型为挡板开度代理量时，出口信号单位必须是 %。';
  } else if (outletType === OUTLET_SIGNAL_TYPE_TRUE_FLOW) {
    if (!contract.outletCalibrated) return '出口信号类型为真实体积流量时，必须先完成现场标定（勾选“已标定”）。';
    if (!isTrueFlowUnit(outletUnit)) return '已标定的出口真实流量，单位必须是 L/s 或 m3/s。';
  } else {
    return '出口信号类型只支持 FLOW_PADDLE_OPENING 或 TRUE_FLOW_RATE。';
  }

  if (inletType === INLET_SIGNAL_TYPE_UNKNOWN) {
    if (contract.inletCalibrated) return '入口信号类型未定时不能标记为已标定。';
    if (inletUnit && inletUnit.toLowerCase() !== 'unknown') return '入口信号类型未定时，入口信号单位应填 unknown。';
  } else if (inletType === INLET_SIGNAL_TYPE_TRUE_FLOW) {
    if (!contract.inletCalibrated) return '入口信号类型为真实体积流量时，必须先完成现场标定（勾选“已标定”）。';
    if (!isTrueFlowUnit(inletUnit)) return '已标定的入口真实流量，单位必须是 L/s 或 m3/s。';
    if (!inletVersion || inletVersion.toLowerCase() === DEFAULT_INLET_PROFILE_VERSION) {
      return `入口已标定时，入口配置版本不能是 ${DEFAULT_INLET_PROFILE_VERSION}，请填写实际标定版本号。`;
    }
  } else {
    return '入口信号类型只支持 UNKNOWN 或 TRUE_FLOW_RATE。';
  }

  const pitIdentity = contract.pitCalibrationIdentity.trim();
  if (options.requirePitCalibration && !pitIdentity) {
    return '池体积标定标识不能为空；未配置时请保留 unconfigured。';
  }
  if (options.requirePitCalibration && pitIdentity.toLowerCase() === UNCONFIGURED_PIT_CALIBRATION && !options.allowExistingUnconfigured) {
    return '已批准的池体积标定标识不能清除为未配置。';
  }
  return '';
}
