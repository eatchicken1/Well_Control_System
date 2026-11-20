import React from 'react';
import {ArrowRight} from '@phosphor-icons/react';
import './event-timeline.css';

const stages=[
 {time:'00:58',minute:12,title:'池体积开始上升',level:'信号发现',kind:'signal',detail:'连续变化开始出现，记录关联信号。'},
 {time:'01:06',minute:20,title:'进入观察',level:'L1 观察',kind:'observe',detail:'继续积累证据，尚未进入正式报警队列。'},
 {time:'01:10',minute:24,title:'池体积持续增加',level:'L2 预警',kind:'warn',detail:'达到预警条件，创建正式报警事件。'}
];
export function EventRail({range,onOpen,stages:stagesProp,label}){
 const railStages=stagesProp||stages;
 const position=m=>(m-(30-range))/range*100;
 const firstMinute=railStages.length?Math.min(...railStages.map(s=>s.minute)):12;
 const observeMinute=railStages.find(s=>s.kind==='observe')?.minute??(railStages[1]?.minute??20);
 const warnMinute=railStages.find(s=>s.kind==='warn')?.minute??(railStages[railStages.length-1]?.minute??24);
 const before=railStages.find(s=>s.minute<30-range);
 return <div className="event-rail" aria-label="同一事件的时间演进">
  <div className="rail-key"><span>{label||'当前事件'}</span><small>{railStages.length} 个阶段</small></div>
  <div className="rail-segment" style={{top:`${Math.max(0,position(firstMinute))}%`,height:`${Math.max(0,position(observeMinute)-Math.max(0,position(firstMinute)))}%`}}/>
  <div className="rail-segment observe" style={{top:`${position(observeMinute)}%`,height:`${Math.max(0,position(warnMinute)-position(observeMinute))}%`}}/>
  <div className="rail-segment warn" style={{top:`${position(warnMinute)}%`,bottom:0}}/>
  {range===15&&before&&<div className="rail-before">{before.time} {before.kind==='signal'?'发现':before.level} · 窗口前</div>}
  {railStages.filter(s=>s.minute>=30-range).map(s=><button key={`${s.time}-${s.minute}`} className={`rail-node ${s.kind}`} style={{top:`${position(s.minute)}%`}} onClick={onOpen} aria-label={`${s.time} ${s.level} ${s.title}，查看事件时间线`}><i/><time>{s.time}</time>{s.kind==='signal'?<span className="rail-title">{s.title}</span>:<><b>{s.level}</b><span className="rail-title">{s.title}</span>{s.kind==='warn'&&<span className="rail-open">查看演进 <ArrowRight size={12}/></span>}</>}</button>)}
 </div>;
}
export function EventChronology({ack,notes=[],records:recordsProp,context:contextProp,loadState}) {
 const records=recordsProp || stages;
 const context=contextProp || {eventKey:'J001 · 20260910-011000',title:'池体积持续增加',triggered:'01:10',level:'L2',peakLevel:'L2',status:'告警中'};
 return <section className="chronology-layout"><div>
  <div className="chronology-heading"><h2>事件时间线</h2><span>{context.eventKey}</span></div>
  {records.length ? <ol className="chronology">{records.map((record,index)=><li key={record.key || index} className={record.kind} data-level={record.level}>
   <time>{record.time}<small>{record.date || "CST"}</small></time><i/><div><span className="chronology-level">{record.level}</span><h3>{record.title}</h3>{record.detail && <p>{record.detail}</p>}</div>
  </li>)}</ol> : <div className="inline-note">{loadState === 'loading' ? '正在读取事件状态记录…' : loadState === 'error' ? '事件状态记录读取失败，请重新加载。' : '暂无事件状态记录'}</div>}
 </div><aside className="chronology-context"><div className="eyebrow">事件信息</div><h2>{context.title}</h2>
  <dl><dt>开始时间</dt><dd>{context.triggered}</dd><dt>当前告警</dt><dd>{context.level}</dd><dt>最高告警</dt><dd>{context.peakLevel || context.level}</dd><dt>事件状态</dt><dd>{context.status}</dd><dt>人工确认</dt><dd>{context.manual || (ack?'已确认':'未确认')}</dd></dl>
 </aside></section>;
}
