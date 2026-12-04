import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchWarningEventDetail, fetchWarningEventTrend, warningRequestMessage, WarningRequestError } from './warningsApi.ts';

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

test('missing detail retains HTTP 404 for legacy link recovery and renders localized copy', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ ok:false,error:'warning event not found' }),{status:404})) as typeof fetch;
  await assert.rejects(fetchWarningEventDetail('33824'),cause=>{
    assert(cause instanceof WarningRequestError);
    assert.equal(cause.status,404);
    assert.match(warningRequestMessage(cause,'事件读取失败'),/^找不到该事件/);
    return true;
  });
});

test('metadata uses an explicit trend opt-out while existing review callers get full detail', async () => {
  const urls: string[] = [];
  globalThis.fetch = (async input => {
    urls.push(String(input));
    return new Response(JSON.stringify({ ok:true,event:{eventId:'s:candidate-1'},lifecycle:[],acknowledgements:[] }));
  }) as typeof fetch;
  await fetchWarningEventDetail('s:candidate-1',undefined,undefined,undefined,false);
  await fetchWarningEventDetail('s:candidate-1');
  assert.deepEqual(urls,['/api/warnings/events/s%3Acandidate-1/detail?includeTrend=false','/api/warnings/events/s%3Acandidate-1/detail']);
});
