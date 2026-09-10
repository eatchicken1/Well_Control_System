import { useEffect, useMemo, useState } from 'react';
// @ts-expect-error The accepted design source is JSX and is migrated in place.
import { App as PrecisionPrototype } from '../../precision-white/prototype/src/App.jsx';
import '../../precision-white/prototype/src/styles.css';
import { useWellControl } from './context/WellControlContext';
import { useAuth } from './context/AuthContext';
import { acknowledgeWarningEvent } from './api/warningsApi';
import { fetchWellboreProfile, type WellboreProfile } from './api/wellboreProfileApi';
import { saveOutletSignalSemantic } from './api/systemSettingsApi';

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

export default function PrecisionWorkspace() {
  const wellControl = useWellControl();
  const auth = useAuth();
  const [wellboreProfile, setWellboreProfile] = useState<WellboreProfile | null>(null);
  const workspaceInitialPage = useMemo(() => initialPage(), []);
  const workspaceInitialEventId = useMemo(() => initialEventId(), []);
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
      }}
      initialPage={workspaceInitialPage}
      initialEventId={workspaceInitialEventId}
    />
  );
}
