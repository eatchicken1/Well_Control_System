export const isDark=()=>document.documentElement.dataset.theme==='dark';
export function themeColor(color){
 if(!isDark()||typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))return color;
 const exact={'#195bd7':'#80adff','#19324f':'#d0def0','#07828d':'#66ccd4','#8053b2':'#be9aef','#295c91':'#82b2ef','#b96d28':'#efb376','#2c865c':'#73cea2','#b87a22':'#edb66a','#b77925':'#edb66a','#638ac1':'#83a7db','#8294aa':'#8093aa'};
 const key=color.toLowerCase();if(exact[key])return exact[key];
 const rgb=key.slice(1).match(/../g).map(x=>parseInt(x,16));const max=Math.max(...rgb),min=Math.min(...rgb),avg=rgb.reduce((a,b)=>a+b)/3;
 if(avg>235)return '#222d3a';if(avg>195)return '#354354';
 if(max-min<60)return avg<105?'#d0deee':'#a4b3c5';
 if(rgb[0]>rgb[2]*1.25&&rgb[0]>rgb[1])return '#edb66a';
 if(rgb[1]>rgb[0]*1.2)return rgb[2]>rgb[1]*.9?'#66ccd4':'#73cea2';
 return '#9db8dd';
}
export function themeChart(value,key=''){
 if(!isDark())return value;
 if(Array.isArray(value))return value.map(v=>themeChart(v,key));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,themeChart(v,k)]));
 if(typeof value==='string'&&value.startsWith('#')){
  if(key==='backgroundColor')return '#18222e';
  if(key==='borderColor')return '#3a4a5f';
  return themeColor(value);
 }
 return value;
}
