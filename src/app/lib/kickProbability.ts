/** Backend probability is a fraction. Other risk measures use their own units. */
export function readKickProbability(value: unknown, status?: unknown): number | null {
  const key = typeof status === 'string' ? status.trim().toLowerCase().replace(/[_ -]/g, '') : '';
  if (['notcalibrated', 'uncalibrated', 'unavailable', 'notapplicable', 'invalid', 'outofdomain'].includes(key)) return null;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

export function probabilityPosition(value: number) {
  return 5 + 90 * value;
}

interface ProbabilitySample {
  kickProbability?: number | null;
  riskIndex?: number | null;
  level?: number | null;
  eventId?: string | null;
  eventState?: string;
}

export function displayedKickProbability(sample?: ProbabilitySample): number | null {
  if (!sample) return null;
  const calibrated = readKickProbability(sample.kickProbability);
  if (calibrated !== null) return calibrated;
  if (sample.level !== 0 || sample.eventId) return null;
  const state = sample.eventState?.trim().toLowerCase();
  return !state || ['normal', 'resolved', 'ended', 'closed'].includes(state) ? 0 : null;
}

export function readRiskIndex(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

export function displayedRiskIndex(sample?: ProbabilitySample): number | null {
  return sample ? readRiskIndex(sample.riskIndex) ?? 0 : null;
}

export function kickProbabilityCurve(
  rows: readonly (ProbabilitySample & { at: number })[], start: number, end: number,
  measure: 'probability' | 'risk' = 'probability',
) {
  const commands: string[] = [];
  const isolated: { x: number; y: number }[] = [];
  let previous: { at: number; x: number; y: number } | undefined;
  let connected = false;
  for (const row of rows) {
    const risk = measure === 'risk' ? displayedRiskIndex(row) : null;
    const probability = measure === 'probability' ? displayedKickProbability(row) : risk === null ? null : risk / 100;
    if (probability == null) {
      if (previous && !connected) isolated.push(previous);
      previous = undefined;
      continue;
    }
    const x = probabilityPosition(probability);
    const y = 100 * (row.at - start) / Math.max(1, end - start);
    if (previous && row.at - previous.at <= 30_000) {
      if (!connected) commands.push(`M ${previous.x} ${previous.y}`);
      commands.push(`L ${x} ${y}`);
      connected = true;
    } else {
      if (previous && !connected) isolated.push(previous);
      connected = false;
    }
    previous = { at:row.at, x, y };
  }
  if (previous && !connected) isolated.push(previous);
  return { path:commands.join(' '), isolated };
}
