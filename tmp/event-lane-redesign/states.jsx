// Presentation fixtures only. These records never enter the detector or product runtime.
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../precision-white/prototype/src/styles.css';
import {EventLane} from '../../precision-white/prototype/src/EventLane.jsx';
const fixture = (index,top,currentLevel=0,ended=true) => {
  const startTime=`2026-10-19 10:${String(index*3).padStart(2,'0')}:00`;
  const endTime=ended?`2026-10-19 10:${String(index*3+2).padStart(2,'0')}:00`:'';
  return {key:`fixture-${index}`,top,bottom:ended?top+5:100,currentLevel,level:Math.max(2,currentLevel),ended,
    status:ended?'已结束':currentLevel===4?'预警中':'异常观察',title:'总池体积偏高、出口流量偏高',clock:startTime.slice(-8),
    startTime,endTime,lastTime:'2026-10-19 10:30:00',event: ['','','','','','','',{startTime,endTime}],
    segments:[{top,bottom:ended?top+5:100,level:Math.max(2,currentLevel),startTime,endTime:endTime||'2026-10-19 10:30:00',state:'open'}],ticks:[]};
};
const dense=Array.from({length:7},(_,i)=>fixture(i,i*12,i===6?4:0,i!==6));
function States() { const [opened,setOpened]=useState('尚未选择'); return <div className="app monitor-app" style={{height:'100vh',overflow:'auto',padding:24}}>
  <h2 style={{fontSize:17,margin:'0 0 16px'}}>事件泳道 · 界面状态校验（测试记录）</h2>
  <div style={{display:'flex',gap:20,flexWrap:'wrap'}}>{[
    ['密集窗口',dense,'connected'],['已结束',[fixture(1,65)],'connected'],['无事件',[],'connected'],['同步失败',[],'error'],['正在同步',[],'loading']
  ].map(([name,spans,status])=><section key={name} style={{width:280,flex:'none'}}><h3 style={{fontSize:13,margin:'0 0 8px'}}>{name}</h3><aside className="event-track" style={{height:590,border:'1px solid #dce3ea'}}><EventLane spans={spans} range={30} projectionState={{status}} onOpen={e=>setOpened(e[7].startTime)}/></aside></section>)}</div>
  <output style={{display:'block',marginTop:16}}>详情选择：{opened}</output>
 </div>; }
createRoot(document.getElementById('root')).render(<States/>);
