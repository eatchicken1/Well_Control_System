import assert from 'node:assert/strict';
import test from 'node:test';
import { formatScale, measurementBounds, middleScaleLabel, timeTicks } from './curveScales.ts';

test('flat and small measurements have distinct hundredth-scale labels', () => {
  assert.deepEqual(measurementBounds(0, 0), [0, .02]);
  assert.deepEqual(measurementBounds(.08, .09), [.07, .11]);
  assert.equal(middleScaleLabel(.07, .11), '0.09');
  assert.equal(middleScaleLabel(.08, .09), '');
  assert.equal(formatScale(.1234567), '0.12');
});

test('auto scale contains mixed-sign and large readings', () => {
  const [low, high] = measurementBounds(-123.82, 6500.42);
  assert.ok(low < -123.82 && high > 6500.42);
  assert.ok(middleScaleLabel(low, high));
});

test('time guides land on clock-aligned intervals instead of fractional window positions', () => {
  const start = Date.UTC(2025, 7, 25, 8, 53, 8);
  const end = Date.UTC(2025, 7, 25, 8, 56, 57);
  const ticks = timeTicks(start, end);
  assert.deepEqual(ticks.map(tick => new Date(tick).toISOString().slice(11, 19)), ['08:54:00', '08:55:00', '08:56:00']);
  assert.deepEqual(timeTicks(start, start), []);
});
