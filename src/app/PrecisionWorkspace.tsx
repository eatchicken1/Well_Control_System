import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-expect-error The accepted design source is JSX and is migrated in place.
import { App as PrecisionPrototype } from '../../precision-white/prototype/src/App.jsx';
import '../../precision-white/prototype/src/styles.css';
import { useWellControl, type Alert } from './context/WellControlContext';
import { useAuth } from './context/AuthContext';
import { authenticatedFetch } from './api/authToken';
import { acknowledgeWarningEvent, fetchWarningEventDetail, fetchWarningEventTrend, fetchWarningEvents } from './api/warningsApi';
import { fetchWellboreProfile, invalidateWellboreProfile, type WellboreProfile } from './api/wellboreProfileApi';
import { saveOutletSignalSemantic, fetchSystemSettings, outletSignalSemanticFromSettings } from './api/systemSettingsApi';
import { resetRealtimeBaseline } from './api/realtimeBaselineApi';
import { listWellProfiles, createWellProfile, updateWellProfile, type WellProfile, type WellProfileMutationRequest } from './api/wellManagementApi';
import { WellProfileFormDialog } from './components/WellProfileFormDialog';
import OperationAnnotation from './pages/OperationAnnotation';
import { persistedEventAlerts } from './lib/persistedEventAlerts';
import { loadEventReviewPages } from './lib/eventReviewPaging';

const pageByPath: Record<string, string> = {
  '/': 'overview',
  '/monitoring': 'monitoring',
  '/alerts': 'alarms',
  '/history': 'history',
  '/baseline': 'baseline',
  '/well-management': 'wells',
  '/monitoring/wellbore-status': 'wellbore',
  '/settings': 'settings',
  '/research/operation-annotation': 'research',
};

function initialPage() {
  if (window.location.hash.slice(1)) return window.location.hash.slice(1);
  if (/^\/alerts\//.test(window.location.pathname)) return 'event';
  if (/^\/well-management\//.test(window.location.pathname)) return 'engineering';
  return pageByPath[window.location.pathname] || 'overview';
}

function initialEventId() {
  const match = window.location.pathname.match(/^\/alerts\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Reference-window source for the baseline page: pulls a real history slice
 * (raw frames already in display units) so the chart shows the measured
 * fluctuation over time instead of the flat tail of a just-started replay.
 */
function makeReferenceWindowLoader(buildRealtimeApiUrl: (path: string) => string) {
  return async (wellId: string, frames = 240): Promise<unknown[]> => {
    const base = buildRealtimeApiUrl(`/wells/${encodeURIComponent(wellId)}/history`);
    // The history endpoint re-runs engine warm-up per request and can be slow
    // on this deployment; cap it so the chart falls back instead of hanging.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 75_000);
    try {
      // authenticatedFetch refreshes and retries once on 401 instead of
      // silently falling back to an empty reference window.
      const response = await authenticatedFetch(`${base}?pageSize=${frames}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { records?: unknown[] };
      return Array.isArray(data?.records) ? data.records : [];
    } finally {
      clearTimeout(timer);
    }
  };
}

const PERSISTED_EVENT_POLL_MS = 15_000;
const PERSISTED_EVENT_PAGE_SIZE = 200;

export interface PersistedEventLoadState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  message: string;
  updatedAt: string | null;
  total?: number;
  hasMore?: boolean;
  wellId?: string;
}

const INITIAL_PERSISTED_EVENT_STATE: PersistedEventLoadState = {
  status: 'idle',
  message: '尚未读取服务端事件记录',
  updatedAt: null,
};

/**
 * The durable warning-review table is the only event source that exists without
 * a live realtime session. The event workspace needs it so 报警与事件 and the
 * `#event` detail page keep showing real backend events after telemetry stops,
 * after a well is stopped, or for a well that never streamed in this browser.
 */
function usePersistedEventAlerts(wellId: string, wellName: string) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [state, setState] = useState<PersistedEventLoadState>(INITIAL_PERSISTED_EVENT_STATE);
  const requestSeqRef = useRef(0);
  const [pageRequest, setPageRequest] = useState({ wellId, pages: 1 });
  const requestedPages = pageRequest.wellId === wellId ? pageRequest.pages : 1;
  const [refreshSequence, setRefreshSequence] = useState(0);

  useEffect(() => {
    if (!wellId) {
      setAlerts([]);
      setState({ status: 'idle', message: '尚未选择井，事件记录暂不可用', updatedAt: null });
      return undefined;
    }
    const controller = new AbortController();
    let inFlight = false;
    setAlerts(previous => previous.filter(alert => alert.wellId === wellId));
    setState(previous => ({ ...(previous.wellId === wellId ? previous : INITIAL_PERSISTED_EVENT_STATE), wellId, status: 'loading', message: '正在读取事件记录' }));

    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      const seq = ++requestSeqRef.current;
      try {
        const { events, total, hasMore } = await loadEventReviewPages(pageNumber => fetchWarningEvents(
          { wellId, pageSize: PERSISTED_EVENT_PAGE_SIZE, page: pageNumber }, controller.signal,
        ), requestedPages, controller.signal);
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        const rows = persistedEventAlerts(events, { wellId, wellName });
        setAlerts(rows);
        setState({
          wellId,
          status: 'ready',
          message: rows.length
            ? `服务端事件记录 · ${rows.length} 条`
            : '服务端事件记录中暂无该井的正式事件',
          updatedAt: new Date().toISOString(),
          total,
          hasMore,
        });
      } catch (error) {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        setState(previous => ({ ...previous,
          status: 'error',
          message: `事件记录读取失败：${error instanceof Error ? error.message : '未知错误'}`,
          updatedAt: new Date().toISOString(),
        }));
      } finally {
        inFlight = false;
      }
    };

    void load();
    // A polling refresh must not clear already-rendered events, so the interval
    // only replaces the list on success.
    const timer = window.setInterval(() => void load(), PERSISTED_EVENT_POLL_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [wellId, wellName, requestedPages, refreshSequence]);

  return { alerts: alerts.filter(alert => alert.wellId === wellId),
    state: state.wellId === wellId ? state : { ...INITIAL_PERSISTED_EVENT_STATE, status: 'loading' as const },
    loadMore: () => setPageRequest({ wellId, pages: requestedPages + 1 }),
    retry: () => setRefreshSequence(value => value + 1) };
}

export default function PrecisionWorkspace() {
  const wellControl = useWellControl();
  const auth = useAuth();
  const [wellboreProfile, setWellboreProfile] = useState<WellboreProfile | null>(null);
  const [wellboreProfileStatus, setWellboreProfileStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [wellboreProfileRetry, setWellboreProfileRetry] = useState(0);
  const [managedProfiles, setManagedProfiles] = useState<WellProfile[]>([]);
  const [managedState, setManagedState] = useState({ status: 'loading', message: '' });
  const [formOpen, setFormOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<WellProfile | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [readiness, setReadiness] = useState<{wellKey: string; status: string; reason: string} | null>(null);
  const requestedWellId = useMemo(() => {
    const match = window.location.pathname.match(/^\/well-management\/(\d+)\/?$/);
    return match ? Number(match[1]) : null;
  }, []);
  const requestedWell = requestedWellId == null ? null : wellControl.wells.find(well => well.databaseId === requestedWellId);
  const [deepLinkResolved, setDeepLinkResolved] = useState(requestedWellId == null);
  const loadProfiles = useCallback(async (signal?: AbortSignal) => {
    setManagedState({ status: 'loading', message: '' });
    try { const rows = await listWellProfiles(signal); if (!signal?.aborted) { setManagedProfiles(rows); setManagedState({ status: 'ready', message: '' }); } return true; }
    catch (error) { if (!signal?.aborted) setManagedState({ status: 'error', message: error instanceof Error ? error.message : '井档案读取失败' }); return false; }
  }, []);
  useEffect(() => { const controller = new AbortController(); void loadProfiles(controller.signal); return () => controller.abort(); }, [loadProfiles]);
  useEffect(() => {
    if (deepLinkResolved || !requestedWell) return;
    if (wellControl.selectedWellId !== requestedWell.wellId) wellControl.selectWell(requestedWell.wellId);
    else setDeepLinkResolved(true);
  }, [deepLinkResolved, requestedWell?.wellId, wellControl.selectedWellId]);
  useEffect(() => {
    const wellKey = wellControl.selectedWellId;
    if (!wellKey) { setReadiness(null); return; }
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await authenticatedFetch(wellControl.buildRealtimeApiUrl(`/wells/${encodeURIComponent(wellKey)}/field-shadow-readiness`), { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.json() as { gates?: Array<{name?: string; status?: string; reason?: string}> };
        const gate = body.gates?.find(item => item.name === 'durable_engine_checkpoint');
        if (!controller.signal.aborted) setReadiness({wellKey, status: gate?.status || 'NOT_EVALUABLE', reason: gate?.reason || '未取得检查点状态'});
      } catch { if (!controller.signal.aborted) setReadiness({wellKey, status: 'UNAVAILABLE', reason: '检查点状态读取失败'}); }
    };
    void load(); const timer = window.setInterval(() => void load(), 30000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [wellControl.selectedWellId, wellControl.buildRealtimeApiUrl]);
  const workspaceInitialPage = useMemo(() => initialPage(), []);
  const workspaceInitialEventId = useMemo(() => initialEventId(), []);
  const loadReferenceWindow = useMemo(
    () => makeReferenceWindowLoader(wellControl.buildRealtimeApiUrl),
    [wellControl.buildRealtimeApiUrl],
  );

  const selectedWellKey = wellControl.wellInfo?.wellId || wellControl.selectedWellId || '';
  const selectedWellName = wellControl.wellInfo?.wellName || selectedWellKey;
  const persistedEvents = usePersistedEventAlerts(selectedWellKey, selectedWellName);

  // The detail endpoint is the only provider of the event-window curves
  // (`trend`). Without it the workspace can only show the live measurement
  // window, which is empty for a persisted or already-closed event.
  const loadWarningEventDetail = useCallback(
    (eventId: string, before?: { sampleTime: string; frameId: number }, signal?: AbortSignal) => (eventId ? fetchWarningEventDetail(String(eventId), signal, undefined, before) : Promise.resolve(null)),
    [],
  );
  const loadWarningEventTrend = useCallback(
    (eventId: string, before?: { sampleTime: string; frameId: number }, signal?: AbortSignal) => (eventId ? fetchWarningEventTrend(String(eventId), signal, undefined, before) : Promise.resolve(null)),
    [],
  );

  useEffect(() => {
    const page = workspaceInitialPage;
    if (window.location.hash !== `#${page}`) window.history.replaceState(null, '', (page === 'event' && workspaceInitialEventId || requestedWellId != null) ? `${window.location.pathname}#${page}` : `/#${page}`);
  }, [workspaceInitialPage, workspaceInitialEventId]);
  useEffect(() => {
    if (!wellControl.selectedWellId) {
      setWellboreProfile(null);
      setWellboreProfileStatus('idle');
      return undefined;
    }
    const controller = new AbortController();
    setWellboreProfile(null);
    setWellboreProfileStatus('loading');
    fetchWellboreProfile(
      wellControl.buildRealtimeApiUrl(
        `/wells/${encodeURIComponent(wellControl.selectedWellId)}/wellbore`,
      ),
      controller.signal,
    )
      .then((profile) => {
        if (!controller.signal.aborted) { setWellboreProfile(profile); setWellboreProfileStatus('ready'); }
      })
      .catch(() => {
        if (!controller.signal.aborted) { setWellboreProfile(null); setWellboreProfileStatus('error'); }
      });
    return () => controller.abort();
  }, [wellControl.buildRealtimeApiUrl, wellControl.selectedWellId, wellboreProfileRetry]);

  const saveProfile = async (request: WellProfileMutationRequest) => {
    setFormBusy(true); setFormError('');
    try {
      if (editingProfile) await updateWellProfile(editingProfile.wellId, {...request, wellCode: request.wellCode || editingProfile.wellCode});
      else await createWellProfile(request);
      setFormOpen(false); setEditingProfile(null);
      const reloaded = await loadProfiles();
      if (reloaded) setManagedState({ status: 'ready', message: `井档案已保存并重新读取：${request.wellName}` });
      else setManagedState({ status: 'error', message: '井档案已保存，但刷新读取失败；请重试读取。' });
      invalidateWellboreProfile(wellControl.buildRealtimeApiUrl(`/wells/${encodeURIComponent(wellControl.selectedWellId)}/wellbore`));
      window.dispatchEvent(new Event('wcs:refresh-wells'));
      setWellboreProfileRetry(value => value + 1);
    } catch (error) { setFormError(error instanceof Error ? error.message : '保存井档案失败'); }
    finally { setFormBusy(false); }
  };
  const deepLinkPending = !deepLinkResolved && (!wellControl.realtimeWellsLoaded || Boolean(requestedWell));
  const deepLinkMissing = !deepLinkResolved && wellControl.realtimeWellsLoaded && !requestedWell;
  return (
    <>
    {deepLinkPending ? <div role="status">正在定位井档案…</div> : deepLinkMissing ? <div role="alert">该井未关联可监测数据，无法打开工程资料。<a href="/#wells">返回井档案</a></div> : <PrecisionPrototype
      runtime={{
        ...wellControl,
        user: auth.user,
        wellboreProfile,
        wellboreProfileStatus,
        managedProfiles,
        managedState,
        reloadManagedProfiles: () => void loadProfiles(),
        openCreateWell: ['admin', 'administrator', 'engineer'].includes(auth.user?.role || '') ? () => { setEditingProfile(null); setFormError(''); setFormOpen(true); } : undefined,
        openEditWell: ['admin', 'administrator', 'engineer'].includes(auth.user?.role || '') ? (id: number) => { const row = managedProfiles.find(item => item.wellId === id); if (row) { setEditingProfile(row); setFormError(''); setFormOpen(true); } } : undefined,
        checkpointReadiness: readiness?.wellKey === wellControl.selectedWellId ? readiness : null,
        researchWorkspace: <OperationAnnotation />,
        retryWellboreProfile: () => setWellboreProfileRetry(value => value + 1),
        resetReferenceBaseline: ['admin', 'administrator', 'engineer'].includes(auth.user?.role || '') ? () => resetRealtimeBaseline(wellControl.realtimeEndpoint, wellControl.selectedWellId) : undefined,
        logout: auth.logout,
        changePassword: auth.changePassword,
        acknowledgeWarningEvent,
        loadWarningEventDetail,
        loadWarningEventTrend,
        persistedEventAlerts: persistedEvents.alerts,
        persistedEventState: persistedEvents.state,
        loadMorePersistedEvents: persistedEvents.loadMore,
        refreshPersistedEvents: persistedEvents.retry,
      }}
      initialPage={workspaceInitialPage}
      initialEventId={workspaceInitialEventId}
    />}
    <WellProfileFormDialog open={formOpen} profile={editingProfile} busy={formBusy} error={formError} onOpenChange={setFormOpen} onSubmit={saveProfile} />
    </>
  );
}
