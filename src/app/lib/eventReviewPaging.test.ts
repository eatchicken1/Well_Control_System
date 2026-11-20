import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEventReviewPages } from './eventReviewPaging.ts';
import type { WarningEventReviewPage } from '../api/warningsApi';

const page = (pageNumber: number) => ({ page: pageNumber, pageSize: 200, total: 405, totalPages: 3,
  events: [{ eventId: `event-${pageNumber}` }], ok: true, summary: {} }) as WarningEventReviewPage;

test('the first event page reports remaining records rather than presenting 200 as the whole history', async () => {
  const calls: number[] = [];
  const result = await loadEventReviewPages(async number => { calls.push(number); return page(number); }, 1);
  assert.deepEqual(calls, [1]);
  assert.equal(result.total, 405);
  assert.equal(result.hasMore, true);
});

test('loading earlier records preserves page order and stops at the server boundary', async () => {
  const calls: number[] = [];
  const result = await loadEventReviewPages(async number => { calls.push(number); return page(number); }, 5);
  assert.deepEqual(calls, [1,2,3]);
  assert.deepEqual(result.events.map(event => event.eventId), ['event-1','event-2','event-3']);
  assert.equal(result.hasMore, false);
});

test('cancelled well switches cannot continue reading old-well pages', async () => {
  const controller = new AbortController();
  const calls: number[] = [];
  await assert.rejects(loadEventReviewPages(async number => { calls.push(number); controller.abort(); return page(number); }, 3, controller.signal), { name:'AbortError' });
  assert.deepEqual(calls, [1]);
});

test('a failed later page rejects the replacement snapshot rather than silently truncating it', async () => {
  await assert.rejects(loadEventReviewPages(async number => { if(number===2)throw new Error('unavailable'); return page(number); }, 2), /unavailable/);
});
