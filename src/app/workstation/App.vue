<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';
import { ArrowLeft, Calendar, Clock } from '@element-plus/icons-vue';
import { ElAlert, ElButton, ElCheckbox, ElCheckboxGroup, ElDialog, ElDrawer, ElInputNumber, ElSegmented } from 'element-plus';
import Analysis from './Analysis.vue';
import AnalysisTemplate from './AnalysisTemplate.vue';
import Curves from './Curves.vue';
import EventSummary from './EventSummary.vue';
import Operations from './Operations.vue';
import ReplayStartPicker from './ReplayStartPicker.vue';
import { changes, clock, configurable, createSignals, evidenceChannels, limit, nearest, profiles, risk, sourceAt,
  type Bounds, type EventRecord, type Frame, type Palette, type Signal, type TrackProfile } from './model';
import type { WellboreProfile } from '../api/wellboreProfileApi';
import { sectionProfile } from './runtime';
import { eventFrame, eventTarget } from './eventPresentation';
import { monitoringMinutes, monitoringProfile, rememberMonitoringMinutes, rememberMonitoringProfile } from './monitoringPreferences';

const props = defineProps<{
  page: 'monitoring' | 'analysis'; mode: 'live' | 'replay'; theme: Palette;
  wellId: string; records: Frame[]; events: EventRecord[]; outletUnit: string; trueOutletFlow: boolean; inletUnit: string;
  wellboreProfile: WellboreProfile | null; startTime: string; speed: number; replayRunning: boolean; replayCompleted: boolean;
  canResume: boolean; replayBusy: boolean; minTime?: string; maxTime?: string; liveRunning: boolean; liveBusy: boolean; connection: string;
  canOperate: boolean; modeBlocked: boolean; needsWellSelection: boolean; status: string; requestedTime?: string; requestedEvent?: string; requestedSignal?: string;
  eventWindow?: boolean; archive: boolean; reviewId?: string; loading: boolean;
  setMode: (mode: 'live' | 'replay') => void; setStart: (value: string) => void; setSpeed: (value: number) => void;
  startReplay: () => void; pauseReplay: () => void; resumeReplay: () => void; stopReplay: () => void;
  startLive: () => void; stopLive: () => void; openEvent: (item: EventRecord, time: string, signal?: Signal) => void;
}>();
const signals = computed(() => createSignals(props.outletUnit, props.inletUnit));
const modeOptions = [{ label:'实时', value:'live' }, { label:'历史回放', value:'replay' }];
const analysisPage = computed(() => props.page === 'analysis');
const sharedReplay = computed(() => props.mode === 'replay' && !props.archive);
const showControls = computed(() => !analysisPage.value || sharedReplay.value);
const profile = ref<TrackProfile>(monitoringProfile());
const range = ref(monitoringMinutes());
const pinnedAt = ref<number>();
const chosenId = ref('');
const emphasized = ref<Signal[]>([]);
const included = ref<Signal[]>([...configurable,'wellDepth','bitDepth']);
const bounds = ref<Partial<Record<Signal,Bounds>>>({});
const frozenRows = ref<Frame[]>();
const records = computed(() => frozenRows.value ?? props.records);
const lastFrame = computed(() => records.value.at(-1));
const frame = computed(() => pinnedAt.value == null ? lastFrame.value : nearest(pinnedAt.value,records.value));
const profileData = computed(() => sectionProfile(props.wellboreProfile, frame.value?.values.wellDepth ?? null));
const following = computed(() => pinnedAt.value == null && !frozenRows.value);
const currentEvent = computed(() => props.events.find(event => event.id === (chosenId.value || frame.value?.eventId)));
const workWindow = computed(() => {
  const base = frame.value?.at ?? 0;
  const latest = lastFrame.value?.at ?? base;
  const end = props.eventWindow ? Math.min(latest, base + range.value * 30_000) : pinnedAt.value == null ? latest : Math.min(latest,base + range.value * 20_000);
  const first = records.value[0]?.at ?? end;
  const start = Math.min(end - 1000, Math.max(first,end - range.value * 60_000));
  return { start, end, rows: records.value.filter(row=>row.at>=start && row.at<=end) };
});
const settingsOpen = ref(false);
const operationOpen = ref(false);
const replayPickerOpen = ref(false);
const recentOperations = computed(() => frame.value ? changes(frame.value,records.value).slice(-12).reverse() : []);
const clockNow = () => new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date());
const now = ref(clockNow());
const ticker = window.setInterval(()=>{now.value=clockNow()},1000);
onUnmounted(()=>window.clearInterval(ticker));
function setProfile(value: TrackProfile) {
  profile.value = value;
  emphasized.value = [];
  if (!props.archive) rememberMonitoringProfile(value);
}
function setRange(value: number) {
  range.value = value;
  if (!props.archive) rememberMonitoringMinutes(value);
}
function bringIntoView(keys: Signal[]) {
  if (!keys.length) return;
  if (keys.some(key => !profiles[profile.value].some(group=>group.keys.includes(key)))) {
    profile.value = keys.every(key=>profiles.all.some(group=>group.keys.includes(key))) ? 'all' : 'mechanical';
  }
  included.value = [...new Set([...included.value,...keys])];
  emphasized.value = keys;
}
watch(()=>[props.wellId,props.mode,props.archive,props.requestedTime,props.requestedEvent,props.requestedSignal,props.page] as const,()=>{
  replayPickerOpen.value = false;
  frozenRows.value = undefined;
  pinnedAt.value = props.requestedTime && Number.isFinite(sourceAt(props.requestedTime)) ? sourceAt(props.requestedTime) : undefined;
  chosenId.value = props.requestedEvent || '';
  emphasized.value = [];
  if (props.requestedSignal && Object.hasOwn(signals.value,props.requestedSignal)) bringIntoView([props.requestedSignal as Signal]);
},{immediate:true});
const analysisKey = computed(()=>[props.wellId,props.mode,props.archive,props.requestedTime,props.requestedEvent].join(':'));
function pick(row: Frame) {
  pinnedAt.value=row.at;
  if (!props.archive && chosenId.value !== row.eventId) chosenId.value='';
}
function follow() { pinnedAt.value=undefined; frozenRows.value=undefined; chosenId.value=''; }
function freeze() {
  if (frozenRows.value) return follow();
  frozenRows.value=props.records;
}
function pickEvent(item: EventRecord, time = eventTarget(item)) {
  const row = eventFrame(item,time,records.value);
  chosenId.value=item.id;
  if (!row) return props.openEvent(item,time);
  pick(row);
  chosenId.value=item.id;
  bringIntoView(row.event.comparisons.flatMap(item=>evidenceChannels[item.channel] || []));
}
function focusObservation(key:Signal,time:string) {
  const row=records.value.find(row=>row.at===sourceAt(time));
  if (row) { pick(row); bringIntoView([key]); }
  else if (currentEvent.value) props.openEvent(currentEvent.value,time,key);
}
function href(page:'monitoring'|'analysis', time?:string, signal?:Signal, eventWindow=false) {
  const query = new URLSearchParams({wellId:props.wellId,mode:props.mode});
  if (time) query.set('time',time);
  if (currentEvent.value && (time || props.archive)) query.set('event',currentEvent.value.id);
  if (signal) query.set('signal',signal);
  if (eventWindow) query.set('window','event');
  if (props.archive) {
    query.set('archive','1');
    if (props.requestedEvent) query.set('event',props.requestedEvent);
    if (props.reviewId) query.set('review',props.reviewId);
  }
  return '#'+page+'?'+query;
}
const monitorUrl=(time=frame.value?.time,signal?:Signal,eventWindow=false)=>href('monitoring',time,signal,eventWindow);
const returnToMonitor=computed(()=>sharedReplay.value && following.value ? href('monitoring') : monitorUrl());
function confirmStart(time: string) {
  if (props.replayRunning || props.replayBusy || time === props.startTime) return;
  props.setStart(time);
  follow();
}
function togglePlayback() {
  if (props.replayRunning) props.pauseReplay();
  else if (props.canResume) { follow(); props.resumeReplay(); }
  else if (props.startTime) { follow(); props.startReplay(); }
}
const scale = shallowRef<Signal>();
const scaleOpen = computed({ get: () => scale.value !== undefined, set: open => { if (!open) scale.value = undefined; } });
const lower = ref<number>();
const upper = ref<number>();
const scaleError = ref(false);
function editScale(id: Signal) {
  const [min, max] = bounds.value[id] ?? (workWindow.value.rows.length ? limit(workWindow.value, id) : []);
  lower.value = min;
  upper.value = max;
  scaleError.value = false;
  scale.value = id;
}
function saveScale() {
  if (!scale.value || lower.value == null || upper.value == null || !Number.isFinite(lower.value)
      || !Number.isFinite(upper.value) || lower.value >= upper.value) {
    scaleError.value = true;
    return;
  }
  bounds.value[scale.value] = [lower.value, upper.value];
  scale.value = undefined;
}
function autoScale() {
  if (scale.value) delete bounds.value[scale.value];
  scale.value = undefined;
}
</script>

<template>
  <div class="workstation monitor-shell integrated-workstation">
    <header class="monitor-status" aria-label="单井状态与操作">
      <div class="station-context">
        <h1>{{ analysisPage ? '单井井控分析' : mode==='replay' ? '单井历史回放' : '单井实时监测' }}</h1>
        <div class="well-context"><small>工况</small><strong :title="frame?.operation.detail">{{ frame?.operation.detail || '未知' }}</strong></div>
        <div class="well-context"><small>选点风险</small><b class="grade" :data-grade="frame?.level ?? 'unknown'">{{ frame?.level == null ? '未知' : 'L'+frame.level+' '+risk[frame.level] }}</b></div>
      </div>
      <div class="monitor-mode">
        <a v-if="analysisPage" class="station-link" :href="returnToMonitor"><ArrowLeft/>返回监测</a>
        <ElSegmented :model-value="mode" :options="modeOptions" size="small" aria-label="数据模式" @update:model-value="setMode($event as 'live'|'replay')"/>
      </div>
      <div v-if="showControls" class="station-controls">
        <template v-if="sharedReplay">
          <ElButton class="replay-start-trigger" size="small" :icon="Calendar" :disabled="replayRunning || replayBusy || !canOperate"
            aria-label="选择回放起点" @click="replayPickerOpen=true"><span>起点</span><time>{{ startTime ? startTime.replace('T',' ') : '选择日期时间' }}</time></ElButton>
          <label>倍速 <select :value="speed" :disabled="!canOperate || replayBusy" @change="setSpeed(Number(($event.target as HTMLSelectElement).value))"><option v-for="value in [1,2,5,10]" :key="value" :value="value">{{ value }}×</option></select></label>
          <ElButton size="small" :disabled="!canOperate || replayBusy || (!replayRunning && (modeBlocked || !canResume && !startTime))" @click="togglePlayback">{{ replayRunning ? '暂停回放' : canResume ? '继续回放' : replayCompleted ? '重新回放' : '开始回放' }}</ElButton>
          <ElButton v-if="canResume || replayRunning" size="small" :disabled="!canOperate || replayBusy" @click="stopReplay">结束回放</ElButton>
        </template>
        <template v-else-if="archive"><span>事件回放</span><ElButton size="small" @click="setMode('replay')">选择回放时间</ElButton></template>
        <ElButton v-else size="small" :disabled="!canOperate || !wellId || liveBusy || (!liveRunning && modeBlocked)" @click="liveRunning ? stopLive() : startLive()">{{ liveRunning ? '停止实时监测' : '开始实时监测' }}</ElButton>
      </div>
      <span v-if="mode==='live' && wellId && !needsWellSelection" class="source-state"><i></i>{{ connection }}</span>
      <span v-if="status && !needsWellSelection" class="station-message" role="status" :title="status">{{ status }}</span>
      <div class="station-readouts">
        <div v-if="frame" class="source-time"><small>{{ sharedReplay && following ? '回放 · CST' : '选点 · CST' }}</small><time :datetime="frame.time">{{ clock(frame.time) }}</time></div>
        <div class="station-clock"><small>本机 · CST</small><time>{{ now }}</time></div>
      </div>
    </header>

    <Analysis v-if="analysisPage && frame" :key="analysisKey"
      :frame="frame" :records="records" :event="currentEvent" :theme="theme" :well-id="wellId" :profile="profileData"
      :true-outlet-flow="trueOutletFlow" :outlet-unit="outletUnit" :monitor-url="monitorUrl"
      :archive="archive" :shared-replay="sharedReplay" :replay-running="replayRunning" :following="following" @pick="pick" @follow="follow"/>
    <AnalysisTemplate v-else-if="analysisPage" :monitor-url="returnToMonitor" :loading="loading" :outlet-unit="outletUnit" :status="status" :archive="archive"/>
    <main v-else class="workspace">
      <div id="monitor-replay-dock" aria-label="曲线选点控制"></div>
      <Operations :frame="frame" :records="records" @pick="pick" @details="operationOpen=true"/>
      <Curves :frame="frame" :records="records" :events="events" :signals="signals" :window="workWindow" :theme="theme" :profile="profile" :range="range"
        :waiting-label="loading ? '正在读取录井数据…' : needsWellSelection || modeBlocked ? status : mode==='live' ? '等待实时数据' : '选择起点后开始回放'"
        :well-selection-href="needsWellSelection ? '#overview?selectWell='+encodeURIComponent(wellId) : undefined"
        :frozen="!!frozenRows"
        :included="included" :bounds="bounds" :emphasized="emphasized" @pick="pick" @profile="setProfile" @zoom="setRange"
        @freeze="freeze" @latest="follow" @reset="events.length && pickEvent(currentEvent || events[0])" @config="settingsOpen=true" @scale="editScale"
        @highlight="keys => emphasized = emphasized.length && emphasized.every(key=>keys.includes(key)) ? [] : keys"/>
      <EventSummary :frame="frame" :event="currentEvent" :records="records" :events="events" :replay="mode==='replay'" :signals="signals"
        @locate="pickEvent" @focus="focusObservation"/>
    </main>
    <ReplayStartPicker v-model:open="replayPickerOpen" :start="startTime" :min="minTime" :max="maxTime" :well-id="wellId" @confirm="confirmStart"/>

    <ElDrawer v-model="settingsOpen" title="显示设置" size="min(390px, 100%)">
      <section class="settings">
        <h3>可见测量通道</h3>
        <ElCheckboxGroup v-model="included" :min="1" class="channel-options">
          <ElCheckbox v-for="key in [...configurable, 'wellDepth', 'bitDepth'] as Signal[]" :key="key" :value="key">{{ signals[key].label }}</ElCheckbox>
        </ElCheckboxGroup>
        <ElButton @click="included = [...configurable, 'wellDepth', 'bitDepth']; bounds = {}">恢复默认通道和量程</ElButton>
      </section>
    </ElDrawer>
    <ElDialog v-model="operationOpen" title="工况时间记录" width="min(500px, 92vw)">
      <div class="operation-history">
        <button v-for="row in recentOperations" :key="row.row" type="button" @click="pick(row); operationOpen = false">
          <Clock aria-hidden="true" /><time>{{ clock(row.time) }}</time><strong>{{ row.operation.detail }}</strong>
        </button>
      </div>
    </ElDialog>
    <ElDialog v-model="scaleOpen" :title="`${scale ? signals[scale].label : ''}量程`" width="min(365px, 92vw)">
      <div class="scale-editor">
        <label>下限 <ElInputNumber v-model="lower" :controls="false" :precision="2" :step="0.01" aria-label="量程下限" /></label>
        <label>上限 <ElInputNumber v-model="upper" :controls="false" :precision="2" :step="0.01" aria-label="量程上限" /></label>
        <span>{{ scale ? signals[scale].unit : '' }}</span>
      </div>
      <ElAlert v-if="scaleError" title="下限必须小于上限" type="error" :closable="false" />
      <template #footer><ElButton @click="autoScale">自动量程</ElButton><ElButton type="primary" @click="saveScale">应用</ElButton></template>
    </ElDialog>
  </div>
</template>
