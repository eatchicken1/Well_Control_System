<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { ArrowLeft, Bell, Clock, DataAnalysis, DataLine, Guide, Histogram, Operation, Setting } from '@element-plus/icons-vue';
import { ElAlert, ElButton, ElCheckbox, ElCheckboxGroup, ElDialog, ElDrawer, ElInputNumber, ElSegmented, ElSwitch, ElTooltip } from 'element-plus';
import Analysis from './Analysis.vue';
import MonitorStatus from './MonitorStatus.vue';
import Curves from './Curves.vue';
import EventSummary from './EventSummary.vue';
import Operations from './Operations.vue';
import { changes, clock, configurable, eventFrame, events, evidenceChannels, lastFrame, limit, profiles, records, risk, signals, well,
  type Bounds, type EventRecord, type Frame, type Palette, type Signal, type TrackProfile } from './model';
import { readRoute, workstationHref } from './workstationRoute';

const theme = ref<Palette>(localStorage.getItem('wcs-workbench-theme') === 'dark' ? 'dark' : 'light');
watch(theme, value => {
  document.documentElement.classList.toggle('dark', value === 'dark');
  localStorage.setItem('wcs-workbench-theme', value);
}, { immediate: true });
const dark = computed({ get: () => theme.value === 'dark', set: value => { theme.value = value ? 'dark' : 'light'; } });
const mode = ref<'replay' | 'live'>('replay');
const modeOptions = [{ label: '实时', value: 'live' }, { label: '历史回放', value: 'replay' }];
const frame = shallowRef(eventFrame);
const chosenEvent = shallowRef<EventRecord>();
const route = shallowRef(readRoute(location.hash));
const analysisPage = computed(() => route.value.page === 'analysis');
const invalidRoute = ref(false);
const routeReady = ref(false);
const profile = ref<TrackProfile>('key');
const range = ref(15);
const end = ref(lastFrame.at);
const frozen = ref(false);
const emphasized = ref<Signal[]>([]);
const included = ref<Signal[]>([...configurable, 'wellDepth', 'bitDepth']);
const bounds = ref<Partial<Record<Signal, Bounds>>>({});
const workWindow = computed(() => {
  const start = Math.max(records[0].at, end.value - range.value * 60_000);
  return { start, end: end.value, rows: records.filter(row => row.at >= start && row.at <= end.value) };
});
const currentEvent = computed(() => chosenEvent.value ?? (frame.value.eventState === 'Resolved'
  || frame.value.eventState === 'Normal' ? undefined : events.find(event => event.id === frame.value.eventId)));
const linkContext = computed(() => ({ wellId: well, time: frame.value.time, eventId: currentEvent.value?.id }));
const analysisHref = computed(() => workstationHref('analysis', linkContext.value));
const monitoringHref = computed(() => workstationHref('monitoring', linkContext.value));
const recentOperations = computed(() => changes(frame.value).slice(-12).reverse());
const settingsOpen = ref(false);
const operationOpen = ref(false);
const now = ref(Date.now());
const playing = ref(false);
let playStart = 0;
let sourceStart = 0;
let ticker = 0;

function syncRoute() {
  stopPlayback();
  route.value = readRoute(location.hash);
  const context = route.value;
  const event = events.find(item => item.id === context.eventId);
  const at = context.time ?? event?.peakTime;
  const row = at ? records.find(record => record.at === Date.parse(at)) : analysisPage.value ? eventFrame : undefined;
  invalidRoute.value = !!((context.wellId && context.wellId !== well) || (at && !row) || (context.eventId && !event));
  document.title = `WCS · ${analysisPage.value ? '单井井控分析' : '单井实时监测'}`;
  if (analysisPage.value) mode.value = 'replay';
  if (row && !invalidRoute.value) {
    mode.value = 'replay';
    if (!analysisPage.value && context.eventWindow && event) {
      range.value = 15;
      end.value = Math.min(lastFrame.at, row.at + 450_000);
      frozen.value = false;
    }
    selectFrame(row);
    chosenEvent.value = event;
    if (!analysisPage.value) {
      if (context.signal && Object.hasOwn(signals, context.signal)) bringIntoView([context.signal as Signal]);
      else if (event) highlightEvent(event);
    }
  }
}

onMounted(() => {
  syncRoute();
  routeReady.value = true;
  window.addEventListener('hashchange', syncRoute);
  ticker = window.setInterval(() => {
    now.value = Date.now();
    if (!playing.value) return;
    const at = sourceStart + (performance.now() - playStart) * 5;
    const row = records.findLast(record => record.at <= at);
    if (row && row !== frame.value) selectFrame(row);
    if (at >= lastFrame.at) stopPlayback();
  }, 250);
});
onUnmounted(() => {
  window.removeEventListener('hashchange', syncRoute);
  window.clearInterval(ticker);
});
watch(mode, stopPlayback);

function stopPlayback() {
  playing.value = false;
}
function togglePlayback() {
  if (playing.value) {
    stopPlayback();
    return;
  }
  if (frozen.value) return;
  if (frame.value === lastFrame) selectFrame(records[0]);
  chosenEvent.value = undefined;
  sourceStart = frame.value.at;
  playStart = performance.now();
  playing.value = true;
}
function toggleFreeze() {
  stopPlayback();
  frozen.value = !frozen.value;
}

function rememberMonitor(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  history.replaceState(null, '', monitoringHref.value);
}

function setProfile(value: TrackProfile) {
  profile.value = value;
  emphasized.value = [];
}
function selectFrame(row: Frame) {
  frame.value = row;
  emphasized.value = [];
  if (row.at < workWindow.value.start || row.at > workWindow.value.end) {
    frozen.value = false;
    end.value = Math.min(lastFrame.at, row.at + range.value * 20_000);
  }
}
function pick(row: Frame) {
  stopPlayback();
  if (!analysisPage.value) chosenEvent.value = undefined;
  selectFrame(row);
}
function pickAnalysisFrame(row: Frame) {
  pick(row);
  history.replaceState(null, '', workstationHref('analysis', linkContext.value));
}
function zoom(value: number) {
  if (frozen.value) return;
  range.value = value;
  if (frame.value.at < workWindow.value.start)
    end.value = Math.min(lastFrame.at, frame.value.at + value * 20_000);
}
function bringIntoView(keys: Signal[]) {
  if (!keys.length) return;
  if (keys.some(key => !profiles[profile.value].some(group => group.keys.includes(key)))) {
    profile.value = keys.every(key => profiles.all.some(group => group.keys.includes(key))) ? 'all' : 'mechanical';
  }
  included.value = [...new Set([...included.value, ...keys])];
  emphasized.value = keys;
}
function pickEvent(item: EventRecord, time = item.peakTime) {
  const row = records.find(record => record.time === time);
  if (!row) return;
  mode.value = 'replay';
  pick(row);
  chosenEvent.value = item;
  highlightEvent(item);
}
function focusObservation(key: Signal, time: string) {
  const row = records.find(item => item.time === time);
  if (!row) return;
  const item = currentEvent.value;
  pick(row);
  chosenEvent.value = item;
  bringIntoView([key]);
}
function highlightEvent(item: EventRecord) {
  const row = records.find(record => record.time === item.peakTime);
  if (row) bringIntoView(row.event.comparisons.flatMap(item => evidenceChannels[item.channel] || []));
}
function pickMarker(id: string, at: string) {
  const item = events.find(event => event.id === id);
  if (item) pickEvent(item, at);
}
function returnToEvent() {
  const item = currentEvent.value ?? events.find(event => Date.parse(event.peakTime) <= frame.value.at) ?? events[0];
  if (item) pickEvent(item);
}

const scale = shallowRef<Signal>();
const scaleOpen = computed({ get: () => scale.value !== undefined, set: open => { if (!open) scale.value = undefined; } });
const lower = ref<number>();
const upper = ref<number>();
const scaleError = ref(false);
function editScale(id: Signal) {
  const [min, max] = bounds.value[id] ?? limit(workWindow.value, id);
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
  <div class="workstation" :class="{ 'monitor-shell': !analysisPage }">
    <MonitorStatus v-if="!analysisPage" v-model:mode="mode" v-model:dark="dark" :well-id="route.wellId || well" :frame="frame" :valid="!invalidRoute" :now="now" />
    <header v-else class="status-bar" aria-label="全局状态">
      <div class="brand"><span><Histogram aria-hidden="true" /></span><strong>WCS</strong></div>
      <h1 class="module-name">{{ analysisPage ? '单井井控分析' : '单井实时监测' }}</h1>
      <dl class="top-fields">
        <div><dt>井号</dt><dd>{{ route.wellId || well }}</dd></div>
        <div><dt>当前工况</dt><dd>{{ mode === 'replay' && !invalidRoute ? frame.operation.detail || '未知' : '未知' }}</dd></div>
        <div><dt>实时连接</dt><dd class="offline-link"><i></i>未接入</dd></div>
        <div><dt>风险等级</dt><dd><b class="grade" :data-grade="mode === 'live' || invalidRoute ? 'unknown' : frame.level ?? 'unknown'">
          {{ mode === 'replay' && !invalidRoute && frame.level != null ? `L${frame.level} ${risk[frame.level]}` : '未知' }}</b></dd></div>
        <div class="top-stamp"><dt>{{ analysisPage ? '分析选点 · CST' : '回放选点 · CST' }}</dt><dd><time v-if="mode === 'replay' && !invalidRoute" :datetime="frame.time" :title="frame.time">{{ clock(frame.time) }}</time><span v-else>—</span></dd></div>
        <div v-if="analysisPage" class="top-analysis-event"><dt>复核事件</dt><dd>{{ mode === 'replay' && !invalidRoute ? currentEvent?.name || '无关联事件' : '—' }}</dd></div>
        <div v-else class="top-stamp"><dt>当前时间 · CST</dt><dd><time :datetime="new Date(now).toISOString()" title="本机时间">{{ clock(now) }}</time></dd></div>
      </dl>
      <div class="mode-tools">
        <a v-if="analysisPage && !invalidRoute" :href="monitoringHref" class="analysis-link"><ArrowLeft aria-hidden="true"/>返回监测</a>
        <ElSegmented v-model="mode" :options="modeOptions" size="small" aria-label="数据模式" />
        <div class="theme-control"><ElSwitch v-model="dark" inline-prompt active-text="深" inactive-text="浅" aria-label="切换深色主题" /></div>
      </div>
    </header>

    <div class="body-frame">
      <nav class="nav-rail" aria-label="工作区导航">
        <ElTooltip content="单井实时监测" placement="right">
          <a :href="invalidRoute || mode === 'live' ? workstationHref('monitoring', {}) : monitoringHref"
            aria-label="单井实时监测" :aria-current="!analysisPage ? 'page' : undefined"><DataLine aria-hidden="true" /></a>
        </ElTooltip>
        <ElTooltip v-if="mode === 'replay' && !invalidRoute" content="单井井控分析" placement="right">
          <a :href="analysisHref" aria-label="单井井控分析" :aria-current="analysisPage ? 'page' : undefined" @click="!analysisPage && rememberMonitor($event)"><DataAnalysis aria-hidden="true" /></a>
        </ElTooltip>
        <template v-if="!analysisPage && mode === 'replay' && !invalidRoute">
          <ElTooltip content="工况切换记录" placement="right">
            <button type="button" aria-label="工况切换记录" @click="operationOpen = true"><Operation aria-hidden="true" /></button>
          </ElTooltip>
          <ElTooltip content="监测事件" placement="right">
            <button type="button" aria-label="监测事件" @click="returnToEvent"><Bell aria-hidden="true" /></button>
          </ElTooltip>
          <ElTooltip content="轨道显示设置" placement="right">
            <button type="button" aria-label="轨道显示设置" @click="settingsOpen = true"><Setting aria-hidden="true" /></button>
          </ElTooltip>
        </template>
        <div class="nav-spacer"></div>
      </nav>

      <main v-if="invalidRoute" class="workspace-unavailable">
        <h2>找不到所选井、时间或事件的回放记录</h2>
        <a class="analysis-link" :href="workstationHref('monitoring', {})">返回单井实时监测</a>
      </main>
      <Analysis v-else-if="analysisPage && mode === 'replay' && routeReady" :key="route.time || route.eventId || 'analysis'" @pick="pickAnalysisFrame" :frame="frame" :theme="theme" :event="currentEvent" :well-id="well" />
      <main v-else-if="analysisPage" class="workspace-unavailable">
        <h2>实时数据尚未接入</h2>
        <ElButton @click="mode = 'replay'">返回当前回放选点</ElButton>
      </main>
      <main v-else class="workspace">
        <div v-if="mode === 'replay'" id="monitor-replay-dock" aria-label="工作台回放控制"></div>
        <Operations v-if="mode === 'replay'" :frame="frame" @pick="pick" @details="operationOpen = true" />
        <aside v-else class="ops pane" aria-labelledby="live-ops-title">
          <header class="pane-header"><div><Guide aria-hidden="true" /><h2 id="live-ops-title">工况与运行状态</h2></div></header>
          <p class="live-context">等待实时工况</p>
        </aside>
        <Curves v-if="mode === 'replay'" :frame="frame" :window="workWindow" :theme="theme" :profile="profile" :range="range" :frozen="frozen" :playing="playing"
          :included="included" :bounds="bounds" :emphasized="emphasized" @pick="pick" @profile="setProfile" @zoom="zoom"
          @freeze="toggleFreeze" @playback="togglePlayback" @reset="returnToEvent" @config="settingsOpen = true" @scale="editScale"
          @highlight="keys => emphasized = emphasized.length && emphasized.every(key => keys.includes(key)) ? [] : keys" @event="pickMarker" />
        <section v-else class="curves pane" aria-labelledby="live-curves-title">
          <header class="pane-header"><div><DataLine aria-hidden="true" /><h2 id="live-curves-title">专业曲线</h2></div></header>
          <div class="live-empty"><h3>实时数据尚未接入</h3><ElButton @click="mode = 'replay'">查看实测历史回放</ElButton></div>
        </section>
        <EventSummary :frame="frame" @focus="focusObservation" :event="currentEvent" :live="mode === 'live'" :analysis-href="mode === 'replay' ? analysisHref : undefined"
          @locate="pickEvent" @analysis="rememberMonitor" />
      </main>
    </div>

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
        <button v-for="row in recentOperations" :key="row.row" type="button" @click="mode = 'replay'; pick(row); operationOpen = false">
          <Clock aria-hidden="true" /><time>{{ clock(row.time) }}</time><strong>{{ row.operation.detail }}</strong>
        </button>
      </div>
    </ElDialog>
    <ElDialog v-model="scaleOpen" :title="`${scale ? signals[scale].label : ''}量程`" width="min(365px, 92vw)">
      <div class="scale-editor">
        <label>下限 <ElInputNumber v-model="lower" :controls="false" aria-label="量程下限" /></label>
        <label>上限 <ElInputNumber v-model="upper" :controls="false" aria-label="量程上限" /></label>
        <span>{{ scale ? signals[scale].unit : '' }}</span>
      </div>
      <ElAlert v-if="scaleError" title="下限必须小于上限" type="error" :closable="false" />
      <template #footer><ElButton @click="autoScale">自动量程</ElButton><ElButton type="primary" @click="saveScale">应用</ElButton></template>
    </ElDialog>
  </div>
</template>
