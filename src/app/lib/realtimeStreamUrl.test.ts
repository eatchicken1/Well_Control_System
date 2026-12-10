import assert from 'node:assert/strict';
import test from 'node:test';
import { withMonitoringModeQuery, withMonitoringStreamContract } from './realtimeStreamUrl.ts';

test('realtime stream URL declares the realtime wire mode', () => {
  const url = withMonitoringModeQuery(new URL('http://localhost/api/realtime/wells/J001/stream'), 'realtime');
  assert.equal(url.searchParams.get('monitoringMode'), 'realtime');
});

test('history replay keeps its explicit backend wire mode', () => {
  const url = withMonitoringModeQuery(new URL('http://localhost/api/realtime/wells/J001/stream'), 'historyReplay');
  assert.equal(url.searchParams.get('monitoringMode'), 'history_replay');
});

test('history replay stream persists events used by warning detail routes', () => {
  const url = withMonitoringStreamContract(new URL('http://localhost/api/realtime/wells/J001/stream'), 'historyReplay');
  assert.equal(url.searchParams.get('monitoringMode'), 'history_replay');
  assert.equal(url.searchParams.get('persistEvents'), 'true');
});

test('realtime stream does not enable projection persistence through the replay flag', () => {
  const url = withMonitoringStreamContract(new URL('http://localhost/api/realtime/wells/J001/stream?persistEvents=true'), 'realtime');
  assert.equal(url.searchParams.get('monitoringMode'), 'realtime');
  assert.equal(url.searchParams.has('persistEvents'), false);
});

test('initial realtime attachment requests the latest point without an incomplete cursor', () => {
  const base = new URL('http://localhost/stream?sessionCode=live-1&afterSourceRowNo=11&lastEventId=seen');
  const url = withMonitoringStreamContract(base, 'realtime');
  assert.equal(url.searchParams.get('sessionCode'), 'live-1');
  assert.equal(url.searchParams.get('latestOnly'), 'true');
  for (const cursor of ['afterSampleTime', 'afterSourceRowNo', 'lastEventId']) assert.equal(url.searchParams.has(cursor), false);
});

test('realtime reattachment and replay keep their session and exact continuation cursor', () => {
  const base = new URL('http://localhost/well?sessionCode=live-1&afterSampleTime=2026-12-07T10%3A00%3A00.125678&afterSourceRowNo=11');
  for (const url of [withMonitoringStreamContract(base, 'historyReplay'), withMonitoringStreamContract(base, 'realtime')]) {
    assert.equal(url.searchParams.has('latestOnly'), false);
    assert.equal(url.searchParams.get('sessionCode'), 'live-1');
    assert.equal(url.searchParams.get('afterSampleTime'), '2026-12-07T10:00:00.125678');
    assert.equal(url.searchParams.get('afterSourceRowNo'), '11');
  }
});
