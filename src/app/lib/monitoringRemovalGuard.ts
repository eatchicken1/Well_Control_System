export interface RemovableRuntimeState {
  isRunning?: boolean;
  isBackendRunning?: boolean;
  status?: string;
  backendRuntimeStatus?: string;
}

const ACTIVE_CONNECTION_STATES = new Set(['connected', 'connecting', 'reconnecting', 'catchingup']);
const ACTIVE_BACKEND_STATES = new Set(['running', 'recovering', 'stopping']);
const TERMINAL_BACKEND_STATES = new Set(['completed', 'stopped', 'faulted']);

export function isMonitoringRuntimeActive(runtime?: RemovableRuntimeState | null) {
  if (!runtime) return false;
  const status = String(runtime.status || '').toLowerCase();
  const backendStatus = String(runtime.backendRuntimeStatus || '').toLowerCase();
  if (runtime.isRunning === true) return true;
  if (TERMINAL_BACKEND_STATES.has(backendStatus)) return false;
  if (ACTIVE_CONNECTION_STATES.has(status)) return true;
  return runtime.isBackendRunning === true || ACTIVE_BACKEND_STATES.has(backendStatus);
}

export function wellRemovalBlockReason(
  realtimeRuntime?: RemovableRuntimeState | null,
  historyRuntime?: RemovableRuntimeState | null,
  startPending = false,
) {
  if (startPending || isMonitoringRuntimeActive(realtimeRuntime)) {
    return '该井正在实时监测，请先在监测页面手动暂停或停止后再移除';
  }
  if (isMonitoringRuntimeActive(historyRuntime)) {
    return '该井正在历史回放，请先在回放页面手动暂停或停止后再移除';
  }
  return null;
}
