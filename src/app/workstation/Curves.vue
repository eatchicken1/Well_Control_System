<script setup lang="ts">
import { computed, ref } from 'vue';
import { Aim, CollectionTag, Lock, Minus, Plus, Setting, Unlock } from '@element-plus/icons-vue';
import { ElButton, ElSegmented } from 'element-plus';
import Chart from './Chart.vue';
import { percent, track } from './charts';
import { sourceAt, clock, format, limit, nearest, profiles, type signals, tone, type EventRecord, type Bounds, type Frame, type Palette, type Signal, type TimeWindow, type TrackProfile } from './model';

const props = defineProps<{
  frame?: Frame; records: Frame[]; events: EventRecord[]; signals: typeof signals; window: TimeWindow; theme: Palette; profile: TrackProfile; range: number; frozen: boolean;
  waitingLabel: string;
  included: Signal[]; bounds: Partial<Record<Signal, Bounds>>; emphasized: Signal[];
}>();
const emit = defineEmits<{
  pick: [frame: Frame]; profile: [value: TrackProfile]; zoom: [minutes: number]; freeze: []; latest: []; reset: [];
  config: []; scale: [key: Signal]; highlight: [keys: Signal[]]; event: [id: string, at: string];
}>();
const choices = [
  { label: '关键井控', value: 'key' }, { label: '全部录井', value: 'all' },
  { label: '流体参数', value: 'hydraulic' }, { label: '机械工况', value: 'mechanical' },
];
const ranges = [5, 15, 30].map(value => ({ label: `${value} 分`, value }));
const scales = computed(() => Object.fromEntries(props.included.map(key => [key, props.bounds[key] ?? limit(props.window, key)])) as Record<Signal, Bounds>);
const visible = computed(() => profiles[props.profile].flatMap(group => {
  const keys = group.keys.filter(key => props.included.includes(key));
  return keys.length ? [{ ...group, keys, plot: track(props.window, keys, scales.value, props.theme, props.signals) }] : [];
}));
const widths = computed(() => ['86px', ...visible.value.map(group => group.keys.length === 2 ? 'minmax(101px,1.25fr)' : group.keys[0] === 'poolRaw' ? 'minmax(83px,1.05fr)' : 'minmax(83px,.85fr)'), '90px'].join(' '));
const minimum = computed(() => visible.value.reduce((total, group) => total + (group.keys.length === 2 ? 101 : 83), 176));
const marked = computed(() => props.events.flatMap(item => {
  const same = !item.peakTimeKnown || item.start === item.peakTime;
  const moments = same ? [{ time: item.start, label: item.peakTimeKnown ? '起点·峰值' : '起点', kind: 'both' }]
    : [{ time: item.start, label: '起点', kind: 'start' }, { time: item.peakTime, label: '峰值', kind: 'peak' }];
  return moments.flatMap(mark => {
    const at = sourceAt(mark.time);
    return at >= props.window.start && at <= props.window.end ? [{ ...mark, item, top: percent(props.window, at) }] : [];
  });
}));
const operationBands = computed(() => {
  const bands: { row: Frame; top: number; bottom: number }[] = [];
  props.window.rows.forEach((row, i, rows) => {
    const next = rows[i + 1];
    if (!next || next.at - row.at > 30_000) return;
    const top = percent(props.window, row.at);
    const bottom = percent(props.window, next.at);
    const last = bands.at(-1);
    if (last && last.bottom === top && last.row.operation.detail === row.operation.detail) last.bottom = bottom;
    else bands.push({ row, top, bottom });
  });
  return bands;
});
const highlighted = computed(() => {
  const spans: { top: number; height: number; warning: boolean }[] = [];
  let from: number | undefined;
  let warning = false;
  const rows = props.window.rows;
  function close(at: number) {
    if (from === undefined) return;
    const top = percent(props.window, from);
    spans.push({ top, height: Math.min(100 - top, Math.max(.35, percent(props.window, at) - top)), warning });
    from = undefined;
  }
  for (const [index, row] of rows.entries()) {
    const prior = rows[index - 1];
    if (prior && row.at - prior.at > 30_000) close(prior.at);
    const level = row.level ?? 0;
    if (level === 0 || warning !== (level >= 2)) close(row.at);
    if (level > 0 && from === undefined) {
      from = row.at;
      warning = level >= 2;
    }
    if (index === rows.length - 1) close(row.at);
  }
  return spans;
});
const lastFrame = computed(() => props.records.at(-1));
const archiveStart = computed(() => props.records[0]?.at ?? 0);
const archiveLength = computed(() => (lastFrame.value?.at ?? archiveStart.value) - archiveStart.value);
const archivePosition = (time: number) => archiveLength.value
  ? Math.max(0,Math.min(100,(time - archiveStart.value) / archiveLength.value * 100)) : 0;
const archiveEvents = computed(() => props.events.filter(item => {
  const at=sourceAt(item.peakTime);
  return !!lastFrame.value && at>=archiveStart.value && at<=lastFrame.value.at;
}));
function seekKey(event: KeyboardEvent) {
  const direction = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1
    : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : 0;
  if (!direction || !props.frame) return;
  event.preventDefault();
  emit('pick', props.records[Math.min(props.records.length - 1, Math.max(0, props.records.indexOf(props.frame) + direction))]);
}
function seek(event: Event) {
  const row = nearest(Number((event.target as HTMLInputElement).value), props.records);
  if (row) {
    hover.value = undefined;
    emit('pick', row);
  }
}
const cursor = computed(() => props.frame ? percent(props.window, props.frame.at) : 0);
const hover = ref<number>();
const hoverAt = computed(() => hover.value === undefined ? undefined : props.window.start + (props.window.end - props.window.start) * hover.value);
const preview = computed(() => hoverAt.value === undefined ? props.frame : sample(hoverAt.value));
const cursorY = computed(() => hoverAt.value === undefined ? cursor.value : percent(props.window, preview.value?.at ?? hoverAt.value));
const readout = computed(() => hoverAt.value === undefined ? '选点' : '游标');
function sample(at: number) {
  const row = nearest(at, props.window.rows);
  return row && Math.abs(row.at - at) <= 15_000 ? row : undefined;
}
const ticks = computed(() => !props.frame ? [] : Array.from({ length: 7 }, (_, index) => {
  const fraction = index / 6;
  const at = props.window.start + fraction * (props.window.end - props.window.start);
  const row = sample(at);
  return { position: fraction * 100, label: clock(at), depth: row?.values.wellDepth, sourceAt: row?.time };
}).filter(tick => Math.abs(tick.position - cursorY.value) >= 5.5));
function point(event: MouseEvent) {
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
  return Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height));
}
function pin(event: MouseEvent) {
  const { start, end } = props.window;
  const row = sample(start + point(event) * (end - start));
  if (row) emit('pick', row);
  hover.value = undefined;
}
function move(event: KeyboardEvent) {
  if (!props.frame || event.target !== event.currentTarget || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const rows = props.window.rows;
  const current = rows.indexOf(props.frame);
  hover.value = undefined;
  emit('pick', rows[Math.max(0, Math.min(rows.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)))]);
}
function zoom(step: number) {
  const choices = [5, 15, 30];
  emit('zoom', choices[Math.min(2, Math.max(0, choices.indexOf(props.range) + step))]);
}
function scaleTitle(key: Signal) {
  const [min, max] = scales.value[key];
  return `${props.signals[key].label} · ${min}–${max} ${props.signals[key].unit}`;
}
function dot(key: Signal) {
  const value = preview.value?.values[key];
  const [min, max] = scales.value[key];
  return value == null || value < min || value > max ? undefined : (value - min) / (max - min) * 100;
}
</script>

<template>
  <section class="curves pane" aria-labelledby="curves-title">
    <header class="pane-header curves-head">
      <div><CollectionTag aria-hidden="true" /><h2 id="curves-title">录井曲线</h2><span class="track-count">{{ visible.length }} 道</span></div>
      <ElSegmented :model-value="profile" :options="choices" size="small" aria-label="曲线专题" @update:model-value="emit('profile', $event as TrackProfile)" />
    </header>
    <div v-if="visible.length" class="track-deck" role="region" :aria-label="frame ? '同步曲线，上下键选点' : '录井曲线模板'" :data-waiting="!frame"
      aria-description="时间刻度下方为附近实际井深。选点和查看量程可读取各通道数值。" tabindex="0" @keydown="move">
      <div class="track-grid" :data-profile="profile" :data-preview="hover !== undefined" :style="{ gridTemplateColumns: widths, '--cursor': cursorY + '%', '--selected-time': cursor + '%', '--track-min': minimum + 'px' }">
        <div class="track-cell axis-cell">
          <div class="track-heading ruler-heading"><h3>时间 / 井深</h3><small>CST · m</small><small v-if="frame" class="axis-date">{{ frame.time.slice(5,10) }}</small></div>
          <div class="track-plot" @pointermove="hover = point($event)" @pointerleave="hover = undefined" @click="pin">
            <div class="axis-operation" aria-label="随时间对齐的工况色带">
              <button v-for="band in operationBands" :key="band.row.row" type="button" :data-op="tone(band.row.operation.detail)"
                :style="{ top: band.top + '%', height: (band.bottom-band.top) + '%' }"
                :title="clock(band.row.time) + ' ' + band.row.operation.detail" @click.stop="hover = undefined; emit('pick', band.row)" />
            </div>
            <div v-for="tick in ticks" :key="tick.position" class="axis-tick" :data-edge="tick.position" :style="{ top: tick.position + '%' }"
              :title="tick.sourceAt ? `井深测点 ${clock(tick.sourceAt)} CST` : '当前刻度无邻近测点'">
              <time>{{ tick.label }}</time><small>{{ format(tick.depth) }}</small>
            </div>
            <div v-if="frame" class="time-pointer" :data-end="cursorY > 90"><time>{{ clock(preview?.time ?? hoverAt ?? frame.time) }}</time><small>{{ format(preview?.values.wellDepth) }}</small></div>
          </div>
        </div>
        <div v-for="group in visible" :key="group.name" class="track-cell signal-cell"
          :data-highlight="emphasized.some(key => group.keys.includes(key))"
          :data-muted="emphasized.length > 0 && !emphasized.some(key => group.keys.includes(key))">
          <div class="track-heading">
            <button type="button" class="track-name" :title="`突出 ${group.name}`" :aria-pressed="emphasized.some(key => group.keys.includes(key))" @click="emit('highlight', group.keys)">{{ group.name }}</button>
            <button v-for="(key, index) in group.keys" :key="key" class="track-value" type="button" :data-secondary="index === 1"
              :aria-label="`${signals[key].label}量程`"
              :aria-description="frame ? `${readout} ${format(preview?.values[key])} ${signals[key].unit}，下限 ${scales[key][0]}，上限 ${scales[key][1]}` : undefined" :title="frame || bounds[key] ? scaleTitle(key) : '设置量程'"
              :style="{ '--trace': signals[key].color[theme === 'dark' ? 1 : 0] }" @click="emit('scale', key)">
              <span class="trace-caption"><i class="channel-line" aria-hidden="true"></i><span>{{ signals[key].label }}</span><small>{{ signals[key].unit }}</small></span>
              <b class="trace-reading">{{ format(preview?.values[key]) }}</b>
              <span class="trace-scale" aria-hidden="true"><span>{{ frame || bounds[key] ? scales[key][0] : '—' }}</span><i></i><span>{{ frame || bounds[key] ? scales[key][1] : '—' }}</span></span>
            </button>
          </div>
          <div class="track-plot" @pointermove="hover = point($event)" @pointerleave="hover = undefined" @click="pin">
            <i v-for="(band,i) in highlighted" :key="i" class="alarm-band" :data-warning="band.warning" :style="{ top: band.top + '%', height: band.height + '%' }"></i>
            <i v-for="mark in marked.filter(mark => mark.kind !== 'peak')" :key="mark.item.id" class="event-datum" :style="{top:mark.top+'%'}" aria-hidden="true"></i>
            <Chart v-if="frame" :option="group.plot" :label="`${group.name}纵向测量曲线`" />
            <div class="trace-points" aria-hidden="true">
              <i v-for="(key, index) in group.keys" v-show="dot(key) !== undefined" :key="key" :data-secondary="index === 1"
                :style="{ left: dot(key) + '%', '--trace': signals[key].color[theme === 'dark' ? 1 : 0] }"></i>
            </div>
          </div>
        </div>
        <div class="track-cell marker-cell">
          <div class="track-heading ruler-heading"><h3>事件轨</h3><small>起点 / 峰值</small></div>
          <div class="track-plot">
            <button v-for="mark in marked" :key="mark.item.id + mark.kind" class="event-pin" type="button"
              :data-kind="mark.kind" :data-grade="mark.item.peakLevel"
              :style="{ top: 'clamp(10px, ' + mark.top + '%, calc(100% - 10px))' }"
              :aria-label="mark.item.name + ' ' + mark.label + ' ' + clock(mark.time)"
              :title="mark.item.name + ' · ' + mark.label + ' ' + clock(mark.time)"
              @click="emit('event', mark.item.id, mark.time)">{{ mark.label }}<b v-if="mark.kind !== 'start'"> L{{ mark.item.peakLevel }}</b></button>
          </div>
        </div>
      </div>
      <p v-if="!frame" class="curve-waiting-label" role="status">{{ waitingLabel }}</p>
    </div>
    <div v-else class="curves-empty"><p>当前专题暂无启用通道</p><ElButton :icon="Setting" @click="emit('config')">轨道配置</ElButton></div>
    <Teleport defer to="#monitor-replay-dock">
    <div class="curve-toolbar">
      <div class="window-tools"><span class="tool-label">时间窗</span>
        <ElSegmented :model-value="range" :options="ranges" :disabled="frozen" size="small" aria-label="时间窗口" @update:model-value="emit('zoom', Number($event))" />
        <ElButton :icon="Plus" size="small" title="放大时间窗" aria-label="放大时间窗" :disabled="frozen || range === 5" @click="zoom(-1)" />
        <ElButton :icon="Minus" size="small" title="缩小时间窗" aria-label="缩小时间窗" :disabled="frozen || range === 30" @click="zoom(1)" />
      </div>
      <div class="track-tools">
        <ElButton :icon="frozen ? Unlock : Lock" size="small" :aria-pressed="frozen" :disabled="!frame" @click="emit('freeze')">{{ frozen ? '解除冻结' : '冻结' }}</ElButton>
        <ElButton :icon="Aim" size="small" :disabled="!frame || !events.length" @click="emit('reset')">回到事件</ElButton>
        <ElButton :icon="Setting" size="small" title="轨道配置" aria-label="轨道配置" @click="emit('config')" />
      </div>
    </div>
    <footer v-if="frame && lastFrame" class="curve-footer">
      <span><i></i>{{ readout }} <b>{{ clock(preview?.time ?? hoverAt ?? frame.time) }}</b><span v-if="hover !== undefined"> · 选点 {{ clock(frame.time) }}</span></span>
      <div class="archive-navigation">
        <label for="record-seek">测点索引</label>
        <time>{{ clock(archiveStart) }}</time>
        <div class="archive-strip">
          <i :style="{ left: archivePosition(window.start) + '%', width: (archivePosition(window.end)-archivePosition(window.start))+'%' }"></i>
          <b v-for="item in archiveEvents" :key="item.id" :style="{left:archivePosition(sourceAt(item.peakTime))+'%'}"></b>
          <em :style="{left:archivePosition(frame.at)+'%'}"></em>
          <input id="record-seek" type="range" :min="archiveStart" :max="lastFrame.at" step="1000" :value="frame.at" :disabled="frozen"
            :aria-valuetext="clock(frame.time)" @input="seek" @keydown="seekKey" />
        </div>
      </div>
      <span><button type="button" class="latest-sample" @click="hover = undefined; emit('latest')">末次实测 <b>{{ clock(lastFrame.time) }}</b></button> · {{ window.rows.length }} 点<b v-if="frozen"> · 已冻结</b></span>
    </footer>
    <footer v-else class="curve-footer"><span>选点 —</span><span>末次实测 —</span></footer>
    </Teleport>
  </section>
</template>
