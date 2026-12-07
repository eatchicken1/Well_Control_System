<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElOption, ElSelect } from 'element-plus';
import { use } from 'echarts/core';
import { MarkAreaComponent, MarkLineComponent } from 'echarts/components';
import type { EChartsOption, LineSeriesOption } from 'echarts';
import type { EvidenceComparison, WarningEventLatestFrame, WarningEventTrendPoint } from '../api/warningsApi';
import { formatSourceTime, parseSourceDateMs } from '../lib/sourceTime';
import Chart from './Chart.vue';
import { formatScale } from './curveScales';
import { closestSourcePoint, primaryChannels, reviewChannels, traceTime } from './eventVerification';
import { format } from './model';

use([MarkAreaComponent, MarkLineComponent]);
const props=defineProps<{ points:WarningEventTrendPoint[]; at:string; start:string; radius:number; eventText:string;
  comparison?:EvidenceComparison; frame?:WarningEventLatestFrame | null; sourceTable?:string; persisted:boolean }>();
const selected=ref(-1);
const plot=ref<HTMLElement>();
const plotHeight=ref(0);
const userChannels=ref<Array<keyof WarningEventTrendPoint>>();
const target=computed(()=>parseSourceDateMs(props.at) ?? 0);
const channels=computed(()=>reviewChannels(props.frame).filter(channel=>props.points.some(point=>Number.isFinite(point[channel.key]))));
const suggested=computed(()=>primaryChannels(props.comparison,props.eventText));
const defaultChannels=computed(()=>{
  const preferred=suggested.value.filter(key=>channels.value.some(channel=>channel.key===key));
  return (preferred.length ? preferred : channels.value.map(channel=>channel.key)).slice(0,2);
});
const visible=computed(()=> (userChannels.value || defaultChannels.value).flatMap(key=>channels.value.filter(channel=>channel.key===key)));
const sample=computed(()=>props.points[selected.value]);
const sampleTime=computed(()=>parseSourceDateMs(sample.value?.sampleTime));
const distance=computed(()=>sampleTime.value === null ? null : Math.abs(sampleTime.value-target.value));
const range=computed(()=>({ min:target.value-props.radius*60_000,max:target.value+props.radius*60_000 }));
watch([()=>props.points,target,()=>props.at],()=>{
  const exact=props.points.findIndex(point=>traceTime(point.sampleTime)===traceTime(props.at));
  selected.value=exact>=0 ? exact : closestSourcePoint(props.points,target.value);
},{immediate:true});
watch([()=>props.comparison,()=>props.eventText],()=>{userChannels.value=undefined});
watch(plot,(element,_,cleanup)=>{
  if (!element) return;
  const measure=()=>{plotHeight.value=element.clientHeight};
  const observer=new ResizeObserver(measure);
  observer.observe(element);measure();
  cleanup(()=>observer.disconnect());
});

function selectedValue(value:unknown,unit:string) {
  return typeof value==='number' && Number.isFinite(value) ? `${format(value)}${unit ? ' '+unit : ''}` : '—';
}
function seek(at:number) {
  if (at>=range.value.min && at<=range.value.max) selected.value=closestSourcePoint(props.points,at);
}
function move(step:number) {
  selected.value=Math.max(0,Math.min(props.points.length-1,selected.value+step));
}
const option=computed<EChartsOption>(()=>{
  const {min,max}=range.value;
  const alarm=parseSourceDateMs(props.start);
  const comparison=props.comparison;
  const lineColor='var(--portal-rule)', textColor='var(--portal-muted)';
  const count=visible.value.length;
  const laneHeight=Math.floor(Math.max(0,plotHeight.value-22)/Math.max(1,count));
  const series:LineSeriesOption[]=visible.value.map((channel,index)=>{
    let last=NaN;
    const data:Array<[number,number|null]>=[];
    for (const point of props.points) {
      const at=parseSourceDateMs(point.sampleTime);
      if (at===null || at<min || at>max) continue;
      if (at-last>30_000) data.push([last+1,null]);
      const value=point[channel.key];
      data.push([at,typeof value==='number' && Number.isFinite(value) ? value : null]);
      last=at;
    }
    const marks:NonNullable<LineSeriesOption['markLine']>['data']=[];
    const marker=(xAxis:number,name:string,color:string,type:'solid'|'dashed',label:boolean)=>({
      name,xAxis,lineStyle:{color,type,width:1.25},label:{show:label,formatter:name,color,fontSize:10,position:'insideEndTop' as const},
    });
    if (alarm!==null && alarm>=min && alarm<=max && alarm!==target.value) marks.push(marker(alarm,'报警起点','#a06b26','dashed',index===0));
    marks.push(marker(target.value,alarm===target.value ? '报警起点' : '定位时间','#5479dc','dashed',index===0));
    if (sampleTime.value!==null && sampleTime.value!==target.value) marks.push(marker(sampleTime.value,'选中测点','#2853cc','solid',false));
    if (channel.key===suggested.value[0] && comparison?.referenceStatistic==='detection_threshold' && comparison.unit===channel.unit && Number.isFinite(comparison.referenceValue)) {
      marks.push({ name:'检测阈值',yAxis:comparison.referenceValue!,lineStyle:{color:'#a06b26',type:'dashed'},label:{show:true,formatter:'阈值 '+format(comparison.referenceValue),color:'#a06b26',position:'insideEndTop'} });
    }
    const shades:NonNullable<LineSeriesOption['markArea']>['data']=[];
    if (channel.key===suggested.value[0] && comparison) {
      const windows=[['参考窗口',comparison.referenceWindowStart,comparison.referenceWindowEnd,'rgba(160,107,38,.12)'],
        ['观测窗口',comparison.observedWindowStart,comparison.observedWindowEnd,'rgba(40,83,204,.10)']];
      for (const [name,start,end,color] of windows) {
        const left=parseSourceDateMs(start), right=parseSourceDateMs(end);
        if (left!==null && right!==null && left<right && right>min && left<max) shades.push([
          {name,xAxis:Math.max(min,left),itemStyle:{color}}, {xAxis:Math.min(max,right)},
        ]);
      }
    }
    return { name:channel.label,type:'line',xAxisIndex:index,yAxisIndex:index,data,connectNulls:false,
      showSymbol:data.length<12,symbol:'circle',symbolSize:5,itemStyle:{color:channel.color},lineStyle:{width:1.7},
      markLine:{animation:false,silent:true,symbol:'none',data:marks},markArea:{silent:true,label:{show:false},data:shades} };
  });
  return {
    animation:false,
    title:visible.value.map((channel,index)=>({ text:channel.label + (channel.unit ? ' · '+channel.unit : ''), left:0,top:index*laneHeight+1,
      padding:0,textStyle:{color:textColor,fontSize:12,fontWeight:600} })),
    grid:visible.value.map((_,index)=>({left:50,right:19,top:index*laneHeight+19,height:Math.max(1,laneHeight-24)})),
    xAxis:visible.value.map((_,index)=>({ type:'value',gridIndex:index,min,max,splitNumber:5,
      axisLine:{lineStyle:{color:lineColor}}, axisTick:{show:false}, splitLine:{show:true,lineStyle:{color:lineColor}},
      axisLabel:{show:index===count-1,formatter:(value:number)=>formatSourceTime(value),color:textColor,hideOverlap:true} })),
    yAxis:visible.value.map((_,index)=>({ type:'value',gridIndex:index,scale:true,splitNumber:3,
      axisLabel:{color:textColor,formatter:formatScale},splitLine:{lineStyle:{color:lineColor}} })),
    series,
  };
});
</script>

<template>
  <div v-if="points.length" class="event-source-chart">
    <div class="event-chart-controls">
      <ElSelect :model-value="userChannels || defaultChannels" size="small" multiple :multiple-limit="4" collapse-tags :max-collapse-tags="2" aria-label="选择曲线通道"
        @update:model-value="userChannels=$event.length ? $event : undefined">
        <ElOption v-for="channel in channels" :key="channel.key" :value="channel.key" :label="channel.label" />
      </ElSelect>
      <small>{{ points.length }} 个测点 <template v-if="sourceTable"> · {{ sourceTable }}</template></small>
    </div>
    <div ref="plot" class="event-chart-plot">
      <Chart v-if="visible.length" :option="option" :label="'原始测点曲线：'+visible.map(channel=>channel.label).join('、')" interactive @plot-click="seek" />
      <p v-else class="page-note">此区段没有可绘制的参数值。</p>
    </div>
    <section v-if="sample" class="event-source-sample" aria-label="选中测点" @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
      <header>
        <div class="event-sample-identity"><strong>{{ persisted ? '选中存档帧' : '选中原始测点' }}</strong><time :datetime="sample.sampleTime">{{ traceTime(sample.sampleTime) }}</time></div>
        <div class="actions"><ElButton size="small" :disabled="selected<1" @click="move(-1)">上一测点</ElButton><ElButton size="small" :disabled="selected>=points.length-1" @click="move(1)">下一测点</ElButton></div>
      </header>
      <p class="page-note"><template v-if="sample.sourceRowNo!=null">源行号 {{ sample.sourceRowNo }} · </template><template v-if="persisted && sample.frameId">存档帧 {{ sample.frameId }} · </template><template v-if="traceTime(sample.sampleTime)===traceTime(at)">与定位时间相同</template><template v-else-if="distance===0">距定位时间不足 1 毫秒</template><template v-else-if="distance!==null">距定位时间 {{ format(distance/1000) }} 秒</template></p>
      <dl class="source-sample-values"><div v-for="channel in visible" :key="channel.key"><dt>{{ channel.label }}</dt><dd>{{ selectedValue(sample[channel.key],channel.unit) }}</dd></div></dl>
    </section>
  </div>
</template>
