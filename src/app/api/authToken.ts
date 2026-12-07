const SESSION_KEY = 'wcs-auth-session';
const ACCESS_TOKEN_KEY = 'wcs-access-token';
const REFRESH_TOKEN_KEY = 'wcs-refresh-token';
const RENEW_BEFORE_MS = 2 * 60_000;
const RETRY_AFTER_MS = 30_000;
const FALLBACK_EXPIRY_MS = 15 * 60_000;
let identityVersion = 0;

interface AuthSession {
  loginId: string | null;
  accessToken: string;
  refreshToken: string;
  expiresAt: number | null;
}

function readSession(): AuthSession | null {
  const value = localStorage.getItem(SESSION_KEY);
  if (value) {
    try { return JSON.parse(value) as AuthSession; } catch { return null; }
  }
  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY) || '';
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY) || '';
  return accessToken || refreshToken ? { loginId: null, accessToken, refreshToken, expiresAt: null } : null;
}

export function getAccessToken() {
  return readSession()?.accessToken || '';
}

export function getRefreshToken() {
  return readSession()?.refreshToken || '';
}

export function setAuthTokens(accessToken: string, refreshToken: string, expiresAt?: string, serverDate?: string | null) {
  identityVersion += 1;
  refreshInFlight = null;
  const loginId = Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('');
  storeAuthTokens({ loginId, accessToken, refreshToken, expiresAt: normalizeExpiry(expiresAt, serverDate) });
}

function normalizeExpiry(expiresAt?: string, serverDate?: string | null) {
  const deadline = expiresAt ? Date.parse(expiresAt) : NaN;
  const issuedAt = serverDate ? Date.parse(serverDate) : NaN;
  if (!Number.isFinite(deadline)) return Date.now() + FALLBACK_EXPIRY_MS;
  return Number.isFinite(issuedAt) ? Date.now() + (deadline - issuedAt) : deadline;
}

function storeAuthTokens(session: AuthSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function clearAuthTokens() {
  identityVersion += 1;
  refreshInFlight = null;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem(SESSION_KEY);
}

async function withAuthSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  return typeof navigator !== 'undefined' && navigator.locks
    ? await navigator.locks.request(SESSION_KEY, operation)
    : operation();
}

export async function revokeAuthSession(revoke: (accessToken: string) => Promise<unknown>) {
  const loginId = readSession()?.loginId;
  const version = identityVersion;
  // Finish any already-started renewal before queuing logout on the same lock.
  await refreshInFlight;
  await withAuthSessionLock(async () => {
    const current = readSession();
    if (version !== identityVersion || !current || current.loginId !== loginId) return;
    clearAuthTokens();
    if (current.accessToken) await revoke(current.accessToken);
  });
}

export function authHeaders(headers?: HeadersInit): HeadersInit {
  const token = getAccessToken();
  return {
    ...(headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function authenticatedFetch(url: string, init?: RequestInit) {
  return authenticatedFetchWithRefresh(url, init);
}

/**
 * - `refreshed`: new token pair stored.
 * - `rejected`: the server refused the refresh token (session is really over).
 * - `unavailable`: network error / 5xx; the stored refresh token may still be valid.
 * - `superseded`: the identity changed while this refresh was in flight.
 */
export type RefreshOutcome = 'refreshed' | 'rejected' | 'unavailable' | 'superseded';

let refreshInFlight: Promise<RefreshOutcome> | null = null;

class AuthRefreshUnavailableError extends Error {
  constructor() {
    super('登录续期暂时不可用');
    this.name = 'AuthRefreshUnavailableError';
  }
}

/**
 * Single-flight refresh. Every caller (fetch retry, session restore, stream
 * reconnect) must go through here: refresh tokens are rotated server-side, so
 * two concurrent refreshes with the same token would race and one would fail.
 */
export function refreshAccessTokenOutcome(): Promise<RefreshOutcome> {
  const session = readSession();
  if (!session?.refreshToken) return Promise.resolve('rejected');
  if (!refreshInFlight) {
    const version = identityVersion;
    const concurrentOutcome = (): RefreshOutcome | undefined => {
      const current = readSession();
      if (version !== identityVersion || !current || current.loginId !== session.loginId) return 'superseded';
      if (current.refreshToken !== session.refreshToken) return 'refreshed';
    };
    const pending = withAuthSessionLock(async (): Promise<RefreshOutcome> => {
      // Check again after acquiring the lock. Another tab can already have rotated the pair.
      const before = concurrentOutcome();
      if (before) return before;
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-wcs-csrf': '1' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      const data = await response.json().catch(() => ({}));
      const after = concurrentOutcome();
      if (after) return after;
      if (response.ok && typeof data.accessToken === 'string' && data.accessToken && typeof data.refreshToken === 'string' && data.refreshToken) {
        storeAuthTokens({ loginId: session.loginId, accessToken: data.accessToken, refreshToken: data.refreshToken,
          expiresAt: normalizeExpiry(data.expiresAt, response.headers.get('date')) });
        return 'refreshed';
      }
      return response.status === 401 ? 'rejected' : 'unavailable';
    })
      .catch((): RefreshOutcome => 'unavailable')
      .finally(() => { if (refreshInFlight === pending) refreshInFlight = null; });
    refreshInFlight = pending;
  }
  return refreshInFlight;
}

/** Renews the signed-in workstation even when telemetry is using a long-lived stream. */
export function maintainAuthSession(onSessionEnd: () => void) {
  const loginId = readSession()?.loginId;
  let active = true;
  let checking = false;
  let retryAt = 0;
  let timer: number;

  function stop() {
    if (!active) return;
    active = false;
    window.clearTimeout(timer);
    window.removeEventListener('online', resume);
    window.removeEventListener('focus', check);
    window.removeEventListener('storage', onStorage);
    document.removeEventListener('visibilitychange', onVisibility);
  }

  async function check() {
    if (!active || checking) return;
    window.clearTimeout(timer);
    const current = readSession();
    if (!current || current.loginId !== loginId) {
      stop();
      onSessionEnd();
      return;
    }
    const dueAt = (current.expiresAt ?? 0) - RENEW_BEFORE_MS;
    const delay = Math.max(dueAt, retryAt) - Date.now();
    if (delay > 0) {
      timer = window.setTimeout(check, delay);
      return;
    }
    checking = true;
    const outcome = await refreshAccessTokenOutcome();
    checking = false;
    if (!active) return;
    const latest = readSession();
    if (outcome === 'rejected' && latest?.loginId === loginId && latest?.refreshToken === current.refreshToken) {
      clearAuthTokens();
      stop();
      onSessionEnd();
      return;
    }
    // Failed renewals keep the current session and retry without tearing down any stream.
    retryAt = outcome === 'unavailable' ? Date.now() + RETRY_AFTER_MS : 0;
    void check();
  }

  function resume() {
    retryAt = 0;
    void check();
  }

  function onStorage(event: StorageEvent) {
    if (event.key === SESSION_KEY || event.key === null) resume();
  }

  function onVisibility() {
    if (document.visibilityState === 'visible') void check();
  }

  window.addEventListener('online', resume);
  window.addEventListener('focus', check);
  window.addEventListener('storage', onStorage);
  document.addEventListener('visibilitychange', onVisibility);
  void check();
  return stop;
}

async function refreshAccessToken(): Promise<boolean> {
  return (await refreshAccessTokenOutcome()) === 'refreshed';
}

/** Reads the access token for every attempt. A 401 is retried exactly once after refresh. */
export async function authenticatedFetchWithRefresh(url: string, init?: RequestInit) {
  const version = identityVersion;
  const loginId = readSession()?.loginId;
  const assertIdentity = () => {
    if (identityVersion !== version || readSession()?.loginId !== loginId) throw new DOMException('登录会话已变更，请重试', 'AbortError');
  };
  let sentToken = '';
  const request = () => {
    init?.signal?.throwIfAborted();
    sentToken = getAccessToken();
    const headers = new Headers(init?.headers);
    if (sentToken) headers.set('Authorization', `Bearer ${sentToken}`);
    return fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers,
    });
  };
  let response = await request();
  assertIdentity();
  if (response.status !== 401) return response;
  // Another request may already have rotated the token while this one was in
  // flight. Retry with the new token instead of spending the new refresh token
  // again (which would revoke the session the other request just obtained).
  const currentToken = getAccessToken();
  const rotatedMeanwhile = currentToken !== '' && currentToken !== sentToken;
  const outcome = rotatedMeanwhile ? 'refreshed' : await refreshAccessTokenOutcome();
  assertIdentity();
  if (outcome === 'unavailable') throw new AuthRefreshUnavailableError();
  if (outcome !== 'refreshed') return response;
  response = await request();
  assertIdentity();
  return response;
}

export async function refreshAccessTokenForReconnect() {
  return refreshAccessToken();
}

export async function unauthenticatedFetch(url: string, init?: RequestInit) {
  return fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: init?.headers,
  });
}

export function appendAccessToken(url: string) {
  const token = getAccessToken();
  if (!token) return url;
  const next = new URL(url, window.location.origin);
  next.searchParams.set('access_token', token);
  return next.toString();
}
