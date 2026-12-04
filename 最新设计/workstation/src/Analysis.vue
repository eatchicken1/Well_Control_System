<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { Aim, ArrowRight, DataLine } from '@element-plus/icons-vue';
import AnalysisTrend from './AnalysisTrend.vue';
import { VideoPause, VideoPlay } from '@element-plus/icons-vue';
import WellSection from './WellSection.vue';
import { interpretations, observationsAt, pairText, poolRate } from './engineering';
import { baseline, changeText, clock, evidenceChannels, format, nearest, records, residual, risk, signed, type EventRecord, type Frame, type Palette, type Signal } from './model';
import { workstationHref } from './workstationRoute';

const props = defineProps<{ frame: Frame; theme: Palette; wellId: string; event?: EventRecord }>();
const emit = defineEmits<{ pick: [row: Frame] }>();
const entry = props.frame;
const entryEvent = props.event;
const last = Math.min(records.at(-1)!.at, entry.at + 45_000);
const first = Math.max(records[0].at, Math.min(entry.at - 195_000, last - 240_000));
const windowRows = records.filter(row => row.at >= first && row.at <= last);
const channel = ref<'spp'|'poolRaw'>('spp');
const detail = ref<'review'|'mechanisms'>('review');
const running = ref(false);
let timer: number | undefined;
function stop() {
  window.clearInterval(timer);
  running.value = false;
}
function seek(at: number) {
  stop();
  emit('pick', nearest(at, windowRows));
}
function play() {
  if (running.value) return stop();
  const end = windowRows.at(-1)!.at;
  const origin = props.frame.at >= end ? windowRows[0].at : props.frame.at;
  const wall = performance.now();
  running.value = true;
  timer = window.setInterval(() => {
    const target = Math.min(end, origin + (performance.now()-wall)*5);
    const row = windowRows.findLast(row => row.at <= target) ?? windowRows[0];
    if (row !== props.frame) emit('pick',row);
    if (target >= end) stop();
  },100);
}
function step(event:KeyboardEvent) {
  const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (!delta) return;
  event.preventDefault();
  seek(windowRows[Math.max(0,Math.min(windowRows.length-1,windowRows.indexOf(props.frame)+delta))].at);
}
onBeforeUnmount(stop);
const reference = computed(() => baseline(props.frame));
const innovation = computed(() => residual(props.frame));
const comparisons = computed(() => observationsAt(props.frame, props.event));
const pressureEvidence = computed(() => comparisons.value.find(item => item.channel === 'standpipe_pressure'));
const poolEvidence = computed(() => comparisons.value.find(item => item.channel === 'operation_pit_anchor')
  ?? comparisons.value.find(item => evidenceChannels[item.channel] === 'poolRaw'));
const poolRelative = computed(() => {
  const item = poolEvidence.value;
  return item && item.referenceValue > 0 ? item.change * 100 / item.referenceValue : null;
});
const volumeRate = computed(() => poolRate(props.frame));
const hasReferenceHistory = computed(() => windowRows.some(row => baseline(row) != null));
const hasEvent = computed(() => (props.frame.eventState !== 'Normal' && props.frame.eventState !== 'Resolved' && !!props.frame.eventId) || comparisons.value.length > 0);
const selectedStatus = computed(() => props.frame.event.status || (hasEvent.value ? '待复核' : '无关联异常'));
const candidateId = ref('influx');
const mechanisms = computed(() => interpretations(props.frame, comparisons.value));
const candidate = computed(() => mechanisms.value.find(item => item.id === candidateId.value) ?? mechanisms.value[0]);
const rows = computed(() => [
  { label:'压力', key:'spp', item:pressureEvidence.value,
    value:pressureEvidence.value ? changeText(pressureEvidence.value) : format(props.frame.values.spp) + ' MPa',
    note:pressureEvidence.value ? '窗口对照 ' + pairText(pressureEvidence.value) : '实测 · 无事件对照' },
  { label:'体积', key:'poolRaw', item:poolEvidence.value,
    value:poolEvidence.value ? changeText(poolEvidence.value) : format(props.frame.values.poolRaw) + ' m³',
    note:poolEvidence.value ? (poolEvidence.value.basis === 'operation_anchor' ? '工况锚点 ' : '窗口对照 ') + pairText(poolEvidence.value) : '实测 · 无事件对照' },
  { label:'出口', key:'outletRaw', item:undefined, value:props.frame.values.outletRaw == null ? '—' : `${format(props.frame.values.outletRaw)} %`,
    note:'开度信号，非流量测量' },
  { label:'气测', key:'gas', item:undefined, value:props.frame.values.gas == null ? '—' : format(props.frame.values.gas),
    note:'原始读数，单位待核' },
] as const);
// Keep historical transitions separate from the evidence available at the selected sample.
const eventFrames = entryEvent ? records.filter(row => row.eventId === entryEvent.id && row.at >= Date.parse(entryEvent.start)) : [];
const transitions = eventFrames.flatMap((row,index) => {
  const previous = eventFrames[index-1];
  if (!previous || (row.eventState === previous.eventState && row.level === previous.level)) return [];
  const label = row.eventState !== previous.eventState ? row.event.status : '等级变化';
  return [{ time:row.time, label, level:row.level }];
});
const historyRows = computed(() => {
  const items: {time:string; label:string; value:string; signal?:Signal}[] = [];
  if (!entryEvent || Date.parse(entryEvent.start) > props.frame.at) return items;
  items.push({time:entryEvent.start,label:'事件起始',value:''});
  for (const item of transitions) {
    if (Date.parse(item.time) <= props.frame.at) items.push({time:item.time,label:item.label,value:item.level == null ? '' : 'L'+item.level});
  }
  for (const item of observationsAt(props.frame,entryEvent)) {
    items.push({time:item.observationTime,label:item.parameter,value:changeText(item),signal:evidenceChannels[item.channel]});
  }
  return items.sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
});
function withinWindow(time:string) {
  const at = Date.parse(time);
  return at >= windowRows[0].at && at <= last;
}
function selectHistory(item:{time:string;signal?:Signal}) {
  if (item.signal === 'spp' || item.signal === 'poolRaw') channel.value = item.signal;
  seek(Date.parse(item.time));
}
const monitorUrl = (time = props.frame.time, signal?: Signal, eventWindow = false) => workstationHref('monitoring', {
  wellId: props.wellId, time, eventId: props.event?.id, signal, eventWindow,
});
const markers = [
  {id:'start',label:'事件起点',time:entryEvent?.start},
  {id:'pit',label:'池量证据',time:entry.event.comparisons.find(item=>item.retained && evidenceChannels[item.channel]==='poolRaw')?.observationTime},
  {id:'point',label:'进入选点',time:entry.time},
].filter((item): item is {id:string;label:string;time:string} => !!item.time && Date.parse(item.time)>=windowRows[0].at && Date.parse(item.time)<=windowRows.at(-1)!.at);
const position = (at: number) => 100 * (at-windowRows[0].at) / Math.max(1,windowRows.at(-1)!.at-windowRows[0].at);
const marker = computed(() => ({label:'复核',time:props.frame.time}));
const matchingEvent = computed(() => !props.event || props.event.id === props.frame.eventId);
const support = computed(() => {
  if ((poolEvidence.value?.change ?? 0) > 0 && (pressureEvidence.value?.change ?? 0) < 0) return '同一事件记录到池量上升与立压下降';
  if (pressureEvidence.value) return '立压存在窗口偏移';
  if (poolEvidence.value) return '池量存在事件窗口偏移';
  return '选点暂无可引用的事件对照';
});
</script>

<template>
  <main class="engineering-workspace" aria-label="单井井控工程分析">
    <div class="study-transport">
      <strong>回放</strong>
      <button type="button" class="study-play" :aria-label="running?'暂停复核':'播放复核'" :aria-pressed="running" @click="play"><component :is="running?VideoPause:VideoPlay"/>5×</button>
      <time :datetime="frame.time">{{ clock(frame.time) }}</time>
      <span>{{ clock(windowRows[0].time) }}</span><div class="study-seek"><i :style="{width:position(frame.at)+'%'}"></i><b v-for="m in markers" :key="m.id" :style="{left:position(Date.parse(m.time))+'%'}"></b><em :style="{left:position(frame.at)+'%'}"></em><input type="range" aria-label="复核时间" :aria-valuetext="clock(frame.time)" :min="windowRows[0].at" :max="windowRows.at(-1)!.at" step="1000" :value="frame.at" @input="seek(Number(($event.target as HTMLInputElement).value))" @keydown="step"/></div><span>{{ clock(windowRows.at(-1)!.time) }}</span>
      <div class="study-anchors"><button v-for="item in markers" :key="item.id" type="button" :aria-pressed="frame.time===item.time" @click="seek(Date.parse(item.time))">{{ item.label }}</button></div>
    </div>
    <WellSection :playing="running" :frame="frame" :well-id="wellId" :channel="channel" :samples="windowRows" @channel="channel=$event"/>
    <section class="response-plane engineering-plane" aria-labelledby="response-title">
      <header class="engineering-heading"><h2 id="response-title">水力与体积响应</h2><span>同步时间轴 · CST</span></header>
      <section class="response-section" :data-focused="channel==='spp'" @focusin="channel='spp'" @pointerdown="channel='spp'">
        <header class="signal-heading"><div><h3>立管压力</h3><strong>{{ format(frame.values.spp) }} <small>MPa</small></strong></div>
          <span v-if="hasReferenceHistory" class="ref-key">同工况参考</span></header>
        <AnalysisTrend @seek="seek" :rows="windowRows" :theme="theme" channel="spp" :marker="marker" label="立管实测压力及有效参考，MPa"/>
        <p class="model-state" :data-ready="reference != null"><span v-if="pressureEvidence">事件窗口差 {{ signed(pressureEvidence.change) }} MPa</span>{{ reference == null ? '选点参考不可用' : '选点参考 ' + format(reference) + ' MPa' }}
          <span>{{ reference == null ? '残差不可得' : '残差 ' + signed(innovation) + ' MPa' }}</span></p>
      </section>
      <section class="response-section" :data-focused="channel==='poolRaw'" @focusin="channel='poolRaw'" @pointerdown="channel='poolRaw'">
        <header class="signal-heading"><div><h3>总池体积</h3><strong>{{ format(frame.values.poolRaw) }} <small>m³</small></strong></div></header>
        <AnalysisTrend @seek="seek" :rows="windowRows" :theme="theme" channel="poolRaw" :marker="marker" label="实测总池体积，m³"/>
        <p class="model-state"><span v-if="poolEvidence">{{ poolEvidence.basis === 'operation_anchor' ? '锚点增量' : '对照增量' }} {{ signed(poolEvidence.change) }} m³<span v-if="poolRelative != null">（{{ signed(poolRelative) }}%）</span></span><span>{{ volumeRate ? volumeRate.seconds + ' s 端点速率' : '端点速率' }}</span>
          <b>{{ volumeRate ? signed(volumeRate.value) + ' m³/min' : '当前不可得' }}</b><em v-if="volumeRate?.crossedOperations">跨工况</em></p>
      </section>
    </section>

    <aside class="review-column" aria-label="井控研判与事件复核">
    <section class="judgement-plane engineering-plane" aria-labelledby="judgement-title">
      <header class="engineering-heading"><h2 id="judgement-title">选点研判</h2><span class="grade" :data-grade="frame.level ?? 'unknown'">{{ frame.level == null ? '风险未知' : 'L'+frame.level+' '+risk[frame.level] }}</span></header>
      <div class="decision"><div><h3>{{ selectedStatus }}</h3><span v-if="frame.event.primaryParameter && matchingEvent">{{ frame.event.primaryParameter }}</span></div>
        <span v-if="hasEvent">暂不归因</span></div>
      <div class="evidence-body">
        <h3>事件对照</h3>
        <a v-for="row in rows.slice(0,2)" :key="row.key" class="evidence-link" :href="monitorUrl(row.item?.observationTime,row.key)" :aria-label="'查看'+row.label+'原始曲线'">
          <i :class="row.key"></i><div><strong>{{ row.label === '压力' ? '立管压力' : '总池体积' }}</strong><small>{{ row.note }}</small></div><b>{{ row.value }}</b><Aim aria-hidden="true"/>
        </a>
        <h3 class="qualifier-title">辅助观测</h3>
        <a v-for="row in rows.slice(2)" :key="row.key" class="evidence-link proxy-link" :href="monitorUrl(frame.time,row.key)" :aria-label="'查看'+row.label+'原始曲线'">
          <i></i><div><strong>{{ row.label === '出口' ? '出口开度' : '全烃' }}</strong><small>{{ row.note }}</small></div><b>{{ row.value }}</b><Aim aria-hidden="true"/>
        </a>
        <dl class="judgement-notes">
          <div v-if="pressureEvidence || poolEvidence"><dt>支持信息</dt><dd>{{ support }}</dd></div>
          <div><dt>证据缺口</dt><dd>真实返出流量、气测标定</dd></div>
          <div><dt>现场建议</dt><dd>{{ matchingEvent && hasEvent ? frame.event.suggestedAction || '源记录暂无建议' : '选点暂无事件建议' }}</dd></div>
        </dl>
      </div>
    </section>

    <section class="study-details engineering-plane">
      <div class="study-tabs"><button type="button" :aria-pressed="detail==='review'" @click="detail='review'">事件复盘</button><button type="button" :aria-pressed="detail==='mechanisms'" @click="detail='mechanisms'">竞争解释</button></div>
    <section v-if="detail==='review'" class="review-plane engineering-plane" aria-label="复盘事件时间线">
      <div v-if="entryEvent" class="review-caption"><strong>{{ entryEvent.name }}</strong><span v-if="Date.parse(entryEvent.peakTime) <= frame.at">峰值 {{ clock(entryEvent.peakTime) }}</span></div>
      <ol v-if="historyRows.length" class="review-timeline">
        <li v-for="item in historyRows" :key="item.label+item.time">
          <button v-if="withinWindow(item.time)" type="button" :aria-pressed="item.time===frame.time" @click="selectHistory(item)">
            <time>{{ clock(item.time) }}</time><span>{{ item.label }}</span><b>{{ item.value }}</b></button>
          <a v-else class="historical-point" :href="monitorUrl(item.time,item.signal)" title="在监测页复核该时刻">
            <time>{{ clock(item.time) }}</time><span>{{ item.label }}</span><b>{{ item.value }}</b><ArrowRight/></a>
          <a v-if="withinWindow(item.time)" :href="monitorUrl(item.time,item.signal)" :aria-label="'定位'+item.label+' '+clock(item.time)" title="查看原始曲线"><ArrowRight/></a>
        </li>
      </ol>
      <p v-else class="empty-section">当前选点无关联事件</p>

    </section>
    <section v-else class="mechanisms-plane engineering-plane" aria-labelledby="mechanisms-title">
      <header class="engineering-heading"><h2 id="mechanisms-title">候选机制</h2><span>现场待核</span></header>
      <div class="hypotheses"><button v-for="item in mechanisms" :key="item.id" type="button" :aria-pressed="candidate.id === item.id"
        @click="candidateId = item.id">{{ item.name }}</button></div>
      <dl class="mechanism-detail" :aria-label="candidate.name"><div><dt>支持程度</dt><dd><b>{{ candidate.level }}</b> · {{ candidate.support }}</dd></div>
        <div><dt>相反证据</dt><dd>{{ candidate.against }}</dd></div><div><dt>待补资料</dt><dd>{{ candidate.missing }}</dd></div></dl>
    </section>
    </section>
      <footer class="review-actions"><a :href="monitorUrl()"><DataLine aria-hidden="true"/>查看原始曲线</a><a v-if="event" :href="monitorUrl(event.peakTime,undefined,true)">定位事件时间窗 <ArrowRight aria-hidden="true"/></a></footer>
    </aside>
  </main>
</template>
