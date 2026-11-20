import React, { useEffect, useState } from 'react';

const choices = [
  ['ValveOpeningProxy', '出口流量 · %'],
  ['TrueVolumetricFlow', '物理流量 · L/s'],
];

export function ConnectionSettings({ runtime, includeEndpoint = false }) {
  const [endpoint, setEndpoint] = useState(runtime?.realtimeEndpoint || '');
  const [originalEndpoint, setOriginalEndpoint] = useState(runtime?.realtimeEndpoint || '');
  const [semantic, setSemantic] = useState('');
  const [original, setOriginal] = useState('');
  const [status, setStatus] = useState({ kind: 'idle', message: '' });
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!runtime?.loadOutletSignalSemantic) return () => { active = false; };
    setStatus({ kind: 'loading', message: '正在读取全局出口解释…' });
    Promise.resolve(runtime.loadOutletSignalSemantic()).then(value => {
      if (!active) return;
      const valid = choices.some(([key]) => key === value) ? value : '';
      setSemantic(valid); setOriginal(valid);
      setStatus({ kind: 'idle', message: valid ? '已读取全局出口解释。' : '尚未确认出口解释。' });
    }).catch(() => { if (active) setStatus({ kind: 'error', message: '全局出口解释读取失败，请确认后再保存。' }); });
    return () => { active = false; };
  }, []);
  const dirty = semantic !== original || (includeEndpoint && endpoint !== originalEndpoint);
  async function save() {
    setError('');
    if (includeEndpoint && runtime?.updateRealtimeEndpoint && !/^\/api\/realtime(?:\/[^\s?#]*)?$/.test(endpoint.trim())) { setError('请输入以 /api/realtime 开头的站内地址。'); requestAnimationFrame(() => document.querySelector('.settings-field input[aria-invalid="true"]')?.focus()); return; }
    if (semantic && !choices.some(([key]) => key === semantic)) { setError('请选择有效的出口解释。'); return; }
    if (!runtime) { setStatus({ kind: 'error', message: '设计演示未连接服务，设置未提交。' }); return; }
    setStatus({ kind: 'saving', message: '正在保存…' });
    try {
      if (semantic !== original) {
        if (!semantic || !runtime.saveOutletSignalSemantic) throw new Error('请选择出口解释，或在支持配置的环境中操作。');
        await runtime.saveOutletSignalSemantic(semantic);
        setOriginal(semantic);
      }
      if (includeEndpoint && endpoint !== originalEndpoint && runtime.updateRealtimeEndpoint) { await runtime.updateRealtimeEndpoint(endpoint.trim()); setOriginalEndpoint(endpoint.trim()); }
      setStatus({ kind: 'success', message: '设置已应用。服务地址影响当前浏览器的数据连接；出口解释为全局设置。' });
    } catch (e) { setStatus({ kind: 'error', message: e instanceof Error ? e.message : '保存失败，请重试。' }); }
  }
  return <div className="settings-fields">
    {includeEndpoint && <label className="settings-field"><b>服务地址</b><small>{runtime?.updateRealtimeEndpoint ? '应用后重新连接当前浏览器的数据源。' : '当前环境不支持修改服务地址。'}</small><input value={endpoint} onChange={e => setEndpoint(e.target.value)} disabled={!runtime?.updateRealtimeEndpoint || status.kind === 'saving'} aria-invalid={Boolean(error)} placeholder="当前环境未提供地址" /></label>}
    {runtime?.saveOutletSignalSemantic ? <label className="settings-field"><b>全局出口通道解释</b><small>此设置仅用于验收场景。</small><select value={semantic} onChange={e => { setSemantic(e.target.value); setStatus({kind:'idle',message:''}); }} disabled={status.kind === 'loading' || status.kind === 'saving'}><option value="">未确认</option>{choices.map(([key,label]) => <option value={key} key={key}>{label}</option>)}</select></label> : <p className="inline-note">检测出口语义由每口井的测量契约决定。</p>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <p role="status" className={status.kind === 'error' ? 'field-error' : 'muted'}>{status.message || (dirty ? '有未保存的更改。' : '更改后点击保存。')}</p>
    <button className="primary" onClick={save} disabled={!dirty || status.kind === 'saving' || status.kind === 'loading'}>{status.kind === 'saving' ? '正在保存…' : includeEndpoint ? '应用连接设置' : '保存全局出口解释'}</button>
  </div>;
}

export function PasswordSettings({ runtime }) {
  const [current, setCurrent] = useState(''), [next, setNext] = useState(''), [confirm, setConfirm] = useState('');
  const [state, setState] = useState({kind:'idle', message:''});
  async function save(e) {
    e.preventDefault();
    if (!current || !next || !confirm) { setState({kind:'error',message:'请完整填写密码信息。'}); return; }
    if (next.length < 12 || next.length > 128 || !next.trim()) { setState({kind:'error',message:'新密码须为12至128个字符。'}); return; }
    if (next !== confirm) { setState({kind:'error',message:'两次输入的新密码不一致。'}); return; }
    if (!runtime?.changePassword) { setState({kind:'error',message:'当前环境不支持修改密码。'}); return; }
    setState({kind:'saving',message:'正在更新密码…'});
    try { await runtime.changePassword(current,next,confirm); setCurrent(''); setNext(''); setConfirm(''); setState({kind:'success',message:'密码已更新。'}); }
    catch (e) { setState({kind:'error',message:e instanceof Error ? e.message : '密码更新失败。'}); }
  }
  return <form className="settings-fields" onSubmit={save}>
    <p>当前账户：{runtime?.user?.displayName || runtime?.user?.username || '演示账户'}</p>
    <label className="settings-field"><b>当前密码</b><input type="password" autoComplete="current-password" disabled={state.kind === 'saving'} value={current} onChange={e=>setCurrent(e.target.value)} /></label>
    <label className="settings-field"><b>新密码（12至128个字符）</b><input type="password" autoComplete="new-password" minLength={12} maxLength={128} disabled={state.kind === 'saving'} value={next} onChange={e=>setNext(e.target.value)} /></label>
    <label className="settings-field"><b>确认新密码</b><input type="password" autoComplete="new-password" disabled={state.kind === 'saving'} value={confirm} onChange={e=>setConfirm(e.target.value)} /></label>
    <p role="status" className={state.kind === 'error' ? 'field-error' : 'muted'}>{state.message || (!runtime?.changePassword ? '当前环境不支持修改密码。' : '')}</p>
    <button className="primary" disabled={!runtime?.changePassword || state.kind === 'saving'}>{state.kind === 'saving' ? '正在更新…' : '更新密码'}</button>
  </form>;
}

export function SoundSettings() {
  const [message, setMessage] = useState('');
  async function preview() {
    try { const audio = new AudioContext(); const oscillator = audio.createOscillator(); const gain = audio.createGain(); oscillator.connect(gain); gain.connect(audio.destination); gain.gain.value = .06; oscillator.frequency.value = 660; oscillator.start(); oscillator.stop(audio.currentTime + .18); oscillator.onended = () => audio.close(); setMessage('已播放本机试听音。'); }
    catch { setMessage('当前浏览器无法播放试听音。'); }
  }
  return <div className="settings-fields"><p>报警声音和数据过期提示尚未接入此工作站，当前不可配置。</p><button onClick={preview}>播放本机试听音</button><p className="muted">试听仅用于检查浏览器音频，不代表现场报警已启用。</p><p role="status">{message}</p></div>;
}
