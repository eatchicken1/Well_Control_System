import { authenticatedFetch } from './authToken.ts';

export interface ActiveReplaySession {
  sessionCode: string;
  runtimeId: string;
  startTime: string | null;
  currentSampleTime: string | null;
  currentSourceRowNo: number | null;
  replayRateMs?: number | null;
  backendRuntimeStatus: string;
}

export async function fetchActiveReplaySession(url: string, signal: AbortSignal): Promise<ActiveReplaySession | null> {
  const response = await authenticatedFetch(url, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { session } = await response.json() as { session?: ActiveReplaySession | null };
  return session?.sessionCode && session.backendRuntimeStatus === 'Running' ? session : null;
}

/** A stopped local stream is not proof that the server stopped its detector. */
export async function requestMonitoringStop(url: string) {
  const response = await authenticatedFetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) {
    throw new Error(result.error || result.detail || `停止请求失败（HTTP ${response.status}）`);
  }
  const status = String(result.status || '').toLowerCase();
  if (result.stopped !== true && result.sessionStopped !== true && !['stopped', 'not_running', 'completed'].includes(status)) {
    throw new Error('后端尚未确认停止，请重试或核对会话状态');
  }
}
