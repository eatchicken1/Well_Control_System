import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchWarningEventTrend } from './warningsApi.ts';

(globalThis as Record<string, unknown>).localStorage = { getItem: () => null };

test('event trend uses its lightweight endpoint and preserves the exact source cursor and cancellation signal', async () => {
  const cancel = new AbortController();
  let url = '';
  let signal: AbortSignal | null | undefined;
  globalThis.fetch = (async (input, options) => {
    url = String(input); signal = options?.signal;
    return new Response(JSON.stringify({ ok: true, eventId: 's:candidate-1', trend: [] }));
  }) as typeof fetch;
  await fetchWarningEventTrend('s:candidate-1', cancel.signal, 'https://fixture.invalid/api/realtime', { sampleTime: '2025-08-24T00:32:45.123456+08:00', frameId: 42 });
  const parsed = new URL(url);
  assert.equal(parsed.pathname, '/api/warnings/events/s%3Acandidate-1/trend');
  assert.equal(parsed.searchParams.get('beforeSampleTime'), '2025-08-24T00:32:45.123456+08:00');
  assert.equal(parsed.searchParams.get('beforeFrameId'), '42');
  assert.equal(signal, cancel.signal);
});
