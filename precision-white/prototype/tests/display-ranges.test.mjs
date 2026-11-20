import test from 'node:test';
import assert from 'node:assert/strict';
import { removeWellRanges } from '../src/displayRanges.js';

test('restoring one well removes its custom ranges across units without changing other wells', () => {
  const key = (...parts) => JSON.stringify(parts);
  const ranges = {
    [key('J001','出口流量','%')]: [40,60],
    [key('J001','出口流量','L/s')]: [1,2],
    [key('J002','出口流量','%')]: [10,20],
    'unexpected-key': [3,4],
  };
  assert.deepEqual(removeWellRanges(ranges, 'J001'), {
    [key('J002','出口流量','%')]: [10,20],
    'unexpected-key': [3,4],
  });
  assert.equal(Object.keys(ranges).length, 4);
});
