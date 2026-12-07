/**
 * The stream endpoint has two distinct contracts. Keep the wire value in one
 * place so a realtime attachment never relies on the server's default mode.
 */
export type RealtimeStreamMode = 'realtime' | 'historyReplay';

export function withMonitoringModeQuery(url: URL, mode: RealtimeStreamMode): URL {
  const next = new URL(url.toString());
  next.searchParams.set('monitoringMode', mode === 'historyReplay' ? 'history_replay' : 'realtime');
  return next;
}

/**
 * History events shown by the SSE stream must be durable so their canonical
 * event ids can be opened by the warning-review detail endpoint.
 */
export function withMonitoringStreamContract(url: URL, mode: RealtimeStreamMode, latestOnly = false): URL {
  const next = withMonitoringModeQuery(url, mode);
  if (mode === 'historyReplay') next.searchParams.set('persistEvents', 'true');
  else next.searchParams.delete('persistEvents');

  if (mode === 'realtime' && latestOnly) {
    next.searchParams.set('latestOnly', 'true');
    next.searchParams.delete('afterSampleTime');
    next.searchParams.delete('afterSourceRowNo');
    next.searchParams.delete('lastEventId');
  } else {
    next.searchParams.delete('latestOnly');
  }
  return next;
}
