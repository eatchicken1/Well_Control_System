const ACCESS_TOKEN_KEY = 'wcs-access-token';
const REFRESH_TOKEN_KEY = 'wcs-refresh-token';
let identityVersion = 0;

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY) || '';
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY) || '';
}

export function setAuthTokens(accessToken: string, refreshToken: string) {
  identityVersion += 1;
  refreshInFlight = null;
  storeAuthTokens(accessToken, refreshToken);
}

function storeAuthTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function clearAuthTokens() {
  identityVersion += 1;
  refreshInFlight = null;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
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

/**
 * Single-flight refresh. Every caller (fetch retry, session restore, stream
 * reconnect) must go through here: refresh tokens are rotated server-side, so
 * two concurrent refreshes with the same token would race and one would fail.
 */
export function refreshAccessTokenOutcome(): Promise<RefreshOutcome> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return Promise.resolve('rejected');
  if (!refreshInFlight) {
    const version = identityVersion;
    const pending = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-wcs-csrf': '1' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (response): Promise<RefreshOutcome> => {
        const data = await response.json().catch(() => ({}));
        // A response belongs to the identity that requested it. Logout, a new
        // login, or a token replacement in another tab invalidates that result.
        if (version !== identityVersion || getRefreshToken() !== refreshToken) return 'superseded';
        if (response.ok && data.accessToken && data.refreshToken) {
          storeAuthTokens(String(data.accessToken), String(data.refreshToken));
          return 'refreshed';
        }
        return response.status >= 500 ? 'unavailable' : 'rejected';
      })
      .catch((): RefreshOutcome => 'unavailable')
      .finally(() => { if (refreshInFlight === pending) refreshInFlight = null; });
    refreshInFlight = pending;
  }
  return refreshInFlight;
}

async function refreshAccessToken(): Promise<boolean> {
  return (await refreshAccessTokenOutcome()) === 'refreshed';
}

/** Reads the access token for every attempt. A 401 is retried exactly once after refresh. */
export async function authenticatedFetchWithRefresh(url: string, init?: RequestInit) {
  const version = identityVersion;
  const assertIdentity = () => {
    if (identityVersion !== version) throw new DOMException('登录会话已变更，请重试', 'AbortError');
  };
  let sentToken = '';
  const request = () => {
    sentToken = getAccessToken();
    return fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers: authHeaders(init?.headers),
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
  const refreshed = rotatedMeanwhile || await refreshAccessToken();
  assertIdentity();
  if (!refreshed) return response;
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
