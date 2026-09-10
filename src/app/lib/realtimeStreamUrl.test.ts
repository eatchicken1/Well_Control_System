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
