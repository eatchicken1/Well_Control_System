import React from 'react';
import './engineering-drawing.css';
import casingAsset from '../public/casing-realistic.png';
import bhaAsset from '../public/bha-realistic.png';

export const casingRows=[['导管','50','508.0'],['表层套管','500','339.7'],['技术套管','2,200','244.5'],['当前裸眼','2,814','215.9']];
export const bhaRows=[['加重钻杆','90.00','127.0'],['MWD','7.10','165.1'],['无磁钻铤','9.20','165.1'],['螺杆钻具','8.40','172.0'],['PDC 钻头','0.35','215.9']];

const parseDepth=(value)=>{
 const text=String(value??'').trim();
 if(!text||text==='—')return null;
 const n=Number(text.replaceAll(',',''));
 return Number.isFinite(n)?n:null;
};
const hasDiameter=(value)=>{
 const text=String(value??'').trim();
 return !!text&&text!=='—';
};
const depthText=(value)=>Number.isFinite(Number(value))?Math.round(Number(value)).toLocaleString('zh-CN'):'—';

const casingAnchors={4:["30%","50%","70%","92%"]};
const bhaAnchors={5:["15%","35%","54%","75%","93%"]};
const anchorFor=(n)=>Array.from({length:n},(_,i)=>`${(((i+1)/(n+1))*100).toFixed(1)}%`);
// BHA 局部展开是示意：组件过多时只标注首尾与均匀抽样的关键件（最多 8 个），
// 全量清单由右侧 BHA 组合表滚动展示，图上文字不再互相叠压。
const BHA_LABEL_MAX=8;
const sampleBhaRows=(rows)=>{
 if(rows.length<=BHA_LABEL_MAX)return rows;
 const last=rows.length-1;
 const idx=new Set([0,last]);
 for(let k=1;k<BHA_LABEL_MAX-1;k++){idx.add(Math.round((k*last)/(BHA_LABEL_MAX-1)));}
 return Array.from(idx).sort((a,b)=>a-b).map((i)=>rows[i]);
};

// 井身结构表达的是套管程序：每层套管标注挂在其鞋深位置。
// 真实资料层数不定且常有缺失，按鞋深等比定位并做最小间距避让，避免文字重叠。
function CasingDrawing({rows,byDepth=false,depth=2814}){
 if(!byDepth){
  const anchors=casingAnchors[rows.length]||anchorFor(rows.length);
  return <div className="realistic-casing"><img src={casingAsset} alt="写实套管剖面：分层钢套管、水泥环、裸眼与中央钻柱"/>{rows.map((r,i)=><div className="casing-label" key={r[0]+i} style={{top:anchors[i]}}><b>{r[0]}</b><span>{r[1]} m</span><small>Φ {r[2]} mm</small></div>)}<div className="wellhead-label">井口基准 0 m</div></div>;
 }
 const TOP=7,BOTTOM=96,SINGLE_LINE_GAP=6.8;
 const items=rows.map((r)=>({name:r[0],depth:parseDepth(r[1]),od:r[2]})).filter((item)=>item.depth!=null);
 const depthMax=Math.max(depth||0,...items.map((item)=>item.depth||0),1);
 // 避让间距：标签放不下时整体压缩间距，保证任何层数都不重叠、不越界。
 let gap=Math.min(SINGLE_LINE_GAP,(BOTTOM-TOP)/Math.max(items.length,1));
 if(items.length>1&&(items.length-1)*gap>BOTTOM-TOP)gap=(BOTTOM-TOP)/(items.length-1);
 const sorted=[...items].sort((a,b)=>a.depth-b.depth);
 const positions=sorted.map((item)=>TOP+((item.depth||0)/depthMax)*(BOTTOM-TOP));
 // 三轮钳制：正向推开后向下溢出回推、再从底部向上回推，最终全部落在界内且间距充足。
 for(let i=1;i<positions.length;i++){if(positions[i]-positions[i-1]<gap)positions[i]=positions[i-1]+gap;}
 for(let i=positions.length-1;i>=0;i--){if(positions[i]>BOTTOM)positions[i]=BOTTOM;if(i>0&&positions[i]-positions[i-1]<gap)positions[i-1]=positions[i]-gap;}
 for(let i=1;i<positions.length;i++){if(positions[i]<TOP)positions[i]=TOP;if(positions[i]-positions[i-1]<gap)positions[i]=positions[i-1]+gap;}
 return <div className="realistic-casing"><img src={casingAsset} alt="写实套管剖面：分层钢套管、水泥环、裸眼与中央钻柱"/>{sorted.map((item,i)=><div className="casing-label single-line" key={`${item.name}-${i}`} style={{top:`${Math.min(BOTTOM,Math.max(TOP,positions[i])).toFixed(1)}%`}}><b>{item.name}</b><span>{depthText(item.depth)} m</span>{hasDiameter(item.od)&&<small>Φ {item.od} mm</small>}</div>)}<div className="wellhead-label">井口基准 0 m</div></div>;
}
function BhaDrawing({rows,depth=2814}){
 const labeled=sampleBhaRows(rows);
 const anchors=bhaAnchors[labeled.length]||anchorFor(labeled.length);
 const total=rows.reduce((sum,[,length])=>sum+(parseDepth(length)??0),0);
 const top=depth ? depth-total : null;
 const fmt=(value)=>value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 // 底深按全量组件累计；抽样行携带其真实累计底深。
 let acc=top;
 const bottomByRow=new Map(rows.map((row)=>{if(acc!=null) acc+=parseDepth(row[1])??0;return [row,acc];}));
 return <div className="realistic-bha"><img src={bhaAsset} alt="写实 BHA：加重钻杆、MWD、无磁钻铤、螺杆钻具和 PDC 钻头"/><div className="bha-start">组合顶部 MD <b>{top>0?`${fmt(top)} m`:'—'}</b></div>{labeled.map((row,i)=>{const [name,length,od]=row;const value=bottomByRow.get(row);const bottom=value==null?'—':fmt(value);const compact=labeled.length>5;return <div className={`realistic-bha-label${compact?' compact':''}`} key={name+i} style={{top:anchors[i]}}>{compact?<><b>{name}</b><small>{length} m · Φ {od} mm · 底深 {bottom} m</small></>:<><b>{name}</b><span>长度 {length} m · Φ {od} mm</span><small>底深 MD {bottom} m</small></>}</div>})}</div>;
}
export default function EngineeringDrawing({compact=false,casing=casingRows,bha=bhaRows,well='J001',depth=2814,byDepth=false,depthLabel='井深'}){
 let openFrom=null;
 if(byDepth){
  const cased=casing.map((r)=>({shoe:parseDepth(r[1]),od:hasDiameter(r[2])})).filter((r)=>r.shoe!=null&&r.shoe>0&&r.od&&(!depth||r.shoe<=depth));
  openFrom=cased.length?cased[cased.length-1].shoe:null;
 }else{
  openFrom=parseDepth(casing[casing.length-2]?.[1]);
 }
 const total=bha.reduce((sum,[,length])=>sum+(parseDepth(length)??0),0);
 return <div className={`annotated-engineering ${compact?'compact':''}`}><div className="engineering-schematic-head"><span>{well} · 结构与钻具对应</span><small>参数示意 · 纵横向非等比例</small></div><div className="paired-drawings"><section><h3>井身结构 <small>套管外径 / 裸眼井径</small></h3><CasingDrawing rows={casing} byDepth={byDepth} depth={depth}/></section><section><h3>BHA 局部展开 <small>自上而下</small></h3><BhaDrawing rows={bha} depth={depth}/></section></div><div className="schematic-summary"><span>{depthLabel} <b>{depth?depthText(depth):'—'} m</b></span><span>裸眼段 <b>{openFrom!=null?`${depthText(openFrom)}–${depth?depthText(depth):'—'} m`:'—'}</b></span><span>BHA 总长 <b>{total?total.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'—'} m</b></span></div></div>;
}
