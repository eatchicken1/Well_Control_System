// Offline evidence harness: execute current source with isolated I/O stubs.
// Does not contact the API, database, or any monitoring session.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const results = [];
const contextSource = await readFile(new URL('src/app/context/WellControlContext.tsx', root), 'utf8');
const start = contextSource.indexOf('  const stopWellMonitoring = (');
const end = contextSource.indexOf('  const resumeWellMonitoring = (', start);
assert.ok(start >= 0 && end > start, 'Locate the actual stop implementation');
const stopSource = stripTypeScriptTypes(contextSource.slice(start, end));
let stoppedState;
let readHttpOk = false;
let disconnected = false;
const stopScope = {
  activeViewModeRef: { current: 'historyReplay' },
  flushAllPersistence() {},
  startRequestControllersRef: { current: {} },
  startRequestTokensRef: { current: {} },
  autoRestoringWellIdsRef: { current: new Set() },
  stopBackgroundMonitoring() {},
  selectedWellIdRef: { current: 'W1' },
  adapterRef: { current: { disconnect() { disconnected = true; } } },
  runtimeForMode: () => ({ sessionCode: 'audit-local-session', lastRecordAt: '2026-10-29 10:00:00' }),
  snapshotsForMode: () => ({}),
  updateWellRuntime: (_, state) => { stoppedState = state; },
  user: null,
  setIsRunning() {},
  buildRealtimeApiUrl: (_, path) => path,
  authenticatedFetch: async () => ({ status: 503, get ok() { readHttpOk = true; return false; } }),
};
vm.runInNewContext(`${stopSource}\nstopWellMonitoring('W1');`, stopScope);
await new Promise(resolve => setImmediate(resolve));
assert.equal(disconnected, true);
assert.equal(stoppedState.isBackendRunning, false);
assert.equal(stoppedState.backendRuntimeStatus, 'Stopped');
assert.equal(readHttpOk, false);
results.push({ id: 'stop-http-failure', reproduced: true, httpStatus: 503, displayedMessage: stoppedState.message, backendStatusInUi: stoppedState.backendRuntimeStatus, httpOkWasChecked: readHttpOk });

const appSource = await readFile(new URL('precision-white/prototype/src/App.jsx', root), 'utf8');
const refStart = appSource.indexOf('  useEffect(() => {', appSource.indexOf('  const refLiveRef = useRef('));
const refEnd = appSource.indexOf('  useEffect(() => {', refStart + 1);
assert.ok(refStart > 0 && refEnd > refStart, 'Locate the actual reference-cache effect');
const liveRef = { current: { wellId: '', lastTime: '', rows: [] } };
let refView;
const refScope = {
  refLiveRef: liveRef,
  useEffect: callback => callback(),
  setRefLive: value => { refView = value; },
};
const setFrame = (sessionCode, time, expected) => {
  refScope.runtime = {
    selectedWellId: 'W1', sessionCode, currentSampleTime: time,
    selectedWellView: { currentData: {}, backendDetection: { baselineSnapshot: { channels: [{ channel: 'standpipe_pressure', expectedSiValue: expected }] } } },
  };
  vm.runInNewContext(appSource.slice(refStart, refEnd), refScope);
};
setFrame('session-A', '2026-10-29 10:00:01', 10);
setFrame('session-B', '2026-10-29 10:00:01', 99);
assert.equal(refView.rows.length, 1);
assert.equal(refView.rows[0].expected.standpipe_pressure, 10);
setFrame('session-B', '2026-10-29 09:00:01', 20);
assert.equal(refView.rows.length, 2);
assert.equal(refView.rows[0].expected.standpipe_pressure, 10);
results.push({ id: 'baseline-session-cache', reproduced: true, sameTimestampKeptOldExpected: 10, newSessionExpectedWas: 99, retainedRowsAfterEarlierRestart: refView.rows.length });

const tokenSource = await readFile(new URL('src/app/api/authToken.ts', root), 'utf8');
const previousFetch = globalThis.fetch;
const previousStorage = globalThis.localStorage;
const store = new Map();
globalThis.localStorage = {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
try {
  const tokenModule = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(tokenSource)).toString('base64')}`);
  for (const scenario of ['logout', 'new-login']) {
    let reply;
    globalThis.fetch = () => new Promise(resolve => { reply = resolve; });
    tokenModule.setAuthTokens('account-A-old-access', 'account-A-old-refresh');
    const pending = tokenModule.refreshAccessTokenOutcome();
    tokenModule.clearAuthTokens();
    if (scenario === 'new-login') tokenModule.setAuthTokens('account-B-access', 'account-B-refresh');
    reply(new Response(JSON.stringify({ accessToken: 'account-A-rotated-access', refreshToken: 'account-A-rotated-refresh' }), { status: 200, headers: { 'content-type': 'application/json' } }));
    assert.equal(await pending, 'refreshed');
    assert.equal(tokenModule.getAccessToken(), 'account-A-rotated-access');
    results.push({ id: `pending-refresh-after-${scenario}`, reproduced: true, storedAccessToken: tokenModule.getAccessToken() });
  }
} finally {
  globalThis.fetch = previousFetch;
  if (previousStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousStorage;
}

const evidence = { generatedAt: new Date().toISOString(), mode: 'offline-source-with-stubbed-io', results };
await writeFile(new URL('tmp/audit-repro-2026-10-29.json', root), `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');
console.log(JSON.stringify(evidence, null, 2));
