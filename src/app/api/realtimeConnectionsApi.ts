import { authenticatedFetch } from './authToken.ts';

export interface RealtimeConnectionConfig {
  enabled: boolean;
  transport: 'tcp' | 'udp';
  host: string | null;
  port: number;
  senderAddress: string | null;
  connectTimeoutSeconds: number;
}

export interface RealtimeConnectionState {
  status: string;
  receiverRunning: boolean;
  issue: string | null;
  lastReceivedAt: string | null;
  lastValidAt: string | null;
  lastSampleTime: string | null;
}

export interface RealtimeConnectionRow {
  wellId: number;
  wellName: string;
  outletUnit: string;
  configuration: RealtimeConnectionConfig | null;
  state: RealtimeConnectionState;
}

export interface RealtimeConnectionSample {
  sampleTime: string;
  receivedAt: string;
  standpipePressure: number | null;
  inletFlow: number | null;
  outletFlow: number | null;
  pitVolume: number | null;
  wellDepth: number | null;
}

export interface RealtimeConnectionTest {
  wellId: number;
  wellName: string;
  outletUnit: string;
  mode: 'live' | 'probe';
  elapsedMilliseconds: number;
  state: RealtimeConnectionState;
  samples: RealtimeConnectionSample[];
}

const path = '/api/system/realtime-connections';
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(`${path}${url}`, { cache: 'no-store', ...init });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(payload.error || (response.status === 403 ? '当前账号没有配置或测试录井连接的权限' : `请求失败（HTTP ${response.status}）`));
  }
  return response.json() as Promise<T>;
}

export const listRealtimeConnections = (signal?: AbortSignal) =>
  request<{ wells: RealtimeConnectionRow[]; canConfigure: boolean }>('', { signal });
export const saveRealtimeConnection = (wellId: number, configuration: RealtimeConnectionConfig, signal?: AbortSignal) =>
  request<RealtimeConnectionRow>(`/${wellId}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-wcs-csrf': '1' }, body: JSON.stringify(configuration), signal });
export const testRealtimeConnection = (wellId: number, signal?: AbortSignal) =>
  request<RealtimeConnectionTest>(`/${wellId}/test`, { method: 'POST', headers: { 'x-wcs-csrf': '1' }, signal });
