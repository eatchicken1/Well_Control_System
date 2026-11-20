import assert from 'node:assert/strict';
import test from 'node:test';

const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => { store.set(key, value); },
  removeItem: (key: string) => { store.delete(key); },
};

const { authenticatedFetchWithRefresh, refreshAccessTokenOutcome, setAuthTokens, getAccessToken, clearAuthTokens } = await import('./authToken.ts');

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

test('concurrent 401s share one refresh and a late 401 reuses the rotated token', async () => {
  setAuthTokens('old', 'r1');
  let refreshCalls = 0;
  let releaseFirst: () => void = () => {};
  const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/refresh') {
      refreshCalls += 1;
      return json(200, { accessToken: `new${refreshCalls}`, refreshToken: `r${refreshCalls + 1}` });
    }
    const auth = new Headers(init?.headers).get('Authorization');
    if (url === '/slow' && auth === 'Bearer old') { await firstGate; return json(401, {}); }
    return auth === 'Bearer old' ? json(401, {}) : json(200, { ok: true, auth });
  }) as typeof fetch;

  const slow = authenticatedFetchWithRefresh('/slow');
  const fast = await authenticatedFetchWithRefresh('/fast');
  assert.equal(fast.status, 200);
  releaseFirst();
  const late = await slow;
  assert.equal(late.status, 200);
  assert.equal(refreshCalls, 1, 'late 401 must not spend the rotated refresh token again');
  assert.equal(getAccessToken(), 'new1');
});

test('refresh outcome separates rejection from transient failure', async () => {
  setAuthTokens('a', 'r');
  globalThis.fetch = (async () => json(401, { ok: false })) as typeof fetch;
  assert.equal(await refreshAccessTokenOutcome(), 'rejected');
  globalThis.fetch = (async () => json(503, {})) as typeof fetch;
  assert.equal(await refreshAccessTokenOutcome(), 'unavailable');
  globalThis.fetch = (async () => { throw new TypeError('network'); }) as typeof fetch;
  assert.equal(await refreshAccessTokenOutcome(), 'unavailable');
});

test('a delayed refresh cannot restore tokens after logout', async () => {
  setAuthTokens('account-a', 'refresh-a');
  let reply!: (response: Response) => void;
  globalThis.fetch = (() => new Promise<Response>((resolve) => { reply = resolve; })) as typeof fetch;
  const pending = refreshAccessTokenOutcome();
  clearAuthTokens();
  reply(json(200, { accessToken: 'rotated-a', refreshToken: 'rotated-refresh-a' }));
  assert.equal(await pending, 'superseded');
  assert.equal(getAccessToken(), '');
});

test('a delayed refresh cannot overwrite a new login or clear its pending refresh', async () => {
  setAuthTokens('account-a', 'refresh-a');
  const replies: Array<(response: Response) => void> = [];
  let calls = 0;
  globalThis.fetch = (() => {
    calls += 1;
    return new Promise<Response>((resolve) => { replies.push(resolve); });
  }) as typeof fetch;
  const oldPending = refreshAccessTokenOutcome();
  setAuthTokens('account-b', 'refresh-b');
  const newPending = refreshAccessTokenOutcome();
  replies[0](json(200, { accessToken: 'rotated-a', refreshToken: 'rotated-refresh-a' }));
  assert.equal(await oldPending, 'superseded');
  assert.equal(getAccessToken(), 'account-b');
  assert.equal(refreshAccessTokenOutcome(), newPending);
  replies[1](json(200, { accessToken: 'rotated-b', refreshToken: 'rotated-refresh-b' }));
  assert.equal(await newPending, 'refreshed');
  assert.equal(getAccessToken(), 'rotated-b');
  assert.equal(calls, 2);
});

test('an old account request is not retried with a newly logged in account', async () => {
  setAuthTokens('account-a', 'refresh-a');
  let reply!: (response: Response) => void;
  let calls = 0;
  globalThis.fetch = (() => {
    calls += 1;
    return new Promise<Response>((resolve) => { reply = resolve; });
  }) as typeof fetch;
  const pending = authenticatedFetchWithRefresh('/private-account-data');
  setAuthTokens('account-b', 'refresh-b');
  reply(json(401, {}));
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(getAccessToken(), 'account-b');
  assert.equal(calls, 1);
});
