import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackendRuntime } from '../src/backendRuntime.js';

globalThis.document = { addEventListener() {} };

test('preview password update clears the revoked login and returns the server result', async () => {
  let reloaded = false;
  globalThis.window = { location: { reload() { reloaded = true; } } };
  const runtime = createBackendRuntime().runtime;
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true }));
  assert.equal((await runtime.changePassword('old-fixture', 'new-fixture-123', 'new-fixture-123')).ok, true);
  assert.equal(reloaded, true);
});

test('preview keeps running state on stop failure and waits for server confirmation', async () => {
  const backend = createBackendRuntime();
  const runtime = backend.runtime;
  runtime.wellRuntimeStates.W1 = { isRunning: true, isBackendRunning: true, sessionCode: 'S1' };
  globalThis.fetch = async () => new Response('{}', { status: 503 });
  assert.equal((await runtime.stopWellMonitoring('W1')).ok, false);
  assert.equal(runtime.wellRuntimeStates.W1.isRunning, true);
  assert.notEqual(runtime.wellRuntimeStates.W1.backendRuntimeStatus, 'Stopped');
  let reply;
  globalThis.fetch = () => new Promise(resolve => { reply = resolve; });
  const pending = runtime.pauseWellMonitoring('W1');
  assert.equal(runtime.wellRuntimeStates.W1.backendRuntimeStatus, 'Stopping');
  assert.equal(runtime.wellRuntimeStates.W1.isRunning, true);
  reply(new Response(JSON.stringify({ ok: true, stopped: true })));
  assert.equal((await pending).ok, true);
  assert.equal(runtime.wellRuntimeStates.W1.isRunning, false);
  runtime.destroy();
});

test('preview does not stop a replacement session when an old stop responds late', async () => {
  const backend = createBackendRuntime();
  const runtime = backend.runtime;
  runtime.wellRuntimeStates.W1 = { isRunning: true, sessionCode: 'S1' };
  let reply;
  globalThis.fetch = () => new Promise(resolve => { reply = resolve; });
  const pending = runtime.stopWellMonitoring('W1');
  runtime.wellRuntimeStates.W1 = { isRunning: true, sessionCode: 'S2' };
  reply(new Response(JSON.stringify({ ok: true, stopped: true })));
  assert.equal((await pending).ok, false);
  assert.equal(runtime.wellRuntimeStates.W1.sessionCode, 'S2');
  assert.equal(runtime.wellRuntimeStates.W1.isRunning, true);
  runtime.destroy();
});
