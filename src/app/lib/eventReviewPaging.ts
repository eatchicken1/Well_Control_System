import type { WarningEventReviewPage } from '../api/warningsApi';

/** Read only operator-requested pages, retaining the server's total and order. */
export async function loadEventReviewPages(
  fetchPage: (page: number) => Promise<WarningEventReviewPage>,
  requestedPages: number,
  signal?: AbortSignal,
) {
  const events: WarningEventReviewPage['events'] = [];
  let total = 0, totalPages = 1;
  const limit = Math.max(1, Math.floor(requestedPages) || 1);
  for (let pageNumber = 1; pageNumber <= Math.min(limit, totalPages); pageNumber++) {
    signal?.throwIfAborted();
    const page = await fetchPage(pageNumber);
    signal?.throwIfAborted();
    events.push(...(page.events || []));
    total = Math.max(0, page.total || 0);
    totalPages = Math.max(1, page.totalPages || Math.ceil(total / Math.max(1, page.pageSize || 200)));
  }
  return { events, total, hasMore: limit < totalPages };
}
