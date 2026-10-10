import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-expect-error The accepted design source is JSX and is migrated in place.
import { App as PrecisionPrototype } from '../../precision-white/prototype/src/App.jsx';
import '../../precision-white/prototype/src/styles.css';
import { useWellControl, type Alert } from './context/WellControlContext';
import { useAuth } from './context/AuthContext';
import { acknowledgeWarningEvent, fetchWarningEventDetail, fetchWarningEvents } from './api/warningsApi';
import { fetchWellboreProfile, type WellboreProfile } from './api/wellboreProfileApi';
import { saveOutletSignalSemantic } from './api/systemSettingsApi';
import { persistedEventAlerts } from './lib/persistedEventAlerts';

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
    const token = localStorage.getItem('wcs-access-token') || '';
    // The history endpoint re-runs engine warm-up per request and can be slow
    // on this deployment; cap it so the chart falls back instead of hanging.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 75_000);
    try {
      const response = await fetch(`${base}?pageSize=${frames}`, {
        cache: 'no-store',
        signal: controller.signal,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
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

  useEffect(() => {
    if (!wellId) {
      setAlerts([]);
      setState({ status: 'idle', message: '尚未选择井，事件记录暂不可用', updatedAt: null });
      return undefined;
    }
    const controller = new AbortController();
    let inFlight = false;
    setState({ status: 'loading', message: '正在读取服务端事件记录', updatedAt: null });

    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      const seq = ++requestSeqRef.current;
      try {
        const page = await fetchWarningEvents(
          { wellId, pageSize: PERSISTED_EVENT_PAGE_SIZE, page: 1 },
          controller.signal,
        );
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        const rows = persistedEventAlerts(page?.events, { wellId, wellName });
        setAlerts(rows);
        setState({
          status: 'ready',
          message: rows.length
            ? `服务端事件记录 · ${rows.length} 条`
            : '服务端事件记录中暂无该井的正式事件',
          updatedAt: new Date().toISOString(),
        });
      } catch (error) {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        setAlerts([]);
        setState({
          status: 'error',
          message: `事件记录读取失败：${error instanceof Error ? error.message : '未知错误'}`,
          updatedAt: new Date().toISOString(),
        });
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
  }, [wellId, wellName]);

  return { alerts, state };
}

export default function PrecisionWorkspace() {
  const wellControl = useWellControl();
  const auth = useAuth();
  const [wellboreProfile, setWellboreProfile] = useState<WellboreProfile | null>(null);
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
    (eventId: string) => (eventId ? fetchWarningEventDetail(String(eventId)) : Promise.resolve(null)),
    [],
  );

  useEffect(() => {
    const page = workspaceInitialPage;
    if (window.location.hash !== `#${page}`) window.history.replaceState(null, '', `/#${page}`);
  }, [workspaceInitialPage]);
  useEffect(() => {
    if (!wellControl.selectedWellId) {
      setWellboreProfile(null);
      return undefined;
    }
    const controller = new AbortController();
    setWellboreProfile(null);
    fetchWellboreProfile(
      wellControl.buildRealtimeApiUrl(
        `/wells/${encodeURIComponent(wellControl.selectedWellId)}/wellbore`,
      ),
      controller.signal,
    )
      .then((profile) => {
        if (!controller.signal.aborted) setWellboreProfile(profile);
      })
      .catch(() => {
        if (!controller.signal.aborted) setWellboreProfile(null);
      });
    return () => controller.abort();
  }, [wellControl.buildRealtimeApiUrl, wellControl.selectedWellId]);

  return (
    <PrecisionPrototype
      runtime={{
        ...wellControl,
        user: auth.user,
        wellboreProfile,
        logout: auth.logout,
        changePassword: auth.changePassword,
        acknowledgeWarningEvent,
        saveOutletSignalSemantic,
        loadReferenceWindow,
        loadWarningEventDetail,
        persistedEventAlerts: persistedEvents.alerts,
        persistedEventState: persistedEvents.state,
      }}
      initialPage={workspaceInitialPage}
      initialEventId={workspaceInitialEventId}
    />
  );
}
