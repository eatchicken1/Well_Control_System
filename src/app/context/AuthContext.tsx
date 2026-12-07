import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  changePassword as changePasswordApi,
  fetchMe,
  login as loginApi,
  logout as logoutApi,
  refreshToken as refreshTokenApi,
  AuthApiError,
  type AuthUser,
} from '../api/authApi';
import { clearAuthTokens, getAccessToken, getRefreshToken, maintainAuthSession } from '../api/authToken';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (oldPassword: string, newPassword: string, confirmPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const accessToken = getAccessToken();
    const refreshToken = getRefreshToken();
    if (!accessToken && !refreshToken) {
      if (active) {
        setUser(null);
        setLoading(false);
      }
      return () => {
        active = false;
      };
    }
    // fetchMe already refreshes once on 401 through the shared single-flight
    // refresh, so a second refresh is not chained here.
    const restoreSession = accessToken
      ? fetchMe()
      : refreshTokenApi().then(() => fetchMe());

    restoreSession
      .then((nextUser) => {
        if (active) setUser(nextUser);
      })
      .catch((error: unknown) => {
        if (!active) return;
        // Only drop tokens when the server says the session is over. A network
        // error or 5xx during a backend restart must keep the refresh token.
        if (error instanceof AuthApiError && error.status === 401) clearAuthTokens();
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    return maintainAuthSession(() => setUser(null));
  }, [userId]);

  const login = useCallback(async (username: string, password: string) => {
    const nextUser = await loginApi(username, password);
    setUser(nextUser);
  }, []);

  const logout = useCallback(async () => {
    setUser(null);
    await logoutApi().catch(() => undefined);
  }, []);

  const changePassword = useCallback(async (oldPassword: string, newPassword: string, confirmPassword: string) => {
    await changePasswordApi(oldPassword, newPassword, confirmPassword);
    clearAuthTokens();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout, changePassword }),
    [changePassword, loading, login, logout, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
