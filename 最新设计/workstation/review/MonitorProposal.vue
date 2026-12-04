<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { Aim, ArrowRight, Lock, Setting, Unlock, VideoPause, VideoPlay } from '@element-plus/icons-vue';
import { ElButton, ElCheckbox, ElCheckboxGroup, ElDialog, ElInputNumber, ElSegmented } from 'element-plus';
import Chart from '../src/Chart.vue';
import { percent, track } from '../src/charts';
import { changeText, changes, clock, configurable, duration, events, evidenceChannels, format, lastFrame, limit, nearest, profiles, pumps, records, risk, signals, tone,
  type Bounds, type EventRecord, type Evidence, type Frame, type Palette, type Signal, type TrackProfile } from '../src/model';
import { initialSignal, isEventWindow, reviewUrl, type Selection } from './reviewState';

const props = defineProps<{ selection: Selection; theme: Palette }>();
const emit = defineEmits<{ select: [selection: Selection] }>();
const topics = [{label:'关键井控',value:'key'},{label:'全部录井',value:'all'},{label:'流体参数',value:'hydraulic'},{label:'机械工况',value:'mechanical'}];
const selectedKey = Object.hasOwn(signals, initialSignal ?? '') ? initialSignal as Signal : undefined;
const profile = ref<TrackProfile>(selectedKey === 'wellDepth' || selectedKey === 'bitDepth' ? 'mechanical'
  : selectedKey && !profiles.key.some(group => group.keys.includes(selectedKey)) ? 'all' : 'key');
const minutes = ref(isEventWindow ? 15 : props.selection.window?.minutes ?? 15);
const savedEnd = props.selection.window?.end ?? lastFrame.at;
const startAt = props.selection.frame.at;
const end = ref(isEventWindow || startAt > savedEnd || startAt < savedEnd - minutes.value * 60_000
  ? Math.min(lastFrame.at, startAt + minutes.value * 30_000) : savedEnd);
const frozen = ref(false);
const playing = ref(false);
const hiddenSettings = ref(false);
const include = ref<Signal[]>([...configurable,'bitDepth','wellDepth']);
const bounds = ref<Partial<Record<Signal, Bounds>>>({});
const emphasis = ref<Signal[]>(selectedKey ? [selectedKey] : []);
const frame = computed(() => props.selection.frame);
const activeEvent = computed(() => props.selection.event);
const span = computed(() => {
  const start = Math.max(records[0].at, end.value - minutes.value * 60_000);
  return { start, end:end.value, rows:records.filter(row => row.at >= start && row.at <= end.value) };
});
const scales = computed(() => Object.fromEntries(include.value.map(key => [key, bounds.value[key] ?? limit(span.value,key)])) as Record<Signal, Bounds>);
const groups = computed(() => profiles[profile.value].flatMap(group => {
  const keys = group.keys.filter(key => include.value.includes(key));
  return keys.length ? [{name:group.name,keys,chart:track(span.value,keys,scales.value,props.theme)}] : [];
}));
const dimensions = computed(() => ['72px',...groups.value.map(group =>
  group.keys.length === 2 ? 'minmax(85px, 1.2fr)' : group.keys[0] === 'poolRaw' ? 'minmax(76px, .9fr)' : 'minmax(70px, .72fr)'), '42px'].join(' '));
const hoverAt = ref<number>();
const readout = computed(() => hoverAt.value == null ? frame.value : nearest(hoverAt.value, span.value.rows));
const cursor = computed(() => percent(span.value, readout.value.at));
const pinned = computed(() => percent(span.value, frame.value.at));
const ticks = computed(() => Array.from({length:7},(_,i) => ({
  top:i * 100 / 6, time:span.value.start + (span.value.end - span.value.start) * i / 6,
})).filter(item => Math.abs(item.top - cursor.value) >= 5));
const marks = computed(() => events.filter(event => {
  const at = Date.parse(event.peakTime);
  return at >= span.value.start && at <= span.value.end;
}));
const eventBounds = computed(() => events.filter(event => {
  const start = Date.parse(event.start);
  return start >= span.value.start && start <= span.value.end && start !== Date.parse(event.peakTime);
}));
const bands = computed(() => {
  const out: {top:number; height:number; tone:number}[] = [];
  let first: Frame | undefined;
  let last: Frame | undefined;
  const grade = (row: Frame) => Math.min(2,row.level ?? 0);
  function flush(stop?: number) {
    if (first && last) {
      const top = percent(span.value, first.at);
      out.push({top,height: Math.max(0,Math.min(100 - top, Math.max(.28,percent(span.value,stop ?? last.at) - top))),tone:grade(first)});
    }
    first = undefined;
  }
  for (const row of span.value.rows) {
    if (last && row.at - last.at > 30_000) flush();
    if (first && grade(first) !== grade(row)) flush(row.at);
    if (grade(row) && !first) first = row;
    last = row;
  }
  flush();
  return out;
});
const changeset = computed(() => changes(frame.value));
const recentChanges = computed(() => changeset.value.slice(-4).reverse());
const operationStart = computed(() => Math.max(records[0].at, frame.value.at - 900_000));
const operationBand = computed(() => changeset.value.flatMap((row,index) => {
  const start = Math.max(operationStart.value, row.at);
  const stop = changeset.value[index + 1]?.at ?? frame.value.at;
  return stop > start ? [{row,width:(stop - start) / (frame.value.at - operationStart.value) * 100}] : [];
}));
const bitGap = computed(() => {
  const {wellDepth,bitDepth} = frame.value.values;
  return wellDepth != null && bitDepth != null && bitDepth <= wellDepth ? wellDepth - bitDepth : null;
});
const peak = computed(() => records.find(row => row.time === activeEvent.value?.peakTime));
const eventBrief = computed(() => {
  const firstBySignal = new Map<Signal, Evidence>();
  for (const item of peak.value?.event.comparisons ?? []) {
    const key = evidenceChannels[item.channel];
    if (key && !firstBySignal.has(key)) firstBySignal.set(key, item);
  }
  return [...firstBySignal].slice(0,2);
});
function choose(row: Frame, event?: EventRecord) {
  hoverAt.value = undefined;
  if (row.at < span.value.start || row.at > span.value.end) {
    frozen.value = false;
    end.value = Math.min(lastFrame.at, row.at + minutes.value * 25_000);
  }
  emit('select',{ frame:row, event:event ?? events.find(item => item.id === row.eventId && !['Normal','Resolved'].includes(row.eventState)), window:{minutes:minutes.value,end:end.value} });
}
function mark(event: EventRecord) {
  stop();
  const row = records.find(item => item.time === event.peakTime);
  if (!row) return;
  profile.value = 'key';
  emphasis.value = [...new Set(row.event.comparisons.flatMap(item => evidenceChannels[item.channel] ?? []))];
  include.value = [...new Set([...include.value, ...emphasis.value])];
  choose(row,event);
}
function hover(event: MouseEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const target = span.value.start + Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) * (span.value.end - span.value.start);
  const row = nearest(target, span.value.rows);
  hoverAt.value = Math.abs(row.at - target) <= 15_000 ? row.at : undefined;
}
function pin(event: MouseEvent) {
  stop();
  hover(event);
  if (hoverAt.value != null) choose(nearest(hoverAt.value,span.value.rows));
}
function step(event: KeyboardEvent) {
  if (event.target !== event.currentTarget || !['ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  stop();
  const index = span.value.rows.indexOf(frame.value) + (event.key === 'ArrowUp' ? -1 : 1);
  const row = span.value.rows[Math.min(span.value.rows.length-1,Math.max(0,index))];
  if (row) choose(row);
}
function changeWindow(value:number) {
  minutes.value = value;
  if (frame.value.at < span.value.start) end.value = Math.min(lastFrame.at,frame.value.at + value * 25_000);
  emit('select',{...props.selection,window:{minutes:minutes.value,end:end.value}});
}
let timer = 0;
function stop() {
  playing.value = false;
  window.clearInterval(timer);
}
onUnmounted(stop);
function toggleReplay() {
  if (playing.value) return stop();
  if (frame.value === lastFrame) choose(records[0]);
  const at = frame.value.at;
  const start = performance.now();
  playing.value = true;
  timer = window.setInterval(() => {
    const cursor = at + (performance.now() - start) * 5;
    const row = records.findLast(item => item.at <= cursor);
    if (row && row !== frame.value) choose(row);
    if (cursor >= lastFrame.at) stop();
  },270);
}
const colorIndex = computed(() => props.theme === 'dark' ? 1 : 0);
function readingPosition(key:Signal) {
  const [min,max] = scales.value[key];
  const value = readout.value.values[key];
  return value != null && value >= min && value <= max ? (value - min) / (max - min) * 100 : undefined;
}
const scaleKey = ref<Signal>();
const scaleOpen = computed({ get:() => scaleKey.value != null, set:value => { if (!value) scaleKey.value = undefined; } });
const low = ref<number>();
const high = ref<number>();
const scaleError = ref(false);
function editRange(key:Signal) {
  scaleKey.value = key;
  [low.value, high.value] = scales.value[key];
  scaleError.value = false;
}
function saveRange() {
  if (!scaleKey.value || low.value == null || high.value == null || !Number.isFinite(low.value) || !Number.isFinite(high.value) || low.value >= high.value) {
    scaleError.value = true;
    return;
  }
  bounds.value[scaleKey.value] = [low.value, high.value];
  scaleOpen.value = false;
}
</script>

<template>
  <main class="monitor-layout">
    <aside class="monitor-context" aria-labelledby="operation-title">
      <header class="station-head"><h2 id="operation-title">工况与运行</h2></header>
      <div class="operations-lead">
        <div class="context-kicker">当前工况 <span v-if="frame.operation.mechanicalTransient" class="pill-tone">过渡</span></div>
        <h3>{{ frame.operation.detail || '—' }}</h3>
        <div class="operation-meta"><b>{{ duration(frame) }}</b><span>{{ frame.operation.recognitionAvailable ? 'ACTCOD' : '来源不可用' }}</span></div>
      </div>
      <dl class="context-readouts">
        <div><dt>泵状态</dt><dd>{{ pumps[frame.operation.pumpState] ?? '未知' }}</dd></div>
        <div><dt>地面转盘</dt><dd>{{ format(frame.values.rotaryRpm) }} <small>rpm</small></dd></div>
        <div><dt>钻头运动</dt><dd>{{ frame.operation.categoryLabel === '起钻' ? '上行工况' : frame.operation.categoryLabel === '下钻' ? '下行工况' : '未判定' }}</dd></div>
      </dl>
      <dl class="context-readouts depth-context">
        <div><dt>井深</dt><dd>{{ format(frame.values.wellDepth) }} <small>m</small></dd></div>
        <div><dt>钻头深度</dt><dd>{{ format(frame.values.bitDepth) }} <small>m</small></dd></div>
        <div><dt>钻头离底</dt><dd>{{ format(bitGap) }} <small>m</small></dd></div>
      </dl>
      <section class="operation-history-sample">
        <div class="section-cap"><h3>工况时间带</h3><small>近 15 分</small></div>
        <div class="operation-band"><span v-for="{row,width} in operationBand" :key="row.row" :data-op="tone(row.operation.detail)" :style="{width:width+'%'}" :title="row.operation.detail"></span></div>
        <div class="timeline-edges"><time>{{ clock(operationStart) }}</time><time>{{ clock(frame.time) }}</time></div>
        <ol class="operation-log"><li v-for="row in recentChanges" :key="row.row">
          <button type="button" :data-op="tone(row.operation.detail)" @click="stop(); choose(row)"><time>{{ clock(row.time) }}</time><strong>{{ row.operation.detail }}</strong></button>
        </li></ol>
      </section>
    </aside>

    <section class="track-workspace" aria-labelledby="track-title">
      <header class="station-head">
        <h2 id="track-title">专业曲线 <span>{{ span.rows.length }} 个测点</span></h2>
        <ElSegmented v-model="profile" :options="topics" size="small" aria-label="曲线专题" @change="emphasis = []" />
      </header>
      <div class="track-toolbar">
        <ElSegmented :model-value="minutes" :disabled="frozen" :options="[5,15,30].map(value => ({label:value+' 分',value}))" size="small"
          aria-label="时间窗口" @update:model-value="changeWindow(Number($event))" />
        <div class="toolbar-actions">
          <ElButton :disabled="frozen" :icon="playing ? VideoPause : VideoPlay" size="small" @click="toggleReplay">{{ playing ? '暂停' : '回放' }} 5×</ElButton>
          <ElButton :icon="frozen ? Unlock : Lock" size="small" :aria-pressed="frozen" @click="stop(); frozen = !frozen">{{ frozen ? '解冻' : '冻结' }}</ElButton>
          <ElButton :icon="Aim" size="small" @click="mark(activeEvent ?? events[0])">回到事件</ElButton>
          <ElButton :icon="Setting" size="small" aria-label="轨道设置" @click="hiddenSettings = true"/>
        </div>
      </div>
      <div v-if="groups.length" class="curve-grid" :data-profile="profile" :data-preview="hoverAt != null"
        :style="{gridTemplateColumns:dimensions,'--cursor':cursor+'%','--pinned':pinned+'%'}"
        role="region" aria-label="纵向曲线，上下键选点" tabindex="0" @keydown="step">
        <div class="chart-track time-track">
          <header class="track-head"><h3>源时间</h3><small>CST</small><small>井深 m</small></header>
          <div class="track-body" @pointermove="hover" @pointerleave="hoverAt = undefined" @click="pin">
            <div v-for="item in ticks" :key="item.top" class="ruler-tick" :data-edge="item.top" :style="{top:item.top+'%'}">
              <time>{{ clock(item.time) }}</time><small>{{ format(nearest(item.time,span.rows).values.wellDepth) }}</small>
            </div>
            <div class="current-tick" :data-end="cursor > 91"><time>{{ clock(readout.time) }}</time><small>{{ format(readout.values.wellDepth) }}</small></div>
          </div>
        </div>
        <div v-for="group in groups" :key="group.name" class="chart-track signal-track" :data-emphasis="group.keys.some(key => emphasis.includes(key))">
          <header class="track-head">
            <h3>{{ group.name }}</h3>
            <button v-for="(key,index) in group.keys" :key="key" class="track-reading" :data-dashed="index > 0"
              :style="{'--trace':signals[key].color[colorIndex]}" type="button" :aria-label="signals[key].label+'量程'" @click="editRange(key)">
              <span class="reading-name">{{ signals[key].label }} <small>{{ signals[key].unit }}</small></span>
              <b>{{ format(readout.values[key]) }}</b>
              <span class="range-ruler"><span>{{ scales[key][0] }}</span><i></i><span>{{ scales[key][1] }}</span></span>
            </button>
          </header>
          <div class="track-body" @pointermove="hover" @pointerleave="hoverAt = undefined" @click="pin">
            <i v-for="(band,index) in bands" :key="index" class="plot-band" :data-tone="band.tone" :style="{top:band.top+'%',height:band.height+'%'}"></i>
            <Chart :option="group.chart" :label="group.name+'实测曲线'" />
            <div class="track-dots" aria-hidden="true"><i v-for="(key,index) in group.keys" v-show="readingPosition(key) != null" :key="key"
              :data-dashed="index > 0" :style="{left:(readingPosition(key) ?? 0)+'%',borderColor:signals[key].color[colorIndex]}"></i></div>
          </div>
        </div>
        <div class="chart-track marker-track">
          <header class="track-head"><h3>事件</h3></header>
          <div class="track-body">
            <button v-for="item in eventBounds" :key="item.id" type="button" class="curve-event-start"
              :style="{top:`clamp(9px,${percent(span,Date.parse(item.start))}%,calc(100% - 9px))`}"
              :title="item.name+' · '+clock(item.start)" :aria-label="'定位事件开始 '+item.name"
              @click="stop(); choose(records.find(row => row.time === item.start) ?? frame,item)">始</button>
            <button v-for="item in marks" :key="item.id" class="curve-event review-grade" :data-grade="item.peakLevel" type="button"
              :style="{top:`clamp(12px,${percent(span,Date.parse(item.peakTime))}%,calc(100% - 12px))`}" :aria-label="'定位 '+item.name" @click="mark(item)">L{{ item.peakLevel }}</button>
          </div>
        </div>
      </div>
      <div v-else class="review-empty">当前专题没有启用的通道</div>
      <footer class="track-footer">
        <span>{{ hoverAt == null ? '选点' : '游标' }} <b>{{ clock(readout.time) }}</b><span v-if="hoverAt != null"> · 已选 {{ clock(frame.time) }}</span></span>
        <span>同轨独立量程</span>
        <button type="button" @click="stop(); choose(lastFrame)">末次实测 <b>{{ clock(lastFrame.time) }}</b></button>
      </footer>
    </section>

    <aside class="monitor-dock" aria-labelledby="monitor-dock-title">
      <header class="station-head"><h2 id="monitor-dock-title">监测事件</h2><small>CST</small></header>
      <section v-if="activeEvent" class="alarm-summary">
        <div class="alarm-title"><span class="review-grade" :data-grade="activeEvent.peakLevel">L{{ activeEvent.peakLevel }} {{ risk[activeEvent.peakLevel] }}</span><small>事件峰值</small></div>
        <h3>{{ activeEvent.name }}</h3>
        <dl class="event-timing">
          <div><dt>开始</dt><dd>{{ clock(activeEvent.start) }}</dd></div>
          <div><dt>峰值</dt><dd>{{ clock(activeEvent.peakTime) }}</dd></div>
          <div><dt>结束</dt><dd>{{ activeEvent.resolvedAt ? clock(activeEvent.resolvedAt) : '回放末未记录' }}</dd></div>
          <div><dt>确认</dt><dd>无确认记录</dd></div>
        </dl>
        <dl class="brief-comparison" aria-label="事件变化摘要">
          <div v-for="[key,item] in eventBrief" :key="key"><dt>{{ signals[key].label }}</dt><dd>{{ changeText(item) }}</dd></div>
        </dl>
        <ElButton :icon="Aim" size="small" @click="mark(activeEvent)">定位到曲线</ElButton>
      </section>
      <section v-else class="alarm-summary"><h3>选点无关联事件</h3></section>
      <section class="recent-events">
        <div class="section-cap"><h3>最近事件</h3><small>{{ events.length }} 条</small></div>
        <button v-for="item in events" :key="item.id" type="button" :aria-current="activeEvent?.id === item.id ? 'true' : undefined" @click="mark(item)">
          <time>{{ clock(item.peakTime) }}</time><span class="review-grade" :data-grade="item.peakLevel">L{{ item.peakLevel }}</span><b>{{ item.name }}</b>
        </button>
      </section>
      <a :href="reviewUrl('analysis',theme,selection)" class="dock-next">查看井控分析<ArrowRight aria-hidden="true"/></a>
    </aside>

    <ElDialog v-model="hiddenSettings" title="轨道设置" width="400px">
      <ElCheckboxGroup v-model="include" class="channel-choice"><ElCheckbox v-for="key in ([...configurable,'wellDepth','bitDepth'] as Signal[])" :key="key" :value="key">{{ signals[key].label }}</ElCheckbox></ElCheckboxGroup>
      <template #footer><ElButton @click="hiddenSettings = false">完成</ElButton></template>
    </ElDialog>
    <ElDialog v-model="scaleOpen" :title="scaleKey ? signals[scaleKey].label+'量程' : '量程'" width="390px">
      <div class="range-edit"><label>下限 <ElInputNumber v-model="low" :controls="false" aria-label="量程下限" /></label><label>上限 <ElInputNumber v-model="high" :controls="false" aria-label="量程上限" /></label></div>
      <p v-if="scaleError" class="range-error">下限必须小于上限</p>
      <template #footer><ElButton @click="scaleOpen = false">取消</ElButton><ElButton type="primary" @click="saveRange">应用</ElButton></template>
    </ElDialog>
  </main>
</template>
