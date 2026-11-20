import React, { useState } from 'react';
import { ANNOTATION_INTERVALS, coverage, annotationCsv, annotationFormFor } from './annotationDraft.js';

const dataset = 'J001-20260909';
const defaults = [
  {id:'a',operation:'钻进',motion:'下行',confidence:'高',note:''},
  {id:'b',operation:'循环',motion:'静止',confidence:'高',note:''},
];

export default function AnnotationWorkspace({ well, charts }) {
  const storageKey = `wcs-annotation-v1:${encodeURIComponent(well)}:${dataset}`;
  const [draftState, setDraftState] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem(storageKey)); return saved && Array.isArray(saved.records) ? saved : {records:defaults,revealed:false}; }
    catch { return {records:defaults,revealed:false}; }
  });
  const [selected, setSelected] = useState('c');
  const [form, setForm] = useState(() => annotationFormFor(draftState.records, selected));
  const [message, setMessage] = useState('');
  const interval = ANNOTATION_INTERVALS.find(row => row.id === selected);
  const progress = coverage(draftState.records);
  function persist(next) {
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setDraftState(next); return true; }
    catch { setMessage('本机保存失败，请检查浏览器存储权限。'); return false; }
  }
  function choose(id) {
    setSelected(id); setForm(annotationFormFor(draftState.records, id)); setMessage('');
  }
  function save() {
    if (draftState.revealed) return;
    const records = [...draftState.records.filter(row => row.id !== selected), {id:selected,...form}];
    if (persist({...draftState, records})) setMessage('区间已保存到此浏览器。');
  }
  function reveal() {
    if (!progress.complete) return;
    if (persist({...draftState, revealed:true})) setMessage('盲标已完成；当前数据集没有可用的算法对照结果。');
  }
  function exportCsv() {
    const url = URL.createObjectURL(new Blob([annotationCsv(draftState.records, well, dataset)], {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href=url; link.download=`${well}-${dataset}-标注.csv`; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    setMessage('已导出本机保存的区间标注。');
  }
  return <div className="page research">
    <div className="heading"><div><div className="eyebrow">OFFLINE RESEARCH · LOCAL DRAFT</div><h1>工况离线标注</h1><p>示例数据集 {dataset} · {well} · 草稿保存在此浏览器</p></div><div className="actions"><button onClick={exportCsv}>导出标注</button><button className="primary" disabled={!progress.complete || draftState.revealed} onClick={reveal}>{draftState.revealed ? '盲标已完成' : '完成盲标并揭示'}</button></div></div>
    <div className="annotation-bar"><span className="badge l1">{draftState.revealed ? '已完成' : '盲标模式'}</span><span>覆盖率 {progress.percent}% · {progress.covered} / {progress.total} 分钟</span><span className="spacer"/><span className="muted">{draftState.revealed ? '暂无算法对照结果' : '全部区间保存后可完成盲标'}</span></div>
    <div className="annotation-grid"><section>{charts}<div className="segments">{ANNOTATION_INTERVALS.map(row => { const record=draftState.records.find(item=>item.id===row.id); return <button key={row.id} className={record?'':'unmarked'} aria-pressed={selected===row.id} onClick={()=>choose(row.id)}>{row.start}—{row.end}　{record?.operation || '待标注'}</button>; })}</div></section>
    <aside className="section"><h2>区间标注</h2><p>{interval.start} — {interval.end}</p><fieldset disabled={draftState.revealed} className="annotation-fields">
      <label className="field-label">工况<select value={form.operation} onChange={e=>setForm({...form,operation:e.target.value})}>{['钻进','循环','起钻','下钻','停泵'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label className="field-label">钻柱运动<select value={form.motion} onChange={e=>setForm({...form,motion:e.target.value})}>{['下行','静止','上行'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label className="field-label">置信度<select value={form.confidence} onChange={e=>setForm({...form,confidence:e.target.value})}>{['高','中','低'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label className="field-label">备注<textarea value={form.note} onChange={e=>setForm({...form,note:e.target.value})} placeholder="记录判断依据" /></label>
      <button className="primary" onClick={save}>保存区间到本机</button></fieldset><p role="status">{message}</p><p className="muted">{draftState.revealed ? '盲标记录已冻结。' : '前两个区间为预载示例；保存后写入本机。'} 本机草稿独立于现场报警与处置记录。</p>
    </aside></div>
  </div>;
}
