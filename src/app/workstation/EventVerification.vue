<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { ElButton, ElOption, ElSelect } from 'element-plus';
import { fetchWarningEventSourceWindow, fetchWarningEventTrend, warningRequestMessage,
  type WarningEventReviewDetail, type WarningEventSourceWindow, type WarningEventTrendPoint } from '../api/warningsApi';
import { parseSourceDateMs, toSourceDateTimeOffset } from '../lib/sourceTime';
import EventSourceChart from './EventSourceChart.vue';
import { eventHistory, evidenceChange, evidenceReason, fieldReason, traceTime } from './eventVerification';
import { format, signed } from './model';
import { fieldParameter } from './eventPresentation';

const props=defineProps<{ detail:WarningEventReviewDetail; active:boolean; locateStart:number; refreshKey:number }>();
const evidenceIndex=ref(0), radius=ref(3), retry=ref(0);
const topChannels=ref<Array<keyof WarningEventTrendPoint>>(['standpipePressure','casingPressure']);
const bottomChannels=ref<Array<keyof WarningEventTrendPoint>>(['inletFlow','outletFlow','pitVolume']);
const compactPanel=ref<'curve'|'evidence'>('curve');
const target=ref(''), selectionLabel=ref(''), activeNodeTime=ref('');
const source=shallowRef<WarningEventSourceWindow>();
const archive=shallowRef<WarningEventTrendPoint[]>([]);
const busy=ref(false), error=ref(''), archiveError=ref('');
const event=computed(()=>props.detail.event);
const descriptionTime=computed(()=>props.detail.descriptionSampleTime || '');
const history=computed(()=>eventHistory(props.detail));
const lifecycle=computed(()=>history.value.timeline);
const activeNode=computed(()=>lifecycle.value.find(row=>row.time===activeNodeTime.value));
const evidence=computed(()=>activeNodeTime.value ? activeNode.value?.comparisons || [] : props.detail.evidenceComparisons || []);
const selectedEvidence=computed(()=>evidence.value[evidenceIndex.value]);
const reason=computed(()=>evidenceReason(selectedEvidence.value) || activeNode.value?.notes.join(' ') || fieldReason(event.value.reason || event.value.physicalDescription, '该记录没有保存可核对的报警参数和数值。'));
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
function locateTimeline(row:typeof history.value.opening) {
  activeNodeTime.value=row.time;
  evidenceIndex.value=0;
  locate(row.time,row.label);
  compactPanel.value='curve';
}
function locateEvidence(index:number) {
  evidenceIndex.value=index;
  locate(evidence.value[index]?.observationTime,'证据观测');
}
function locateDecision() {
  activeNodeTime.value='';
  evidenceIndex.value=0;
  locate(descriptionTime.value || event.value.startTime,descriptionTime.value ? '后续报警记录' : '事件起点');
}
function locateOpening() {
  locateTimeline(history.value.opening);
}
function locatePeak() {
  const peak=lifecycle.value.find(row=>row.kind==='peak');
  if (peak) locateTimeline(peak);
}
function reading(value:number | undefined | null,unit:string) {
  return value==null || !Number.isFinite(value) ? '—' : `${format(value)}${unit ? ' '+unit : ''}`;
}
function change(value:number | undefined | null,unit:string) {
  return value==null || !Number.isFinite(value) ? '—' : `${signed(value)}${unit ? ' '+(unit==='%' ? '个百分点' : unit) : ''}`;
}
const windowLabel=(start:string,end:string)=>`${traceTime(start)} 至 ${traceTime(end)}`;
watch(()=>event.value.eventId,()=>{
  evidenceIndex.value=0;
  radius.value=3;
  compactPanel.value='curve';
  target.value='';selectionLabel.value='';
  locateOpening();
},{immediate:true});
watch(()=>props.locateStart,locateOpening);
watch([()=>props.active,()=>event.value.eventId,target,radius,retry,()=>props.refreshKey],async ([active,id,at,minutes],_,cleanup)=>{
  const atMs=parseSourceDateMs(at);
  if (!active || atMs===null) return;
  const controller=new AbortController();cleanup(()=>controller.abort());
  busy.value=true;error.value='';archiveError.value='';source.value=undefined;archive.value=[];
  const until=toSourceDateTimeOffset(new Date(atMs+minutes*60_000).toISOString())!;
  const since=atMs-minutes*60_000;
  const [raw,stored]=await Promise.allSettled([
    fetchWarningEventSourceWindow(id,toSourceDateTimeOffset(at) || at,minutes,controller.signal),
    fetchWarningEventTrend(id,controller.signal,undefined,{sampleTime:until,frameId:Number.MAX_SAFE_INTEGER}),
  ]);
  if (controller.signal.aborted) return;
  if (raw.status==='fulfilled' && raw.value.eventId===id) source.value=raw.value;
  else error.value=raw.status==='rejected' ? warningRequestMessage(raw.reason,'原始测点读取失败，请重试。') : '测点与当前事件不匹配。';
  if (stored.status==='fulfilled' && stored.value.eventId===id)
    archive.value=(stored.value.trend || []).filter(point=>(parseSourceDateMs(point.sampleTime) ?? -Infinity)>=since);
  else archiveError.value=stored.status==='rejected' ? warningRequestMessage(stored.reason,'事件存档风险曲线读取失败。') : '存档测点与当前事件不匹配。';
  busy.value=false;
},{immediate:true});
</script>

<template>
  <div class="event-verification-grid" :data-panel="compactPanel">
    <div class="event-compact-switch" aria-label="事件验证面板">
      <ElButton size="small" :type="compactPanel==='curve' ? 'primary' : 'default'" :aria-pressed="compactPanel==='curve'" @click="compactPanel='curve'">测点与风险曲线</ElButton>
      <ElButton size="small" :type="compactPanel==='evidence' ? 'primary' : 'default'" :aria-pressed="compactPanel==='evidence'" @click="compactPanel='evidence'">报警分析与事件发展</ElButton>
    </div>
    <section class="data-block event-curve-card" aria-labelledby="event-curve-title" :aria-busy="busy">
      <header class="event-card-head"><div><h2 id="event-curve-title">测点与风险曲线</h2><p class="page-note">{{ selectionLabel }} <time :datetime="target">{{ traceTime(target) }}</time> · CST</p></div>
        <div class="event-curve-tools"><ElButton size="small" @click="locateOpening">事件起点</ElButton>
          <ElButton v-if="history.peakTime && history.peakTime!==event.startTime" size="small" @click="locatePeak">最高等级</ElButton>
          <ElButton v-if="descriptionTime && descriptionTime!==event.startTime" size="small" @click="locateDecision">后续报警记录</ElButton>
          <ElSelect v-model="radius" size="small" aria-label="以定位时间为中心的曲线窗口"><ElOption v-for="value in [1,3,6]" :key="value" :value="value" :label="'前后各 '+value+' 分钟'" /></ElSelect></div>
      </header>
      <div v-if="busy" class="event-curve-message" role="status">正在读取录井测点…</div>
      <div v-else class="event-curve-body">
        <div v-if="error || archiveError" class="event-curve-warning" role="alert"><p class="page-error">{{ error || archiveError }}</p><ElButton size="small" @click="retry++">重新读取</ElButton></div>
        <p v-if="fallbackReason" class="event-source-note page-note" role="status">{{ fallbackReason }}{{ archive.length ? '以下显示已保存的检测帧。' : '' }}</p>
        <p v-if="source?.truncated" class="event-source-note page-note">此窗口测点较密，已保留定位时间两侧各最多 2,000 个测点。可缩短时间窗逐点核对。</p>
        <EventSourceChart v-if="points.length" v-model:top-channels="topChannels" v-model:bottom-channels="bottomChannels" :points="points" :risk-points="archive" :at="target" :start="event.startTime" :radius="radius"
          :comparison="selectedEvidence" :frame="detail.latestFrame" :persisted="!source?.points.length" />
        <div v-else-if="!error && !archiveError" class="event-curve-message" role="status">此时间窗无可用曲线。可选择右侧其他证据时间核查。</div>
      </div>
    </section>
    <aside class="event-verification-side" aria-label="报警分析与事件发展">
      <section class="data-block event-reason-card" aria-labelledby="event-reason-title">
        <header class="event-card-head"><h2 id="event-reason-title">报警分析</h2></header>
        <div class="event-reason-body" tabindex="0">
        <p v-if="activeNodeTime || descriptionTime" class="page-note"><time :datetime="activeNodeTime || descriptionTime">{{ traceTime(activeNodeTime || descriptionTime) }}</time> · {{ activeNode?.label || '报警记录' }}</p>
        <p v-if="reason" class="event-recorded-reason">{{ reason }}</p>
        <p v-else class="page-note event-source-note">旧记录未保存具体报警理由。</p>
        <div v-if="evidence.length" class="event-evidence-list">
          <ElSelect v-if="evidence.length>1" :model-value="evidenceIndex" size="small" class="event-evidence-select" aria-label="选择观测证据" @change="locateEvidence">
            <ElOption v-for="(item,i) in evidence" :key="i" :value="i" :label="fieldParameter(item.parameter,item.channel)"/>
          </ElSelect>
          <article v-if="selectedEvidence" class="event-evidence-detail">
            <h3>{{ fieldParameter(selectedEvidence.parameter,selectedEvidence.channel) }}</h3>
            <button v-if="selectedEvidence.observationTime" class="event-time-link" type="button" @click="locateEvidence(evidenceIndex)">{{ traceTime(selectedEvidence.observationTime) }}</button>
            <span v-if="selectedEvidence.retained" class="event-retained">较早测得</span>
            <dl class="event-comparison-values"><div><dt>参考值</dt><dd>{{ reading(selectedEvidence.referenceValue,selectedEvidence.unit) }}</dd></div>
              <div><dt>{{ selectedEvidence.observedStatistic==='median' ? '当前段代表值' : '实测值' }}</dt><dd>{{ reading(selectedEvidence.observedValue,selectedEvidence.unit) }}</dd></div>
              <div><dt>与参考值之差</dt><dd>{{ change(evidenceChange(selectedEvidence),selectedEvidence.unit) }}</dd></div></dl>
            <dl v-if="selectedEvidence.referenceWindowStart || selectedEvidence.observedWindowStart" class="event-window-values">
              <div v-if="selectedEvidence.referenceWindowStart"><dt>参考窗口</dt><dd><button class="event-time-link" type="button" @click="locate(selectedEvidence.referenceWindowStart,'参考窗口起点')">{{ windowLabel(selectedEvidence.referenceWindowStart,selectedEvidence.referenceWindowEnd) }}</button></dd></div>
              <div v-if="selectedEvidence.observedWindowStart"><dt>观测窗口</dt><dd><button class="event-time-link" type="button" @click="locate(selectedEvidence.observedWindowStart,'观测窗口起点')">{{ windowLabel(selectedEvidence.observedWindowStart,selectedEvidence.observedWindowEnd) }}</button></dd></div></dl>
          </article>
        </div>
        </div>
      </section>
      <section class="data-block event-timeline-card" aria-labelledby="event-timeline-title">
        <header class="event-card-head"><h2 id="event-timeline-title">事件发展</h2><span class="page-note">CST</span></header>
        <ol v-if="lifecycle.length" class="event-verification-timeline">
          <li v-for="row in lifecycle" :key="row.kind+row.time" :data-kind="row.kind">
            <button type="button" :aria-current="activeNodeTime===row.time ? 'time' : undefined" @click="locateTimeline(row)">
              <time :datetime="row.time">{{ traceTime(row.time) }}</time><strong>{{ row.label }}</strong>
              <span v-for="(note,index) in row.notes" :key="index">{{ note }}</span>
            </button>
          </li>
        </ol>
        <p v-else class="page-note event-source-note">该事件没有可定位的记录时间。</p>
      </section>
    </aside>
  </div>
</template>
