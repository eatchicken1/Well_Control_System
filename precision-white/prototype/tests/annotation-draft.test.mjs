import test from 'node:test';
import assert from 'node:assert/strict';
import { coverage, annotationCsv, annotationFormFor } from '../src/annotationDraft.js';

test('coverage uses saved interval duration and does not count repeated selection', () => {
  assert.deepEqual(coverage([{id:'a'}, {id:'b'}, {id:'b'}]), {covered:25,total:30,percent:83,complete:false});
  assert.equal(coverage([{id:'a'}, {id:'b'}, {id:'c'}]).complete, true);
});

test('CSV contains saved annotation fields, with CSV escaping', () => {
  const csv = annotationCsv([{id:'c',operation:'钻进',motion:'下行',confidence:'高',note:'观察,"复核"'}], 'J001', '示例');
  assert.match(csv, /"01:11","01:16","钻进","下行","高","观察,""复核"""/);
  assert.doesNotMatch(csv, /算法级别|总池体积/);
});

test('reloaded selected interval restores all fields without changing the stored record', () => {
  const records = [{id:'c',operation:'循环',motion:'静止',confidence:'中',note:'现场复核'}];
  assert.deepEqual(annotationFormFor(records, 'c'), {operation:'循环',motion:'静止',confidence:'中',note:'现场复核'});
  assert.deepEqual(annotationFormFor(records, 'a'), {operation:'钻进',motion:'下行',confidence:'高',note:''});
  assert.equal(records[0].note, '现场复核');
});
