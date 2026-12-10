import { authHeaders, authenticatedFetchWithRefresh } from './authToken.ts';
import type { HydraulicPressureLoss } from '../lib/hydraulicPressureLoss';

export interface WarningEventReviewItem {
  eventId: string;
  /** Canonical backend incident id (WarningEventReviewItemResponse.IncidentId). */
  incidentId?: number | null;
  /** Canonical backend SafetyIncidentState (open/hold/recovery/resolved/closedunresolved...). */
  incidentState?: string;
  /** Legacy alias kept for older payloads; prefer incidentId. */
  candidateId?: number | null;
  /** Legacy alias kept for older payloads; prefer incidentState. */
  candidateState?: string;
  warningId: number;
  warningCode: string;
  sessionId: number;
  wellId: number;
  wellKey: string;
  wellName: string;
  sessionCode: string;
  mode?: 'realtime' | 'history_replay';
  startTime: string;
  endTime: string;
  highestLevel: number;
  currentLevel: number;
  status: string;
  needsManualReview: boolean;
  eventTitle: string;
  physicalDescription: string;
  primaryParameter: string;
  abnormalParameters: string[];
  primarySignal: string;
  activeSignals: string[];
  reason: string;
  sampleCount: number;
  isAcknowledged: boolean;
  acknowledgedBy: string;
  acknowledgedAt: string;
  acknowledgementCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WarningEventLatestFrame {
  kickProbability?: number | null;
  probabilityStatus?: string;
  riskIndex?: number | null;
  peakEventRiskIndex?: number | null;
  hydraulicPressureLoss?: HydraulicPressureLoss | null;
  pressureQuantity?: string;
  comparedPressureMpa?: number | null;
  frameId: number;
  sourceRowNo?: number | null;
  sourceTable?: string;
  sampleTime: string;
  publicLevel: number;
  formalEvalLevel: number;
  eventState: string;
  eventTitle: string;
  physicalDescription: string;
  abnormalParameters: string[];
  activeSignals: string;
  reason: string;
  cycleResolution: string;
  cycleResolutionReason: string;
  precursorLevel: string;
  dominantHypothesis: string;
  inletFlow?: number | null;
  outletFlow?: number | null;
  pitVolume?: number | null;
  standpipePressure?: number | null;
  casingPressure?: number | null;
  bitDepth?: number | null;
  wellDepth?: number | null;
  outletSemantic?: string;
  outletUnit?: string;
  inletUnit?: string;
  absoluteFlowBalanceAllowed?: boolean;
  flowBalance?: { evaluable: boolean; deltaFlowSi?: number | null; unit?: string; reason?: string };
  evidence?: { severity?: string; primaryHypothesis?: string; families?: Array<{ family: string; strength?: number | null; direction?: string; available: boolean; independentObservationCount: number; persistenceSeconds: number; reason: string }>; supportingSignals?: string[]; missingObservations?: string[] };
  hardEvidence?: { level: number; signatures?: string[]; reason?: string };
  qualification?: { outletHealth?: string; continuity?: string; pumpRateRegime?: string; reason?: string };
}

export interface WarningEventLifecycleLog {
  eventName: string;
  publicLevel: number;
  eventState: string;
  revisionSequence: number;
  reason: string;
  sampleTime: string;
  evidenceComparisons?: EvidenceComparison[];
  abnormalParameters?: string[];
  unavailableChannels?: string[];
  holdCause?: 'pump_change' | 'telemetry_gap' | 'surface_activity' | 'waiting' | '';
}

export interface WarningEventAcknowledgement {
  acknowledgementId: number;
  user: string;
  action: string;
  comment: string;
  acknowledgedAt: string;
}

export interface WarningEventReviewDetail {
  trendWindowStart?: string;
  trendIncludesReferenceContext?: boolean;
  evidenceComparisons?: EvidenceComparison[];
  ok: boolean;
  event: WarningEventReviewItem;
  latestFrame?: WarningEventLatestFrame | null;
  descriptionSampleTime?: string;
  trend?: WarningEventTrendPoint[];
  trendNextCursor?: { sampleTime: string; frameId: number } | null;
  trendPointLimit?: number;
  lifecycle: WarningEventLifecycleLog[];
  acknowledgements: WarningEventAcknowledgement[];
}

export interface EvidenceComparison {
  channel: string;
  parameter: string;
  quantity: string;
  basis: string;
  unit: string;
  observationTime: string;
  retained: boolean;
  referenceValue?: number | null;
  observedValue?: number | null;
  change?: number | null;
  referenceStatistic: string;
  observedStatistic: string;
  referenceWindowStart: string;
  referenceWindowEnd: string;
  observedWindowStart: string;
  observedWindowEnd: string;
}

export interface WarningEventReviewSummary {
  ok: boolean;
  total: number;
  active: number;
  ended: number;
  acknowledged: number;
  unacknowledged: number;
  l2: number;
  l3: number;
  l4: number;
}

export interface WarningEventReviewPage {
  ok: boolean;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  events: WarningEventReviewItem[];
  summary: WarningEventReviewSummary;
}

export interface WarningEventQuery {
  wellId?: string;
  sessionCode?: string;
  mode?: 'realtime' | 'history_replay';
  status?: 'active' | 'ended' | 'acknowledged' | 'unacknowledged';
  level?: number;
  includeAcknowledged?: boolean;
  page?: number;
  pageSize?: number;
  maxCount?: number;
}

export class WarningRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'WarningRequestError';
    this.status = status;
  }
}

export function warningRequestMessage(cause: unknown, fallback: string) {
  if (cause instanceof WarningRequestError) {
    if (cause.status === 401) return '登录已失效，请重新登录。';
    if (cause.status === 403) return '当前账号无此操作权限。';
    if (cause.status === 404) return '找不到该事件，或当前账号无法查看。请返回事件列表重新打开。';
  }
  return cause instanceof Error && /[\u4e00-\u9fff]/.test(cause.message) ? cause.message : fallback;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  // Shared auth path: an expired access token is refreshed once and retried,
  // like every other API module, instead of failing the review screen with 401.
  const response = await authenticatedFetchWithRefresh(url, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init?.method && init.method !== 'GET' ? { 'content-type': 'application/json', 'x-wcs-csrf': '1' } : {}),
      ...authHeaders(init?.headers),
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok === false) {
    throw new WarningRequestError(response.status, data?.error || data?.message || `HTTP ${response.status}`);
  }
  if (!data || typeof data !== 'object') throw new Error('服务返回格式异常，请刷新重试。');
  return data as T;
}

export function buildWarningEventsUrl(query: WarningEventQuery = {}) {
  const params = new URLSearchParams();
  if (query.wellId) params.set('wellId', query.wellId);
  if (query.sessionCode) params.set('sessionCode', query.sessionCode);
  if (query.mode) params.set('mode', query.mode);
  if (query.status) params.set('status', query.status);
  if (query.level !== undefined) params.set('level', String(query.level));
  if (query.includeAcknowledged !== undefined) params.set('includeAcknowledged', String(query.includeAcknowledged));
  if (query.page !== undefined) params.set('page', String(query.page));
  if (query.pageSize !== undefined) params.set('pageSize', String(query.pageSize));
  const suffix = params.toString();
  return `/api/warnings/events${suffix ? `?${suffix}` : ''}`;
}

export async function fetchWarningEvents(query: WarningEventQuery = {}, signal?: AbortSignal) {
  const list = await apiJson<WarningEventReviewPage>(buildWarningEventsUrl(query), { cache: 'no-store', signal });
  if (!Array.isArray(list.events) || !list.summary) throw new Error('事件列表返回不完整，请刷新重试。');
  return list;
}

export interface WarningReplayBatch {
  sessionCode: string;
  wellName: string;
  startedBy: string;
  createdAt: string;
  startTime: string;
  status: string;
  lastSampleTime: string;
  eventCount: number;
}

export async function fetchWarningReplayBatches(wellId: string, page: number, pageSize: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (wellId) params.set('wellId', wellId);
  return apiJson<{ batches: WarningReplayBatch[]; total: number; page: number; pageSize: number }>(
    `/api/warnings/replay-batches?${params}`, { cache: 'no-store', signal },
  );
}

export async function fetchWarningEventDetail(eventId: string, signal?: AbortSignal, endpoint?: string, before?: { sampleTime: string; frameId: number }, includeTrend = true) {
  const detail = await fetchEventWindow<WarningEventReviewDetail>(eventId, 'detail', signal, endpoint, before, includeTrend);
  if (!detail.event?.eventId || !Array.isArray(detail.lifecycle) || !Array.isArray(detail.acknowledgements)) {
    throw new Error('事件详情返回不完整，请刷新重试。');
  }
  return detail;
}

export type WarningEventReviewTrend = Pick<WarningEventReviewDetail, 'ok' | 'trend' | 'trendNextCursor' | 'trendWindowStart' | 'trendIncludesReferenceContext' | 'trendPointLimit'> & { eventId: string };

export async function fetchWarningEventTrend(eventId: string, signal?: AbortSignal, endpoint?: string, before?: { sampleTime: string; frameId: number }) {
  return fetchEventWindow<WarningEventReviewTrend>(eventId, 'trend', signal, endpoint, before);
}

export interface WarningEventSourceWindow {
  eventId: string;
  sourceTable: string;
  status: 'ok' | 'empty' | 'outside_event' | 'source_unavailable';
  truncated: boolean;
  points: WarningEventTrendPoint[];
}

export function fetchWarningEventSourceWindow(eventId: string, at: string, radiusMinutes: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ at, radiusMinutes: String(radiusMinutes) });
  return apiJson<WarningEventSourceWindow>(`/api/warnings/events/${encodeURIComponent(eventId)}/source-window?${params}`,
    { cache: 'no-store', signal });
}

function fetchEventWindow<T>(eventId: string, resource: 'detail' | 'trend', signal?: AbortSignal, endpoint?: string, before?: { sampleTime: string; frameId: number }, includeTrend = true) {
  const normalized = endpoint?.trim().replace(/\/+$/, '') || '';
  // realtimeEndpoint points at /api/realtime while warning review lives at
  // the sibling /api/warnings route on the same host.
  const base = normalized.replace(/\/realtime$/i, '') || '/api';
  const params = new URLSearchParams(before ? { beforeSampleTime: before.sampleTime, beforeFrameId: String(before.frameId) } : undefined);
  if (resource === 'detail' && !includeTrend) params.set('includeTrend', 'false');
  const query = params.size ? `?${params}` : '';
  return apiJson<T>(
    `${base}/warnings/events/${encodeURIComponent(eventId)}/${resource}${query}`,
    { cache: 'no-store', signal },
  );
}

export interface WarningEventTrendPoint {
  kickProbability?: number | null;
  probabilityStatus?: string;
  riskIndex?: number | null;
  frameId?: number;
  sourceRowNo?: number | null;
  hydraulicPressureLoss?: HydraulicPressureLoss | null;
  isReferenceContext?: boolean;
  pressureQuantity?: string;
  comparedPressureMpa?: number | null;
  sampleTime: string;
  inletFlow?: number | null;
  outletFlow?: number | null;
  pitVolume?: number | null;
  standpipePressure?: number | null;
  casingPressure?: number | null;
  /** 出口钻井液密度 (g/cm³)；密度类事件的主要证据通道。 */
  outletDensity?: number | null;
  inletDensity?: number | null;
  wob?: number | null;
  hookLoad?: number | null;
  rotaryRpm?: number | null;
  torque?: number | null;
  totalGas?: number | null;
  pumpStroke1?: number | null;
  pumpStroke2?: number | null;
  pumpStroke3?: number | null;
}

export async function acknowledgeWarningEvent(warningId: number, comment?: string, action: 'acknowledge' | 'false-positive' = 'acknowledge') {
  return apiJson<{ ok: boolean; warningId: number; acknowledged: boolean; message: string }>(
    `/api/warnings/events/${encodeURIComponent(String(warningId))}/acknowledge`,
    {
      method: 'POST',
      body: JSON.stringify({ action, comment: comment || '' }),
    },
  );
}

export async function previewWarningAcknowledgements(query: WarningEventQuery) {
  const url = buildWarningEventsUrl(query).replace('/events', '/events/acknowledge-preview');
  return apiJson<{ targets: { warningId: number; wellName: string }[] }>(url, { cache: 'no-store' });
}

export async function acknowledgeWarningEvents(query: WarningEventQuery = {}, comment?: string, warningIds?: number[]) {
  return apiJson<{ ok: boolean; requested: number; acknowledged: number; message: string }>(
    '/api/warnings/events/acknowledge-all',
    {
      method: 'POST',
      body: JSON.stringify({
        wellId: query.wellId,
        sessionCode: query.sessionCode,
        mode: query.mode,
        level: query.level,
        status: query.status,
        comment: comment || '',
        maxCount: query.maxCount,
        warningIds,
      }),
    },
  );
}
