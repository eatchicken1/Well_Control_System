import assert from 'node:assert/strict';
import test from 'node:test';

const storage = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
};
const { requestMonitoringStop } = await import('./monitoringSessionApi.ts');

for (const status of [401, 403, 409, 503]) {
  test(`stop must reject HTTP ${status}`, async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'rejected' }), { status })) as typeof fetch;
    await assert.rejects(requestMonitoringStop('/stop'));
  });
}
test('stop rejects an unconfirmed success response and a network failure', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, status: 'running' }))) as typeof fetch;
  await assert.rejects(requestMonitoringStop('/stop'), /后端尚未确认/);
  globalThis.fetch = (async () => { throw new TypeError('network'); }) as typeof fetch;
  await assert.rejects(requestMonitoringStop('/stop'), /network/);
});
test('stop accepts confirmed stop and an already stopped session', async () => {
  for (const body of [{ ok: true, sessionStopped: true }, { ok: true, status: 'not_running' }]) {
    globalThis.fetch = (async () => new Response(JSON.stringify(body))) as typeof fetch;
    await requestMonitoringStop('/stop');
  }
});
