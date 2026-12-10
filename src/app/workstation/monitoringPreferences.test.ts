import assert from 'node:assert/strict';
import test from 'node:test';
import { monitoringMinutes, monitoringMode, monitoringProfile, rememberMonitoringMinutes,
  rememberMonitoringMode, rememberMonitoringProfile } from './monitoringPreferences.ts';

function browserStorage() {
  const values = new Map<string,string>();
  return {getItem:(key:string)=>values.get(key) ?? null, setItem:(key:string,value:string)=>{ values.set(key,value); }};
}

test('normal monitor mode survives navigation and archive playback does not overwrite it', () => {
  const storage=browserStorage();
  const params=(query='')=>new URLSearchParams(query);
  assert.equal(monitoringMode(params(),storage),'live');
  rememberMonitoringMode(params('mode=replay'),storage);
  assert.equal(monitoringMode(params(),storage),'replay');
  assert.equal(monitoringMode(params('mode=live'),storage),'live');
  rememberMonitoringMode(params('mode=live'),storage);
  rememberMonitoringMode(params('mode=replay&archive=1'),storage);
  assert.equal(monitoringMode(params('archive=1'),storage),'replay');
  assert.equal(monitoringMode(params(),storage),'live');
});

test('a remounted workstation restores the chosen log preset and window', () => {
  const storage=browserStorage();
  rememberMonitoringProfile('all',storage);
  rememberMonitoringMinutes(30,storage);
  rememberMonitoringMinutes(2,storage);
  assert.equal(monitoringProfile(storage),'all');
  assert.equal(monitoringMinutes(storage),30);
});
