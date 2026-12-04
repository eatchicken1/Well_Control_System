// Display fixtures only; no records are submitted to the product runtime.
import React from 'react';
import {createRoot} from 'react-dom/client';
import '../../precision-white/prototype/src/styles.css';
import {EventLane} from '../../precision-white/prototype/src/EventLane.jsx';
import {projectWarningLevelCurve} from '../../precision-white/prototype/src/eventLevelCurve.js';
const rows=Array.from({length:31},(_,i)=>({time:`2026-10-19 10:${i===30?'01:00':`00:${String(i*2).padStart(2,'0')}`}`,backendLevel:i<8?0:i<20?2:i<25?3:4}));
const end='2026-10-19 10:01:00';
const curve=source=>projectWarningLevelCurve({rows:source,windowEnd:end,range:1});
const cases=[['逐点等级',rows,'connected',true],['L0',rows.map(r=>({...r,backendLevel:0})),'connected',true],['测量间断',rows.filter((_,i)=>i<5||i>25),'connected',true],['无数据',[],'loading',true],['记录同步失败',rows,'error',true],['无会话',[],'connected',false]];
createRoot(document.getElementById('root')).render(<div className="app monitor-app" style={{height:'100vh',overflow:'auto',padding:24}}>
 <h2 style={{fontSize:17,margin:'0 0 16px'}}>等级曲线 · 显示状态校验（测试数据）</h2>
 <div style={{display:'flex',gap:24}}>{cases.map(([name,source,status,hasSession])=><section key={name} style={{width:132,flex:'none'}}><h3 style={{fontSize:12,margin:'0 0 8px'}}>{name}</h3><aside className="event-track" style={{height:580,border:'1px solid #dce3ea'}}><EventLane curve={curve(source)} hasSession={hasSession} projectionState={{status}} onOpenList={()=>{}}/></aside></section>)}</div>
</div>);