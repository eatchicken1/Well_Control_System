import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import LoginPage from "./LoginPage.jsx";
import { createBackendRuntime } from "./backendRuntime.js";
import "./styles.css";
import "./runtime.css";

// 交互预览全面对接后端：登录后由 backendRuntime 提供真数据；
// 后端不可达时给出明确错误与重试入口，不再回退演示数据。
function LoginScreen({ backend, onReady }) {
  const [account, setAccount] = useState(
    () => localStorage.getItem("wcs-account") || "值班工程师",
  );
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    setError("");
    if (!account.trim() || !password) {
      setError("请输入用户名和密码。");
      return;
    }
    setSubmitting(true);
    try {
      const runtime = await backend.login(account.trim(), password);
      onReady(runtime);
    } catch (loginError) {
      setError(loginError.message || "登录失败，请检查账号密码。");
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <LoginPage
      username={account}
      password={password}
      error={error}
      submitting={submitting}
      onUsernameChange={setAccount}
      onPasswordChange={setPassword}
      onSubmit={submit}
    />
  );
}

function Boot() {
  const [backend] = useState(() => createBackendRuntime());
  const [phase, setPhase] = useState("connecting");
  const [message, setMessage] = useState("正在连接实时数据服务…");
  const [, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // 诊断入口：浏览器控制台可直接查看运行时状态。
    window.__wcsBackend = backend;
    backend
      .init()
      .then((ready) => {
        if (cancelled) return;
        if (ready) {
          setPhase("ready");
        } else {
          setPhase("login");
        }
      })
      .catch((error) => {
        if (cancelled) return;
        setMessage(`实时数据服务连接失败：${error?.message || "未知错误"}`);
        setPhase("error");
      });
    return () => {
      cancelled = true;
    };
  }, [backend]);

  useEffect(() => {
    if (phase !== "ready") return undefined;
    return backend.subscribe(() => setVersion((v) => v + 1));
  }, [backend, phase]);

  if (phase === "ready") {
    return (
      <App
        runtime={backend.runtime}
        initialPage={location.hash.slice(1) || "monitoring"}
      />
    );
  }
  if (phase === "login") {
    return (
      <LoginScreen
        backend={backend}
        onReady={() => setPhase("ready")}
      />
    );
  }
  return (
    <main className="boot-screen">
      <p>{message}</p>
      {phase === "error" && (
        <button onClick={() => window.location.reload()}>重试</button>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Boot />
  </React.StrictMode>,
);
