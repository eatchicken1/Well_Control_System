import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatSourceDateTime,
  formatSourceDate,
  formatSourceTime,
  parseSourceDateMs,
  shiftSourceTimestamp,
  toSourceDateTimeOffset,
} from './sourceTime.ts';

test('offset-less source clock uses neutral UTC fields without shifting the hour', () => {
  assert.equal(
    parseSourceDateMs('2026-08-28 23:00:00'),
    Date.parse('2026-08-28T23:00:00.000Z'),
  );
});

test('offset-aware payloads are literal Beijing time; suffix is stripped, never converted', () => {
  const instant = '2026-08-28T15:00:00.1234567Z';
  assert.equal(formatSourceDateTime(instant), '2026-08-28 15:00:00');
  assert.equal(formatSourceDate(instant), '2026-08-28');
  assert.equal(formatSourceTime(instant), '15:00:00');
  const plusZero = '2026-08-28T15:00:00.1234567+00:00';
  assert.equal(formatSourceDateTime(plusZero), '2026-08-28 15:00:00');
});

test('API cursor conversion does not depend on the browser timezone', () => {
  assert.equal(toSourceDateTimeOffset('2026-08-28 23:00:00.123456'), '2026-08-28T23:00:00.123456+08:00');
  assert.equal(toSourceDateTimeOffset('2026-08-28T15:00:00Z'), '2026-08-28T15:00:00+08:00');
});

test('numeric and Date values preserve 17:04 instead of adding eight hours across midnight', () => {
  const numeric = Date.parse('2026-10-20T17:04:16Z');
  assert.equal(formatSourceDateTime(numeric), '2026-10-20 17:04:16');
  assert.equal(formatSourceDateTime(new Date(numeric)), '2026-10-20 17:04:16');
  assert.equal(parseSourceDateMs('2026-10-20 17:04:16'), numeric);
  assert.equal(parseSourceDateMs('2026-10-20T17:04:16+08:00'), numeric);
});

test('source-civil cursor shifting keeps the exact second boundary', () => {
  assert.equal(shiftSourceTimestamp('2026-08-28 23:00:00', 1000), '2026-08-28 23:00:01');
  assert.equal(shiftSourceTimestamp('2026-08-28 23:59:59', 1000), '2026-08-29 00:00:00');
});

