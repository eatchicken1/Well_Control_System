import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
// @ts-expect-error The accepted design source is JSX and is migrated in place.
import { PrecisionLogin } from '../../../precision-white/prototype/src/App.jsx';
import '../../../precision-white/prototype/src/styles.css';

const REMEMBERED_USERNAME_KEY = 'wcs-login-username';

function safeReturnPath(value: unknown) {
  const raw = typeof value === 'string' ? value : '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/';
  return raw;
}

function formatLoginError(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const normalized = raw.toLowerCase();
  if (/network error|failed to fetch|load failed|networkerror|err_network/i.test(raw)) {
    return '网络连接异常，请检查网络';
  }
  if (/unauthorized|forbidden|invalid|credential|401|403/.test(normalized)) {
    return '用户名或密码错误';
  }
  if (/http\s*5\d\d|500|502|503|504|internal server|service unavailable|bad gateway/.test(normalized)) {
    return '服务连接异常，请稍后重试';
  }
  if (raw && /[\u4e00-\u9fff]/.test(raw)) return raw;
  return '登录失败，请检查账号密码。';
}

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const mountedRef = useRef(true);
  const from = useMemo(
    () => safeReturnPath((location.state as { from?: string } | null)?.from),
    [location.state],
  );
  const [username, setUsername] = useState(
    () => localStorage.getItem(REMEMBERED_USERNAME_KEY) || 'admin',
  );
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  if (user) return <Navigate to={from} replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('请输入用户名和密码。');
      return;
    }

    setSubmitting(true);
    try {
      await login(username.trim(), password);
      localStorage.setItem(REMEMBERED_USERNAME_KEY, username.trim());
      navigate(from, { replace: true });
    } catch (submitError) {
      if (mountedRef.current) setError(formatLoginError(submitError));
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  return (
    <main className="app">
      <PrecisionLogin
        username={username}
        password={password}
        error={error}
        submitting={submitting}
        onUsernameChange={(value: string) => {
          setUsername(value);
          if (error) setError('');
        }}
        onPasswordChange={(value: string) => {
          setPassword(value);
          if (error) setError('');
        }}
        onSubmit={submit}
      />
      <footer>
        <span>WCS / 井控监测系统</span>
        <span>安全访问</span>
        <span>{new Date().getFullYear()}</span>
      </footer>
    </main>
  );
}
