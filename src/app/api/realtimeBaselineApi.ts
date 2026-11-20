import { authenticatedFetch } from './authToken';

export interface ResetRealtimeBaselineResponse {
  ok: boolean;
  wellId: string;
  reset: boolean;
  status: string;
  resetAt: string;
}

export async function resetRealtimeBaseline(endpoint: string, wellId: string) {
  const response = await authenticatedFetch(
    `${endpoint}/wells/${encodeURIComponent(wellId)}/baseline/reset`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-wcs-csrf': '1',
      },
    },
  );
  const data = await response.json().catch(() => ({})) as Partial<ResetRealtimeBaselineResponse> & { error?: string; detail?: string; title?: string };
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || data.detail || data.title || `HTTP ${response.status}`);
  }
  if (data.reset !== true) throw new Error(data.status === 'not_running' ? '当前井没有运行中的检测会话，参考未重置。' : '后端未确认重置参考。');
  return data as ResetRealtimeBaselineResponse;
}
