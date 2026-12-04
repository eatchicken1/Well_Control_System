import { createRoot } from 'react-dom/client';
import { useLayoutEffect } from 'react';
import { shallowRef } from 'vue';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { WellControlProvider, useWellControl } from '../context/WellControlContext';

// Reuse the original session engine without rendering any React pages.
// Consumers receive complete snapshots after each engine commit.
export const auth = shallowRef<ReturnType<typeof useAuth>>();
export const engine = shallowRef<ReturnType<typeof useWellControl>>();

function PublishMonitoring() {
  const state = useWellControl();
  useLayoutEffect(() => { engine.value = state; }, [state]);
  useLayoutEffect(() => () => { engine.value = undefined; }, []);
  return null;
}

function PublishSession() {
  const state = useAuth();
  useLayoutEffect(() => { auth.value = state; }, [state]);
  return state.user ? <WellControlProvider><PublishMonitoring /></WellControlProvider> : null;
}

export function startRuntimeBridge() {
  const root = createRoot(document.createElement('div'));
  root.render(<AuthProvider><PublishSession /></AuthProvider>);
  return () => root.unmount();
}
