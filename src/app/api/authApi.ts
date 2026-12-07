import { authHeaders, authenticatedFetchWithRefresh, refreshAccessTokenOutcome, revokeAuthSession, setAuthTokens, unauthenticatedFetch } from './authToken';

/** Carries the HTTP status so callers can tell an expired session (401) from a transient failure. */
export class AuthApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
  }
}

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: string;
  selectedWellIds?: string[];
  runningWellIds?: string[];
}

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    throw new AuthApiError(data.error || data.detail || data.title || `HTTP ${response.status}`, response.status);
  }
  return data as T;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetchWithRefresh(url, {
    ...init,
    credentials: 'same-origin',
    headers: {
      'content-type': 'application/json',
      'x-wcs-csrf': '1',
      ...authHeaders(init?.headers),
    },
  });
  return readJson<T>(response);
}

export async function login(username: string, password: string) {
  // Login is anonymous: a 401 here means bad credentials, so it must not
  // trigger a refresh of a previous session whose tokens are still stored.
  const response = await unauthenticatedFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-wcs-csrf': '1' },
    body: JSON.stringify({ username, password }),
  });
  const data = await readJson<{ ok: boolean; user: AuthUser; accessToken: string; refreshToken: string; expiresAt?: string }>(response);
  setAuthTokens(data.accessToken, data.refreshToken, data.expiresAt, response.headers.get('date'));
  return data.user;
}

export async function fetchMe() {
  const data = await apiJson<{ ok: boolean; user: AuthUser }>('/api/auth/me');
  return data.user;
}

export async function logout() {
  await revokeAuthSession(token => unauthenticatedFetch('/api/auth/logout', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: '{}',
  }));
}

export async function changePassword(oldPassword: string, newPassword: string, confirmPassword: string) {
  await apiJson('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword, confirmPassword }),
  });
}

/** Shares the single-flight refresh in authToken.ts; throws AuthApiError(401) only when the server rejected the token. */
export async function refreshToken(): Promise<void> {
  const outcome = await refreshAccessTokenOutcome();
  if (outcome === 'refreshed') return;
  if (outcome === 'superseded') throw new DOMException('登录会话已变更，请重试', 'AbortError');
  if (outcome === 'rejected') throw new AuthApiError('login expired', 401);
  throw new AuthApiError('auth service unavailable', 0);
}

export async function saveSelectedWells(selectedWellIds: string[]) {
  const data = await apiJson<{ ok: boolean; user: AuthUser }>('/api/auth/selected-wells', {
    method: 'PUT',
    body: JSON.stringify({ selectedWellIds }),
  });
  return data.user;
}
