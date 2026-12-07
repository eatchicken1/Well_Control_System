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

test('realtime reattachment follows the latest point on the same session', () => {
  const base = new URL('http://localhost/stream?sessionCode=live-1&afterSampleTime=old&afterSourceRowNo=11&lastEventId=seen');
  const url = withMonitoringStreamContract(base, 'realtime', true);
  assert.equal(url.searchParams.get('sessionCode'), 'live-1');
  assert.equal(url.searchParams.get('latestOnly'), 'true');
  for (const cursor of ['afterSampleTime', 'afterSourceRowNo', 'lastEventId']) assert.equal(url.searchParams.has(cursor), false);
});

test('history replay and continuous live polling retain their sample and row cursor', () => {
  const base = new URL('http://localhost/well?afterSampleTime=2026-12-07T10%3A00%3A00.125&afterSourceRowNo=11');
  for (const url of [withMonitoringStreamContract(base, 'historyReplay', true), withMonitoringStreamContract(base, 'realtime')]) {
    assert.equal(url.searchParams.has('latestOnly'), false);
    assert.equal(url.searchParams.get('afterSampleTime'), '2026-12-07T10:00:00.125');
    assert.equal(url.searchParams.get('afterSourceRowNo'), '11');
  }
});
