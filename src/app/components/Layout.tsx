import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Bell, ChevronDown, LogOut, Menu, Settings, X } from 'lucide-react';
import { useWellControl } from '../context/WellControlContext';
import { useAuth } from '../context/AuthContext';
import { safeLevel } from '../lib/levelVisual';
import { AlarmEffectController } from './AlarmEffectController';

const primaryNav = [
  { to: '/', label: '总览', end: true },
  { to: '/monitoring', label: '监测' },
  { to: '/alerts', label: '事件' },
  { to: '/history', label: '回放' },
];

const toolNav = [
  { to: '/well-management', label: '井档案' },
  { to: '/baseline', label: '工况参考基线' },
  { to: '/research/operation-annotation', label: '工况离线标注' },
];

function dataStatusLabel(status: string, stopped: boolean) {
  if (stopped) return '监测已停';
  if (status === 'connected') return '数据更新';
  if (status === 'connecting') return '正在接入';
  if (status === 'reconnecting') return '正在重连';
  if (status === 'catchingUp') return '正在补齐';
  if (status === 'unauthorized') return '登录失效';
  return '数据离线';
}

export function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const {
    alerts,
    wells,
    selectedWellId,
    selectWell,
    wellInfo,
    currentData,
    currentSampleTime,
    dataSourceState,
    selectedWellView,
    selectedWellManuallyStopped,
  } = useWellControl();

  const level = safeLevel(selectedWellView.backendDetection.advisoryLevel);
  const pendingCount = alerts.filter((alert) => !alert.acknowledged && safeLevel(alert.backendLevel) >= 2).length;
  const depth = currentData.wellDepth ?? wellInfo.depth;
  const operation = currentData.operationDetail || currentData.operationCategory || currentData.condition || '工况待识别';
  const connected = !selectedWellManuallyStopped && dataSourceState.status === 'connected';
  const isMonitoring = location.pathname === '/monitoring';

  useEffect(() => {
    setMobileNavOpen(false);
    setToolsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!toolsRef.current?.contains(event.target as Node)) setToolsOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  return (
    <div className="precision-shell">
      <AlarmEffectController alerts={alerts} />
      <header className="precision-header">
        <button
          type="button"
          className="precision-icon-button precision-mobile-menu"
          onClick={() => setMobileNavOpen((open) => !open)}
          aria-label={mobileNavOpen ? '关闭导航' : '打开导航'}
          title={mobileNavOpen ? '关闭导航' : '打开导航'}
        >
          {mobileNavOpen ? <X /> : <Menu />}
        </button>

        <NavLink to="/" className="precision-brand" aria-label="WCS 井控首页">
          <strong>WCS</strong>
          <span>井控</span>
        </NavLink>

        <div className="precision-well-context">
          <label className="precision-well-select">
            <span className="sr-only">当前监测井</span>
            <select value={selectedWellId} onChange={(event) => selectWell(event.target.value)}>
              {wells.map((well) => <option key={well.wellId} value={well.wellId}>{well.wellName}</option>)}
            </select>
            <ChevronDown aria-hidden="true" />
          </label>
          <strong className="precision-operation">{operation}</strong>
          <span className="precision-depth">井深 <b>{Number.isFinite(depth) ? Number(depth).toLocaleString() : '--'}</b> m</span>
          <span className={`precision-live ${connected ? 'is-connected' : ''}`} title={dataSourceState.message}>
            <i />
            {dataStatusLabel(dataSourceState.status, selectedWellManuallyStopped)}
          </span>
        </div>

        <nav className={`precision-nav ${mobileNavOpen ? 'is-open' : ''}`} aria-label="主导航">
          {primaryNav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => isActive ? 'is-active' : undefined}>
              {item.label}
              {item.to === '/alerts' && pendingCount > 0 && <span className="precision-count">{pendingCount > 99 ? '99+' : pendingCount}</span>}
            </NavLink>
          ))}
          <div className="precision-tools" ref={toolsRef}>
            <button type="button" onClick={() => setToolsOpen((open) => !open)} aria-expanded={toolsOpen}>
              工具 <ChevronDown aria-hidden="true" />
            </button>
            {toolsOpen && (
              <div className="precision-tools-menu">
                {toolNav.map((item) => (
                  <NavLink key={item.to} to={item.to} className={({ isActive }) => isActive ? 'is-active' : undefined}>
                    {item.label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
          <NavLink to="/settings" className="precision-icon-button" aria-label="系统设置" title="系统设置"><Settings /></NavLink>
          <button type="button" className="precision-icon-button" onClick={() => void logout()} aria-label="退出登录" title={`退出登录${user?.displayName ? `：${user.displayName}` : ''}`}><LogOut /></button>
        </nav>
      </header>

      <main className={`precision-main ${isMonitoring ? 'is-monitoring' : ''}`} data-current-sample-time={currentSampleTime} data-alert-level={level}>
        <Outlet />
      </main>

      {!isMonitoring && (
        <footer className="precision-footer">
          <span>WCS / 井控监测系统</span>
          <span>{dataSourceState.status === 'connected' ? '实时数据' : '数据源未连接'}</span>
          <button type="button" onClick={() => navigate('/alerts')}><Bell aria-hidden="true" /> {pendingCount ? `${pendingCount} 项待确认` : '当前无待确认事件'}</button>
        </footer>
      )}
    </div>
  );
}
