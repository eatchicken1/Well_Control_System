const numeric = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

export function referenceSessionIdentity(runtime) {
  const wellId = runtime?.selectedWellId || '';
  const mode = runtime?.activeViewMode || runtime?.dataSourceState?.activeViewMode || 'realtime';
  const session = (mode === 'historyReplay' ? runtime?.historyRuntimeStates : runtime?.wellRuntimeStates)?.[wellId];
  const data = runtime?.selectedWellView?.currentData || {};
  return JSON.stringify([runtime?.user?.id || runtime?.user?.username || '', wellId, mode,
    session?.sessionCode || runtime?.selectedWellView?.sessionCode || '',
    session?.selectedReplayStartTime || session?.startedSampleTime || '',
    data.measurementContractVersion || '', data.outletSemantic || '', data.outletUnit || '']);
}

export function appendReferenceSample(cache, identity, wellId, sample) {
  const current = cache?.identity === identity ? cache : { identity, wellId, lastTime: '', rows: [] };
  if (!sample?.time || current.lastTime === sample.time) return current;
  return { identity, wellId, lastTime: sample.time, rows: [...current.rows, sample].slice(-1440) };
}

export function referenceSiToDisplay(channel, value, outletUnit, outletSemantic) {
  const n = numeric(value);
  if (n == null) return null;
  if (channel === 'standpipe_pressure' || channel === 'casing_pressure') return n / 1_000_000;
  if (channel === 'outlet_density') return n / 1_000;
  if (channel !== 'outlet_flow') return n;
  if (outletSemantic === 'ValveOpeningProxy' && outletUnit === '%') return n;
  if (['TrueVolumetricFlow', 'TrueReturnFlow'].includes(outletSemantic)) {
    if (outletUnit === 'L/s') return n * 1000;
    if (outletUnit === 'm3/s' || outletUnit === 'm³/s') return n;
  }
  return null;
}

export function referenceChannel(record, key) {
  const block = record?.baseline ?? record?.Baseline;
  return (block?.channels ?? block?.Channels ?? []).find(row => (row.channel ?? row.Channel) === key);
}

// The server owns derived-pressure alignment. Never reconstruct it by adding
// the current casing sample to a standpipe curve in the browser.
export function referenceComparisonValue(record, key, quantity) {
  const row = referenceChannel(record, key);
  if (!row || (quantity && (row.quantity ?? row.Quantity ?? '') !== quantity)) return null;
  const value = numeric(row.currentSiValue ?? row.CurrentSiValue);
  return value == null ? null : key === 'standpipe_pressure' ? value / 1_000_000 : value;
}

export function referenceExpectedValue(record, key, quantity) {
  const row = referenceChannel(record, key);
  if (!row || (quantity && (row.quantity ?? row.Quantity ?? '') !== quantity)) return null;
  return numeric(row.expectedSiValue ?? row.ExpectedSiValue);
}
