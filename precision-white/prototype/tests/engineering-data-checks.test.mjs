import test from 'node:test';
import assert from 'node:assert/strict';
import { engineeringDataChecks } from '../src/engineeringDataChecks.js';

test('reports structure and complete BHA lengths exceeding the registered depth', () => {
  const warnings = engineeringDataChecks({registeredDepthMax:3540.61, sections:[{bottomDepthM:6132}], bhaComponents:[{bhaIntervalId:1,lengthM:3344.16},{bhaIntervalId:1,lengthM:201.84}]});
  assert.equal(warnings.length,2);
  assert.match(warnings[0], /6,132\.00/);
  assert.match(warnings[1], /3,546\.00/);
});
test('unknown depth or incomplete component lengths do not invent comparisons', () => {
  assert.deepEqual(engineeringDataChecks({registeredDepthMax:null, sections:[{bottomDepthM:10}]}), []);
  assert.match(engineeringDataChecks({registeredDepthMax:100, bhaComponents:[{lengthM:200},{lengthM:null}]})[0], /部分长度缺失/);
  assert.deepEqual(engineeringDataChecks({registeredDepthMax:100, bhaComponents:[{lengthM:80},{lengthM:null}]}), []);
});
test('separate BHA intervals are not added together and genuine zero is retained', () => {
  assert.deepEqual(engineeringDataChecks({registeredDepthMax:100, sections:[{bottomDepthM:0}], bhaComponents:[{bhaIntervalId:1,lengthM:80},{bhaIntervalId:2,lengthM:70}]}), []);
});
