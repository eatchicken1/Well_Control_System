<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { ElButton, ElOption, ElSelect } from 'element-plus';
import { fetchWarningEventSourceWindow, fetchWarningEventTrend, warningRequestMessage,
  type WarningEventReviewDetail, type WarningEventSourceWindow, type WarningEventTrendPoint } from '../api/warningsApi';
import { parseSourceDateMs, toSourceDateTimeOffset } from '../lib/sourceTime';
import { outletParameterText } from '../lib/telemetryContract';
import EventSourceChart from './EventSourceChart.vue';
import { traceTime } from './eventVerification';
import { format, signed, statistics } from './model';

const props=defineProps<{ detail:WarningEventReviewDetail; active:boolean; locateStart:number; refreshKey:number }>();
const evidenceIndex=ref(0), radius=ref(3), retry=ref(0);
const compactPanel=ref<'curve'|'evidence'>('curve');
const timelineBody=ref<HTMLElement>();
const timelinePage=ref(1), timelineSize=ref(4);
const target=ref(''), selectionLabel=ref('');
const source=shallowRef<WarningEventSourceWindow>();
const archive=shallowRef<WarningEventTrendPoint[]>([]);
const busy=ref(false), error=ref(''), archiveError=ref('');
const event=computed(()=>props.detail.event);
const evidence=computed(()=>props.detail.evidenceComparisons || []);
const selectedEvidence=computed(()=>evidence.value[evidenceIndex.value]);
const descriptionTime=computed(()=>props.detail.descriptionSampleTime || '');
const reason=computed(()=>outletParameterText(event.value.reason || event.value.physicalDescription || ''));
const mapStatus:Record<string,string>={open:'告警',watch:'观察',hold:'待复核',recovery:'恢复观察',resolved:'已结束',closedunresolved:'未解决关闭'};
const lifecycle=computed(()=>{
  const rows=[{time:event.value.startTime,label:'事件起点',kind:'start',note:'',evidenceIndex:-1}];
  for (const log of props.detail.lifecycle) rows.push({time:log.sampleTime,label:`L${log.publicLevel} · ${mapStatus[log.eventState?.toLowerCase()] || '状态更新'}`,kind:'state',note:outletParameterText(log.reason || ''),evidenceIndex:-1});
  if (descriptionTime.value) rows.push({time:descriptionTime.value,label:'报警说明记录',kind:'state',note:'',evidenceIndex:-1});
  evidence.value.forEach((item,index)=>rows.push({time:item.observationTime,label:'证据观测',kind:'evidence',note:outletParameterText(item.parameter),evidenceIndex:index}));
  if (event.value.endTime) rows.push({time:event.value.endTime,label:'事件结束',kind:'state',note:'',evidenceIndex:-1});
  return rows.filter(row=>parseSourceDateMs(row.time)!==null).sort((a,b)=>traceTime(a.time).localeCompare(traceTime(b.time)));
});
const timelinePages=computed(()=>Math.max(1,Math.ceil(lifecycle.value.length/timelineSize.value)));
const timelineStart=computed(()=>(timelinePage.value-1)*timelineSize.value);
const timelineRows=computed(()=>lifecycle.value.slice(timelineStart.value,timelineStart.value+timelineSize.value));
watch(timelineBody,(element,_,cleanup)=>{
  if (!element) return;
  const measure=()=>{
    if (element.clientHeight) timelineSize.value=Math.max(1,Math.floor(element.clientHeight/38));
  };
  const observer=new ResizeObserver(measure);
  observer.observe(element);measure();
  cleanup(()=>observer.disconnect());
});
watch(timelinePages,pages=>{timelinePage.value=Math.min(timelinePage.value,pages)});
const sourceStatusLabels:Record<WarningEventSourceWindow['status'],string>={
  ok:'',empty:'该时间窗暂无原始录井测点。',source_unavailable:'该事件的原始数据表已不可用或旧记录缺少来源。',outside_event:'该时间超出本事件的可追溯范围。',
};
const fallbackReason=computed(()=>source.value ? sourceStatusLabels[source.value.status] : '');
const points=computed(()=>{
  const raw=source.value?.points || [];
  if (!raw.length) return archive.value;
  if (!archive.value.length) return raw;
  const pressureByRow=new Map(archive.value.filter(point=>point.sourceRowNo!=null && point.comparedPressureMpa!=null)
    .map(point=>[`${traceTime(point.sampleTime)}|${point.sourceRowNo}`,point.comparedPressureMpa]));
  return raw.map(point=>({...point,comparedPressureMpa:pressureByRow.get(`${traceTime(point.sampleTime)}|${point.sourceRowNo}`)}));
});

function locate(time:string | undefined,label:string) {
  if (parseSourceDateMs(time)===null) return;
  target.value=time!;
  selectionLabel.value=label;
}
function locateTimeline(row:typeof lifecycle.value[number]) {
  if (row.evidenceIndex>=0) locateEvidence(row.evidenceIndex);
  else locate(row.time,row.label);
  compactPanel.value='curve';
}
function locateEvidence(index:number) {
  evidenceIndex.value=index;
  locate(evidence.value[index]?.observationTime,'证据观测');
}
function locateDecision() {
  locate(descriptionTime.value || event.value.startTime,descriptionTime.value ? '报警说明记录' : '事件起点');
}
function reading(value:number | undefined | null,unit:string) {
  return value==null || !Number.isFinite(value) ? '—' : `${format(value)}${unit ? ' '+unit : ''}`;
}
function change(value:number | undefined | null,unit:string) {
  return value==null || !Number.isFinite(value) ? '—' : `${signed(value)}${unit ? ' '+(unit==='%' ? '个百分点' : unit) : ''}`;
}
const windowLabel=(start:string,end:string)=>`${traceTime(start)} 至 ${traceTime(end)}`;
function sourceIso(ms:number) { return new Date(ms).toISOString().slice(0,-1); }

watch(()=>event.value.eventId,()=>{
  evidenceIndex.value=0;
  radius.value=3;
  compactPanel.value='curve';timelinePage.value=1;
  target.value='';selectionLabel.value='';
  if (evidence.value[0]?.observationTime) locateEvidence(0);
  else locate(event.value.startTime,'事件起点');
},{immediate:true});
watch(()=>props.locateStart,()=>{
  compactPanel.value='curve';locate(event.value.startTime,'事件起点');
});
watch([()=>props.active,()=>event.value.eventId,target,radius,retry,()=>selectedEvidence.value?.quantity==='standpipe_plus_aligned_casing',()=>props.refreshKey],async ([active,id,at,minutes,_retry,needsPressure],_,cleanup)=>{
  const atMs=parseSourceDateMs(at);
  if (!active || atMs===null) return;
  const controller=new AbortController();cleanup(()=>controller.abort());
  busy.value=true;error.value='';archiveError.value='';source.value=undefined;archive.value=[];
  try {
    const raw=await fetchWarningEventSourceWindow(id,toSourceDateTimeOffset(at) || at,minutes,controller.signal);
    if (controller.signal.aborted) return;
    if (raw.eventId!==id) throw new Error('测点与当前事件不匹配。');
    source.value=raw;
    if (raw.points.length && !needsPressure) return;
    const until=sourceIso(atMs+minutes*60_000);
    const since=atMs-minutes*60_000;
    try {
      const stored=await fetchWarningEventTrend(id,controller.signal,undefined,{sampleTime:until,frameId:Number.MAX_SAFE_INTEGER});
      if (controller.signal.aborted) return;
      if (stored.eventId!==id) throw new Error('存档测点与当前事件不匹配。');
      archive.value=(stored.trend || []).filter(point=>(parseSourceDateMs(point.sampleTime) ?? -Infinity)>=since);
    } catch(cause) {
      if (!controller.signal.aborted) archiveError.value=warningRequestMessage(cause,'事件存档帧读取失败。');
    }
  } catch(cause) {
    if (!controller.signal.aborted) error.value=warningRequestMessage(cause,'原始测点读取失败，请重试。');
  } finally {
    if (!controller.signal.aborted) busy.value=false;
  }
},{immediate:true});
</script>

<template>
  <div class="event-verification-grid" :data-panel="compactPanel">
    <div class="event-compact-switch" aria-label="事件验证面板">
      <ElButton size="small" :type="compactPanel==='curve' ? 'primary' : 'default'" :aria-pressed="compactPanel==='curve'" @click="compactPanel='curve'">原始曲线</ElButton>
      <ElButton size="small" :type="compactPanel==='evidence' ? 'primary' : 'default'" :aria-pressed="compactPanel==='evidence'" @click="compactPanel='evidence'">报警依据与时间线</ElButton>
    </div>
    <section class="data-block event-curve-card" aria-labelledby="event-curve-title" :aria-busy="busy">
      <header class="event-card-head"><div><h2 id="event-curve-title">原始曲线</h2><p class="page-note">{{ selectionLabel }} <time :datetime="target">{{ traceTime(target) }}</time> · CST</p></div>
        <div class="event-curve-tools"><ElButton size="small" @click="locate(event.startTime,'事件起点')">事件起点</ElButton>
          <ElButton v-if="descriptionTime && descriptionTime!==event.startTime" size="small" @click="locateDecision">报警说明记录</ElButton>
          <ElSelect v-model="radius" size="small" aria-label="以定位时间为中心的曲线窗口"><ElOption v-for="value in [1,3,6]" :key="value" :value="value" :label="'前后各 '+value+' 分钟'" /></ElSelect></div>
      </header>
      <div v-if="busy" class="event-curve-message" role="status">正在读取录井测点…</div>
      <div v-else class="event-curve-body">
        <div v-if="error || archiveError" class="event-curve-warning" role="alert"><p class="page-error">{{ error || archiveError }}</p><ElButton size="small" @click="retry++">重新读取</ElButton></div>
        <p v-if="fallbackReason" class="event-source-note page-note" role="status">{{ fallbackReason }}{{ archive.length ? '以下显示已保存的检测帧。' : '' }}</p>
        <p v-if="source?.truncated" class="event-source-note page-note">此窗口测点较密，已保留定位时间两侧各最多 2,000 个测点。可缩短时间窗逐点核对。</p>
        <EventSourceChart v-if="points.length" :points="points" :at="target" :start="event.startTime" :radius="radius" :event-text="event.eventTitle || event.primaryParameter"
          :comparison="selectedEvidence" :frame="detail.latestFrame" :source-table="source?.points.length ? source?.sourceTable : undefined" :persisted="!source?.points.length" />
        <div v-else-if="!error && !archiveError" class="event-curve-message" role="status">此时间窗无可用曲线。可选择右侧其他证据时间核查。</div>
      </div>
    </section>
    <aside class="event-verification-side" aria-label="报警依据与事件时间线">
      <section class="data-block event-reason-card" aria-labelledby="event-reason-title">
        <header class="event-card-head"><h2 id="event-reason-title">报警依据</h2></header>
        <div class="event-reason-body" tabindex="0">
        <p v-if="reason" class="event-recorded-reason">{{ reason }}</p>
        <p v-else class="page-note event-source-note">旧记录未保存具体报警理由。</p>
        <div v-if="evidence.length" class="event-evidence-list">
          <ElSelect v-if="evidence.length>1" :model-value="evidenceIndex" size="small" class="event-evidence-select" aria-label="选择观测证据" @change="locateEvidence">
            <ElOption v-for="(item,i) in evidence" :key="i" :value="i" :label="outletParameterText(item.parameter)"/>
          </ElSelect>
          <article v-if="selectedEvidence" class="event-evidence-detail">
            <h3>{{ outletParameterText(selectedEvidence.parameter) }}</h3>
            <button v-if="selectedEvidence.observationTime" class="event-time-link" type="button" @click="locateEvidence(evidenceIndex)">{{ traceTime(selectedEvidence.observationTime) }}</button>
            <span v-if="selectedEvidence.retained" class="event-retained">沿用的观测</span>
            <dl class="event-comparison-values"><div><dt>{{ statistics[selectedEvidence.referenceStatistic] || '参考值' }}</dt><dd>{{ reading(selectedEvidence.referenceValue,selectedEvidence.unit) }}</dd></div>
              <div><dt>{{ selectedEvidence.observedStatistic==='median' ? '观测中位数' : '观测值' }}</dt><dd>{{ reading(selectedEvidence.observedValue,selectedEvidence.unit) }}</dd></div>
              <div><dt>变化</dt><dd>{{ change(selectedEvidence.change,selectedEvidence.unit) }}</dd></div></dl>
            <dl v-if="selectedEvidence.referenceWindowStart || selectedEvidence.observedWindowStart" class="event-window-values">
              <div v-if="selectedEvidence.referenceWindowStart"><dt>参考窗口</dt><dd><button class="event-time-link" type="button" @click="locate(selectedEvidence.referenceWindowStart,'参考窗口起点')">{{ windowLabel(selectedEvidence.referenceWindowStart,selectedEvidence.referenceWindowEnd) }}</button></dd></div>
              <div v-if="selectedEvidence.observedWindowStart"><dt>观测窗口</dt><dd><button class="event-time-link" type="button" @click="locate(selectedEvidence.observedWindowStart,'观测窗口起点')">{{ windowLabel(selectedEvidence.observedWindowStart,selectedEvidence.observedWindowEnd) }}</button></dd></div></dl>
          </article>
        </div>
        <p v-else class="page-note event-source-note">该事件没有可追溯的结构化观测对照。</p>
        </div>
      </section>
      <section class="data-block event-timeline-card" aria-labelledby="event-timeline-title">
        <header class="event-card-head"><h2 id="event-timeline-title">事件时间线</h2><span class="page-note">CST</span></header>
        <ol v-if="lifecycle.length" ref="timelineBody" class="event-verification-timeline"><li v-for="(row,i) in timelineRows" :key="timelineStart+i" :data-kind="row.kind">
          <button type="button" :aria-current="target===row.time && selectionLabel===row.label ? 'time' : undefined" :title="row.note || undefined" @click="locateTimeline(row)">
            <time :datetime="row.time">{{ traceTime(row.time) }}</time><strong>{{ row.label }}</strong><span v-if="row.note">{{ row.note }}</span></button>
        </li></ol>
        <p v-if="!lifecycle.length" class="page-note event-source-note">该事件没有可定位的记录时间。</p>
        <footer v-if="lifecycle.length" class="event-timeline-footer" aria-label="时间线分页">
          <span>{{ timelineStart+1 }}–{{ Math.min(lifecycle.length,timelineStart+timelineSize) }} / {{ lifecycle.length }} 条</span>
          <div v-if="timelinePages>1" class="actions"><ElButton size="small" :disabled="timelinePage===1" @click="timelinePage--">上一页</ElButton><ElButton size="small" :disabled="timelinePage===timelinePages" @click="timelinePage++">下一页</ElButton></div>
        </footer>
      </section>
    </aside>
  </div>
</template>
