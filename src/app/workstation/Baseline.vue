<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElButton, ElCheckbox, ElMessageBox } from 'element-plus';
import type { EChartsOption, LineSeriesOption } from 'echarts';
import type { FlowDataPoint, PressureDataPoint } from '../context/WellControlContext';
import { resetRealtimeBaseline } from '../api/realtimeBaselineApi';
import { formatSourceTime } from '../lib/sourceTime';
import { inletFlowDisplayUnit } from '../lib/telemetryContract';
import { auth, engine } from './runtimeBridge';
import { format, signals } from './model';
import Chart from './Chart.vue';

const groups=[
  { name:'压力', keys:['standpipe_pressure','casing_pressure'], defaults:['standpipe_pressure'] },
  { name:'流量', keys:['inlet_flow','outlet_flow','total_pit_volume'], defaults:['inlet_flow','outlet_flow'] },
  { name:'机械', keys:['wob','torque','hook_load','rpm','drilling_time'], defaults:['wob','torque'] },
  { name:'气测', keys:['total_gas','methane_c1_pct'], defaults:['total_gas'] },
] as const;
type Key=typeof groups[number]['keys'][number];
const selected=ref<Key[]>(groups.flatMap(group=>[...group.defaults]));
function toggle(key:Key) {
  selected.value=selected.value.includes(key) ? selected.value.filter(item=>item!==key) : [...selected.value,key];
}
const processed=ref(true), limits=ref(true);
const mode=computed(()=>engine.value?.historyRuntimeStates[engine.value?.selectedWellId || '']?.lastRecordAt
  && !engine.value?.realtimeWellView.flowHistory.length ? 'replay' : 'live');
const sourceMode=ref<'live'|'replay'>();
const view=computed(()=>(sourceMode.value ?? mode.value)==='replay' ? engine.value?.historyWellView : engine.value?.realtimeWellView);
const snapshot=computed(()=>view.value?.backendDetection.baselineSnapshot);
const outletUnit=computed(()=>view.value?.currentData.outletUnit || engine.value?.wellInfo.outletUnit || '');
const inletUnit=computed(()=>inletFlowDisplayUnit(engine.value?.wellInfo.inletUnit));
const info:Record<Key,{label:string;unit:()=>string;factor:()=>number;color:string;read?:(flow?:FlowDataPoint,pressure?:PressureDataPoint)=>number|null|undefined}>={
  standpipe_pressure:{label:'立管压力',unit:()=> 'MPa',factor:()=>1e-6,color:signals.spp.color[0],read:(_,p)=>p?.spp},
  casing_pressure:{label:'套管压力',unit:()=> 'MPa',factor:()=>1e-6,color:signals.cp.color[0],read:(_,p)=>p?.casingPressure},
  inlet_flow:{label:'入口流量',unit:()=>inletUnit.value.replace('m3','m³'),factor:()=>inletUnit.value.startsWith('m') ? 1 : 1000,color:signals.inletRaw.color[0],read:f=>f?.flowIn},
  outlet_flow:{label:'出口流量',unit:()=>outletUnit.value.replace('m3','m³'),factor:()=>/^l\//i.test(outletUnit.value) ? 1000 : 1,color:signals.outletRaw.color[0],read:f=>f?.flowOut},
  total_pit_volume:{label:'总池体积',unit:()=> 'm³',factor:()=>1,color:signals.poolRaw.color[0],read:f=>f?.pitVolume},
  wob:{label:'钻压',unit:()=> 'kN',factor:()=>.001,color:signals.wob.color[0],read:f=>f?.wob},
  torque:{label:'扭矩',unit:()=> 'kN·m',factor:()=>.001,color:signals.torque.color[0],read:f=>f?.torque},
  hook_load:{label:'悬重',unit:()=> 'kN',factor:()=>.001,color:signals.hookLoad.color[0],read:f=>f?.hookLoad},
  rpm:{label:'转速',unit:()=> 'rpm',factor:()=>1,color:signals.rotaryRpm.color[0],read:f=>f?.rpm},
  drilling_time:{label:'钻时',unit:()=> 'min/m',factor:()=>1,color:'#8e4a61'},
  total_gas:{label:'全烃',unit:()=> '原始值',factor:()=>1,color:signals.gas.color[0],read:f=>f?.totalGas},
  methane_c1_pct:{label:'甲烷',unit:()=> '%',factor:()=>1,color:'#4176a6'},
};
const sampleRows=computed(()=>{
  const flow=view.value?.flowHistory || [], pressure=view.value?.pressureHistory || [];
  const tail=flow.at(-1)?.timestampMs ?? pressure.at(-1)?.timestampMs;
  if (tail==null) return [];
  const since=tail-30*60_000;
  const rows=new Map<number,{at:number;flow?:FlowDataPoint;pressure?:PressureDataPoint}>();
  for (const f of flow) {
    if (f.timestampMs!=null && f.timestampMs>=since) rows.set(f.timestampMs,{at:f.timestampMs,flow:f});
  }
  for (const p of pressure) {
    const at=p.timestampMs;
    if (at!=null && at>=since) rows.set(at,{...rows.get(at),at,pressure:p});
  }
  return [...rows.values()].sort((a,b)=>a.at-b.at);
});

const charts=computed(()=>groups.map(group=>{
  const enabled=group.keys.filter(key=>selected.value.includes(key));
  const units=[...new Set(enabled.map(key=>info[key].unit()))];
  const series:LineSeriesOption[]=[];
  for(const key of enabled) {
    const signal=info[key], scale=signal.factor();
    for(const line of [
      {field:'raw',label:'原始',type:'solid',show:true},
      {field:'processed',label:'处理后',type:'dashed',show:processed.value},
      {field:'expected',label:'基线',type:'dashed',show:limits.value},
      {field:'lower',label:'下限',type:'dotted',show:limits.value},
      {field:'upper',label:'上限',type:'dotted',show:limits.value},
    ] as const) {
      if (!line.show) continue;
      const data=sampleRows.value.map(row=>{
        const reading=row.flow?.baselineReadings?.[key];
        const pressureReference=row.pressure?.standpipeReference;
        const reference=key==='standpipe_pressure' && (!pressureReference?.quantity || pressureReference.quantity===key)
          ? pressureReference : undefined;
        const value=line.field==='raw' ? signal.read?.(row.flow,row.pressure)
          : line.field==='expected' ? reading?.expected ?? reference?.expectedSiValue
          : line.field==='lower' ? reading?.lower ?? reference?.lowerBoundSiValue
          : line.field==='upper' ? reading?.upper ?? reference?.upperBoundSiValue
          : reading?.processed;
        const rawFallback=line.field==='raw' && value==null ? reading?.raw : undefined;
        return [row.at,value!=null && Number.isFinite(value) ? value*(line.field==='raw' ? 1 : scale)
          : rawFallback!=null && Number.isFinite(rawFallback) ? rawFallback*scale : null] as [number,number|null];
      });
      if (!data.some(point=>point[1]!=null)) continue;
      series.push({ name:`${signal.label} · ${line.label}`,type:'line',yAxisIndex:units.indexOf(signal.unit()),
        data, showSymbol:data.length<2, connectNulls:false, sampling:'lttb', itemStyle:{color:signal.color},
        lineStyle:{type:line.type,width:line.field==='raw'?2:1,opacity:line.field==='raw'?1:.65} });
    }
  }
  const option:EChartsOption={
    animation:false,useUTC:true,grid:{left:56,right:48+Math.max(0,units.length-2)*50,top:28,bottom:33},
    tooltip:{trigger:'axis',valueFormatter:value=>typeof value==='number' ? format(value) : ''},
    xAxis:{type:'time',axisLabel:{formatter:value=>formatSourceTime(value)},splitNumber:5},
    yAxis:units.map((unit,index)=>({type:'value',name:unit,scale:true,position:index>0?'right':'left',
      offset:index>1?(index-1)*50:0,splitNumber:4,splitLine:{show:index===0}})),
    series,
  };
  return {...group,option,hasData:series.length>0};
}));
const canReset=computed(()=>['admin','administrator','engineer'].includes(auth.value?.user?.role || ''));
const message=ref(''), error=ref(''), busy=ref(false);
async function reset() {
  const runtime=engine.value;
  if (!runtime?.selectedWellId || busy.value || !canReset.value) return;
  busy.value=true;message.value='';error.value='';
  try {
    try { await ElMessageBox.confirm('确认重置 '+runtime.wellInfo.wellName+' 的实时基线？','重置基线',{type:'warning'}); } catch { return; }
    const result=await resetRealtimeBaseline(runtime.realtimeEndpoint,runtime.selectedWellId);
    message.value=result.reset ? '实时基线已重置' : '服务未确认基线重置';
  }
  catch(cause){error.value=cause instanceof Error ? cause.message : '重置失败';}
  finally{busy.value=false;}
}
</script>

<template>
  <main class="ops-page">
    <header class="page-heading"><div><h1>参考基线</h1><p>{{ engine?.wellInfo.wellName }} · 最近 30 分钟</p></div>
      <ElButton v-if="canReset" :loading="busy" :disabled="!engine?.selectedWellId" @click="reset">重置实时基线</ElButton></header>
    <p v-if="message" role="status" class="page-note">{{ message }}</p><p v-if="error" role="alert" class="page-error">{{ error }}</p>
    <div class="page-toolbar baseline-options">
      <ElButton :type="(sourceMode ?? mode)==='live' ? 'primary' : 'default'" @click="sourceMode='live'">实时</ElButton>
      <ElButton :type="(sourceMode ?? mode)==='replay' ? 'primary' : 'default'" @click="sourceMode='replay'">历史回放</ElButton>
      <ElCheckbox v-model="processed">处理后曲线</ElCheckbox>
      <ElCheckbox v-model="limits">基线和动态上下限</ElCheckbox>
      <span v-if="limits" class="page-note">虚线为基线，点线为上下限</span>
      <span class="page-note">{{ snapshot?.ready ? '基线可用' : sampleRows.length ? '部分参考正在积累测点' : '等待监测测点' }}</span>
    </div>
    <section v-for="group in charts" :key="group.name" class="data-block baseline-lane">
      <header class="event-card-head"><h2>{{ group.name }}</h2><div class="baseline-choices">
        <ElCheckbox v-for="key in group.keys" :key="key" :model-value="selected.includes(key)" @change="toggle(key)"><span :style="{color:info[key].color}">{{ info[key].label }}</span></ElCheckbox>
      </div></header>
      <Chart v-if="group.hasData" :option="group.option" :label="group.name+'基线曲线'" />
      <p v-else class="page-empty">{{ sampleRows.length ? '已选参数在这段时间没有测点。' : '开始监测或回放后显示测点。' }}</p>
    </section>
  </main>
</template>
