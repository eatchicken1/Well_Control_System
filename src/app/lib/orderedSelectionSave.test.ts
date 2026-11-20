import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrderedSelectionSave } from './orderedSelectionSave.ts';

test('whole-list saves are serialized and preserve rapid successive selections', async () => {
  const started: string[][] = [];
  const completed: string[][] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const queue = createOrderedSelectionSave(async (ids) => {
    started.push(ids);
    if (started.length === 1) await gate;
    completed.push(ids);
  }, () => assert.fail('unexpected failure'));
  const first = queue(['A', 'B']);
  const last = queue(['A']);
  await Promise.resolve();
  assert.deepEqual(started, [['A', 'B']]);
  release();
  await Promise.all([first, last]);
  assert.deepEqual(completed, [['A', 'B'], ['A']]);
});

test('a failed save is reported and does not block a later correction', async () => {
  const errors: unknown[] = [];
  const completed: string[][] = [];
  const queue = createOrderedSelectionSave(async (ids) => {
    if (ids[0] === 'bad') throw new Error('failed');
    completed.push(ids);
  }, (error) => errors.push(error));
  await Promise.all([queue(['bad']), queue(['good'])]);
  assert.equal(errors.length, 1);
  assert.deepEqual(completed, [['good']]);
});
