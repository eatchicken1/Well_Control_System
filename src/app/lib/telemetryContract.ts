export type OutletSemanticKind = 'TrueVolumetricFlow' | 'TrueReturnFlow' | 'ValveOpeningProxy' | 'UnknownProxy' | string;

export function wellMasterOutletProfile(record: Record<string, unknown>): {
  outletUnit: string;
  outletSemantic: OutletSemanticKind;
} {
  const value = (...keys: string[]) => {
    for (const key of keys) {
      if (record[key] !== undefined && record[key] !== null) return record[key];
    }
    return undefined;
  };
  const type = String(value('outletSignalType', 'outlet_signal_type', 'OutletSignalType') || '').trim().toUpperCase();
  const unit = String(value('outletSignalUnit', 'outlet_signal_unit', 'OutletSignalUnit') || '').trim();
  const calibratedValue = value('outletCalibrated', 'outlet_calibrated', 'OutletCalibrated');
  const calibrated = calibratedValue === true || calibratedValue === 1 || String(calibratedValue).toLowerCase() === 'true';
  const normalizedUnit = unit.toLowerCase().replace('³', '3').replace('^', '');
  const configuredUnit = normalizedUnit === '%'
    ? '%'
    : normalizedUnit === 'l/s' || normalizedUnit === 'l/sec'
      ? 'L/s'
      : normalizedUnit === 'm3/s'
        ? 'm3/s'
        : unit || 'unknown';

  if (type === 'FLOW_PADDLE_OPENING' && normalizedUnit === '%') {
    return { outletUnit: '%', outletSemantic: 'ValveOpeningProxy' };
  }
  if (type === 'TRUE_FLOW_RATE' && calibrated && (normalizedUnit === 'l/s' || normalizedUnit === 'l/sec')) {
    return { outletUnit: 'L/s', outletSemantic: 'TrueVolumetricFlow' };
  }
  if (type === 'TRUE_FLOW_RATE' && calibrated && normalizedUnit === 'm3/s') {
    return { outletUnit: 'm3/s', outletSemantic: 'TrueVolumetricFlow' };
  }
  return { outletUnit: configuredUnit, outletSemantic: 'UnknownProxy' };
}

export function computeObservedFlowDelta(
  flowIn: number | null,
  flowOut: number | null,
  outletSemantic: string | undefined,
): number | null {
  if (!isTrueFlowSemantic(outletSemantic)) return null;
  if (flowIn === null || flowOut === null) return null;
  if (!Number.isFinite(flowIn) || !Number.isFinite(flowOut)) return null;
  return flowOut - flowIn;
}

export function isTrueFlowSemantic(semantic: string | undefined | null): boolean {
  if (!semantic) return false;
  return /^true(volumetric|return)flow$/i.test(semantic)
    || semantic === 'TrueVolumetricFlow'
    || semantic === 'TrueReturnFlow';
}

export function isValveOpeningSemantic(semantic: string | undefined | null): boolean {
  if (!semantic) return false;
  return /valve|opening|开度/i.test(semantic)
    || semantic === 'ValveOpeningProxy';
}

export function isUnknownSemantic(semantic: string | undefined | null): boolean {
  return !isTrueFlowSemantic(semantic) && !isValveOpeningSemantic(semantic);
}

export function outletDisplayLabel(semantic: string | undefined | null): string {
  // The operator-facing HMI has one stable parameter name.  The semantic
  // still controls what calculations are permitted, but must not rename the
  // displayed measurement to a hardware-specific term.
  return '出口流量';
}

export function outletParameterText(text: string): string {
  return text.replace(/出口(?:挡板)?开度|出口(?:流量)?信号/g, '出口流量');
}

export function inletFlowDisplayUnit(configuredUnit?: string | null): string {
  const unit = configuredUnit?.trim().toLowerCase().replace('³', '3').replace('^', '');
  // The inlet telemetry field uses L/s when legacy profiles omit the native unit.
  return unit === 'm3/s' ? 'm³/s' : 'L/s';
}

export function outletDisplayUnit(
  semantic: string | undefined | null,
  configuredUnit: string | undefined | null,
): string {
  if (isValveOpeningSemantic(semantic)) return '%';
  if (isTrueFlowSemantic(semantic)) {
    return configuredUnit && !/^unknown$/i.test(configuredUnit) ? configuredUnit : 'L/s';
  }
  if (configuredUnit && !/^unknown$/i.test(configuredUnit)) return configuredUnit;
  return '--';
}

export function readNullableNumber(
  record: Record<string, unknown>,
  keys: string[],
  previous: number | null = null,
): number | null {
  const fallback = previous !== null && Number.isFinite(Number(previous))
    ? Number(previous)
    : null;
  let supplied = false;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(record, key)) supplied = true;
    const value = record[key];
    if (value !== undefined && value !== null && value !== '') {
      const n = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(n)) return n;
    }
  }
  const entries = Object.entries(record);
  for (const key of keys) {
    const normalizedKey = key.toLowerCase();
    if (entries.some(([recordKey]) => recordKey.toLowerCase() === normalizedKey)) supplied = true;
    const matched = entries.find(([recordKey, v]) => (
      recordKey.toLowerCase() === normalizedKey
      && v !== undefined
      && v !== null
      && v !== ''
    ));
    if (matched) {
      const n = typeof matched[1] === 'number' ? matched[1] : Number(matched[1]);
      if (Number.isFinite(n)) return n;
    }
  }
  return supplied ? null : fallback;
}
