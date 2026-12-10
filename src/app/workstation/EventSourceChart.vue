<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElOption, ElSelect } from 'element-plus';
import { use } from 'echarts/core';
import { MarkAreaComponent, MarkLineComponent } from 'echarts/components';
import type { EChartsOption, LineSeriesOption, YAXisComponentOption } from 'echarts';
import type { EvidenceComparison, WarningEventLatestFrame, WarningEventTrendPoint } from '../api/warningsApi';
import { readRiskIndex } from '../lib/kickProbability';
import { formatSourceTime, parseSourceDateMs } from '../lib/sourceTime';
import Chart from './Chart.vue';
import { formatScale } from './curveScales';
import { closestSourcePoint, primaryChannels, reviewChannels, traceTime } from './eventVerification';
import { format } from './model';

use([MarkAreaComponent, MarkLineComponent]);
const props=defineProps<{ points:WarningEventTrendPoint[]; riskPoints:WarningEventTrendPoint[]; at:string; start:string; radius:number;
  comparison?:EvidenceComparison; frame?:WarningEventLatestFrame | null; persisted:boolean }>();
type ChannelKey = keyof WarningEventTrendPoint;
const topChannels=defineModel<ChannelKey[]>('topChannels',{required:true});
const bottomChannels=defineModel<ChannelKey[]>('bottomChannels',{required:true});
const selections=[topChannels,bottomChannels];
const rawChannels=computed(()=>reviewChannels(props.frame));
const riskChannel={ key:'riskIndex' as const,label:'溢流风险指数',unit:'',color:'#315acb' };
const laneChannels=computed(()=>[...selections.map(selection=>selection.value.flatMap(key=>rawChannels.value.filter(channel=>channel.key===key))),[riskChannel]]);
const selected=ref(-1);
const plot=ref<HTMLElement>();
const plotHeight=ref(0);
const target=computed(()=>parseSourceDateMs(props.at) ?? 0);
const range=computed(()=>({ min:target.value-props.radius*60_000,max:target.value+props.radius*60_000 }));
const sample=computed(()=>props.points[selected.value]);
const sampleTime=computed(()=>parseSourceDateMs(sample.value?.sampleTime));
const sampleRisk=computed(()=>{
  if (!sample.value) return null;
  const time=traceTime(sample.value.sampleTime);
  const row=sample.value.sourceRowNo;
  const match=props.riskPoints.find(point=>traceTime(point.sampleTime)===time && (row==null || point.sourceRowNo==null || row===point.sourceRowNo));
  return readRiskIndex(match?.riskIndex);
});

watch([()=>props.points,target,()=>props.at],()=>{
  const exact=props.points.findIndex(point=>traceTime(point.sampleTime)===traceTime(props.at));
  selected.value=exact>=0 ? exact : closestSourcePoint(props.points,target.value);
},{immediate:true});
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
const marker=(xAxis:number,name:string,color:string,type:'solid'|'dashed',label:boolean)=>({
  name,xAxis,lineStyle:{color,type,width:1.25},label:{show:label,formatter:name,color,fontSize:10,position:'insideEndTop' as const},
});
const option=computed<EChartsOption>(()=>{
  const {min,max}=range.value;
  const alarm=parseSourceDateMs(props.start);
  const comparison=props.comparison;
  const evidenceChannel=primaryChannels(comparison,'')[0];
  const lineColor='var(--portal-rule)', textColor='var(--portal-muted)';
  const plotSpace=Math.max(90,plotHeight.value-26);
  const riskHeight=Math.min(125,Math.max(92,Math.round(plotSpace*.27)));
  const rawHeight=Math.max(30,(plotSpace-riskHeight)/2);
  const heights=[rawHeight,rawHeight,riskHeight];
  const positions=[0,rawHeight,2*rawHeight];
  const right=Math.max(...laneChannels.value.map(lane=>lane.length))>2 ? 90 : 49;
  const yAxis:YAXisComponentOption[]=[];
  const series:LineSeriesOption[]=[];

  laneChannels.value.forEach((lane,laneIndex)=>{
    const axisStart=yAxis.length;
    if (!lane.length) yAxis.push({type:'value',gridIndex:laneIndex,show:false});
    lane.forEach((channel,index)=>{
      const risk=channel.key==='riskIndex';
      yAxis.push({type:'value',gridIndex:laneIndex,scale:!risk,position:index?'right':'left',offset:index>1 ? (index-1)*43 : 0,
        ...(risk ? {min:0,max:100,interval:50} : {splitNumber:2}),
        axisLine:{show:true,lineStyle:{color:lineColor}},axisTick:{show:false},
        axisLabel:{color:channel.color,formatter:formatScale,margin:5},splitLine:{show:index===0,lineStyle:{color:lineColor}}});
      let last=NaN;
      const data:Array<[number,number|null]>=[];
      for (const point of risk ? props.riskPoints : props.points) {
        const at=parseSourceDateMs(point.sampleTime);
        if (at===null || at<min || at>max) continue;
        if (at-last>30_000) data.push([last+1,null]);
        const value=risk ? readRiskIndex(point.riskIndex) : point[channel.key];
        data.push([at,typeof value==='number' && Number.isFinite(value) ? value : null]);
        last=at;
      }
      const marks:NonNullable<LineSeriesOption['markLine']>['data']=[];
      if (index===0) {
        if (alarm!==null && alarm>=min && alarm<=max && alarm!==target.value) marks.push(marker(alarm,'报警起点','#a06b26','dashed',false));
        marks.push(marker(target.value,alarm===target.value ? '报警起点' : '定位时间','#5479dc','dashed',false));
        if (sampleTime.value!==null && sampleTime.value!==target.value) marks.push(marker(sampleTime.value,'选中测点','#2853cc','solid',false));
      }
      const shades:NonNullable<LineSeriesOption['markArea']>['data']=[];
      if (channel.key===evidenceChannel && comparison) {
        if (comparison.referenceStatistic==='detection_threshold' && comparison.unit===channel.unit && Number.isFinite(comparison.referenceValue))
          marks.push({name:'检测阈值',yAxis:comparison.referenceValue!,lineStyle:{color:'#a06b26',type:'dashed'},label:{show:true,formatter:'阈值 '+format(comparison.referenceValue),color:'#a06b26',position:'insideEndTop'}});
        const windows=[['参考窗口',comparison.referenceWindowStart,comparison.referenceWindowEnd,'rgba(160,107,38,.12)'],
          ['观测窗口',comparison.observedWindowStart,comparison.observedWindowEnd,'rgba(40,83,204,.10)']];
        for (const [name,start,end,color] of windows) {
          const left=parseSourceDateMs(start), right=parseSourceDateMs(end);
          if (left!==null && right!==null && left<right && right>min && left<max) shades.push([
            {name,xAxis:Math.max(min,left),itemStyle:{color}}, {xAxis:Math.min(max,right)},
          ]);
        }
      }
      series.push({name:channel.label,type:'line',xAxisIndex:laneIndex,yAxisIndex:axisStart+index,data,connectNulls:false,
        showSymbol:data.filter(([,value])=>value!==null).length<12,symbol:'circle',symbolSize:4,itemStyle:{color:channel.color},lineStyle:{width:risk ? 2 : 1.4},
        markLine:{animation:false,silent:true,symbol:'none',data:marks},markArea:{silent:true,label:{show:false},data:shades}});
    });
  });

  return {
    animation:false,
    title:laneChannels.value.map((lane,index)=>{
      const risk=index===2;
      const seriesLabels=lane.map((channel,seriesIndex)=>{
        const value=risk ? sampleRisk.value : sample.value?.[channel.key];
        return `  {series${seriesIndex}|${channel.label} ${selectedValue(value,channel.unit)}}`;
      }).join('');
      return {text:risk ? seriesLabels.trimStart()+(props.riskPoints.some(point=>readRiskIndex(point.riskIndex)!==null) ? '' : '  暂无存档值')
        : `${index===0 ? '上泳道' : '下泳道'}${seriesLabels || '  请选择参数'}`,
      left:2,top:positions[index]+2,padding:0,textStyle:{color:textColor,fontSize:11,fontWeight:600,
        rich:Object.fromEntries(lane.map((channel,i)=>[`series${i}`,{color:channel.color,fontSize:11,fontWeight:600}]))}};
    }),
    grid:heights.map((height,index)=>({left:48,right,top:positions[index]+19,height:Math.max(1,height-26)})),
    xAxis:heights.map((_,index)=>({type:'value',gridIndex:index,min,max,splitNumber:5,
      axisLine:{onZero:false,lineStyle:{color:lineColor}},axisTick:{show:false},splitLine:{show:true,lineStyle:{color:lineColor}},
      axisLabel:{show:index===2,formatter:(value:number)=>formatSourceTime(value),color:textColor,hideOverlap:true}})),
    yAxis,series,
  };
});
</script>

<template>
  <div class="event-source-chart">
    <div class="event-chart-controls">
      <label v-for="(selection,index) in selections" :key="index">
        <span>{{ index===0 ? '上泳道参数' : '下泳道参数' }}</span>
        <ElSelect v-model="selection.value" size="small" multiple :multiple-limit="3" :aria-label="index===0 ? '上泳道参数' : '下泳道参数'">
          <ElOption v-for="channel in rawChannels" :key="channel.key" :value="channel.key" :label="channel.label" />
        </ElSelect>
      </label>
    </div>
    <div ref="plot" class="event-chart-plot">
      <Chart :option="option" label="两个测点泳道与底部溢流风险指数曲线" interactive @plot-click="seek" />
    </div>
    <section v-if="sample" class="event-source-sample" aria-label="选中测点" @keydown.left.prevent="move(-1)" @keydown.right.prevent="move(1)">
      <header>
        <div class="event-sample-identity"><strong>{{ persisted ? '选中存档帧' : '选中测点' }}</strong><time :datetime="sample.sampleTime">{{ traceTime(sample.sampleTime) }}</time>
          <span v-if="sample.sourceRowNo!=null" class="page-note">源行号 {{ sample.sourceRowNo }}</span></div>
        <div class="actions"><ElButton size="small" :disabled="selected<1" @click="move(-1)">上一测点</ElButton><ElButton size="small" :disabled="selected>=points.length-1" @click="move(1)">下一测点</ElButton></div>
      </header>
    </section>
  </div>
</template>
