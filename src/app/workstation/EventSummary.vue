<script setup lang="ts">
import EventTrace from './EventTrace.vue';
import { computed } from 'vue';
import { Aim, ArrowRight, Bell } from '@element-plus/icons-vue';
import { clock, evidenceChannels, type Frame, type signals, type EventRecord, type Evidence, type Signal } from './model';
import { pageHref } from './navigation';
import { displayedDuration, eventStateLabels, isTerminal } from './eventPresentation';

const props = defineProps<{ event?: EventRecord; frame?:Frame; records:Frame[]; events:EventRecord[]; replay:boolean; signals:typeof signals }>();
const emit = defineEmits<{ locate: [event: EventRecord, time?: string]; focus:[key:Signal,time:string] }>();
const observed = computed(() => props.records.findLast(row => row.eventId === props.event?.id &&
  row.at <= (props.frame?.at ?? Infinity) && row.event.comparisons.length) ??
  (props.frame?.eventId === props.event?.id ? props.frame : undefined));
const observations = computed(() => {
  const channels = new Map<Signal, Evidence>();
  for (const item of observed.value?.event.comparisons ?? []) {
    const key = evidenceChannels[item.channel];
    if (key && !channels.has(key)) channels.set(key, item);
  }
  return [...channels].slice(0, 3);
});
const summaryEvents = computed(() => props.events.filter(item => !isTerminal(item.state)));
const detailHref = (item: EventRecord) => item.reviewId ? pageHref('event', {id:item.reviewId}) : undefined;
</script>

<template>
  <aside class="monitor-events pane" aria-labelledby="monitor-events-title">
    <header class="pane-header">
      <div><Bell aria-hidden="true" /><h2 id="monitor-events-title">监测事件</h2></div>
      <small  class="panel-clock">CST</small>
    </header>
    <section v-if="event" class="event-summary" aria-labelledby="summary-title">
      <div class="alarm-heading"><span class="incident-state" :data-state="event.state">{{ eventStateLabels[event.state] }}</span><small v-if="event.reviewId && !replay">{{ event.acknowledged ? '已确认' : '未确认' }}</small></div>
      <h3 id="summary-title">{{ event.name }}</h3>
      <dl class="event-level-facts">
        <div><dt>当前等级</dt><dd><span class="grade" :data-grade="event.currentLevel ?? 'unknown'">{{ event.currentLevel == null ? '—' : 'L'+event.currentLevel }}</span></dd></div>
        <div><dt>最高等级</dt><dd><span class="grade" :data-grade="event.peakLevel">L{{ event.peakLevel }}</span></dd></div>
        <div><dt>持续</dt><dd>{{ displayedDuration(event) }}</dd></div>
      </dl>
      <ol class="event-sequence" aria-label="事件时间">
        <li><span>起点</span><button type="button" :title="'定位起点 ' + clock(event.start)" @click="emit('locate',event,event.start)">{{ clock(event.start) }}</button></li>
        <li v-if="event.peakTimeKnown" class="peak-step"><span>峰值</span><button type="button" :title="'定位峰值 ' + clock(event.peakTime)" @click="emit('locate',event,event.peakTime)">{{ clock(event.peakTime) }}</button></li>
        <li v-if="event.resolvedAt"><span>结束</span><button type="button" @click="emit('locate',event,event.resolvedAt)">{{ clock(event.resolvedAt) }}</button></li>
        <li v-else-if="event.lastObservedAt && event.lastObservedAt!==event.start"><span>最近观测</span><button type="button" @click="emit('locate',event,event.lastObservedAt)">{{ clock(event.lastObservedAt) }}</button></li>
      </ol>
      <EventTrace v-if="frame && observations.length && records.length" :records="records" :signals="signals" :frame="frame" :observations="observations" @focus="(key,time)=>emit('focus',key,time)"/>
      <div class="incident-actions">
        <button type="button" @click="emit('locate',event)"><Aim aria-hidden="true" />定位曲线</button>
        <a v-if="detailHref(event)" :href="detailHref(event)">事件详情<ArrowRight aria-hidden="true" /></a>
      </div>
    </section>
    <section v-else class="event-summary event-empty">
      <h3>{{ frame ? '选点无事件' : '等待数据' }}</h3>
      <button v-if="summaryEvents.length" class="current-incident-link" type="button" @click="emit('locate', summaryEvents[0])">
        {{ summaryEvents.length }} 条事件仍在跟踪 <ArrowRight aria-hidden="true" />
      </button>
    </section>
    <section  class="monitor-event-log" aria-labelledby="monitor-event-log-title">
      <div class="section-line"><h3 id="monitor-event-log-title">{{ replay ? '本次回放事件' : '最近实时事件' }}</h3><span>{{ events.length }} 条</span></div>
      <p v-if="!events.length" class="event-log-empty">{{ replay ? '当前回放尚无事件记录' : '暂无实时事件记录' }}</p>
      <ol v-else>
        <li v-for="item in events" :key="item.id" class="incident-log-item" :data-selected="item.id===event?.id">
          <button class="monitor-event-row incident-log-select" type="button" :aria-pressed="item.id===event?.id" @click="emit('locate',item)">
            <span class="incident-log-title"><strong>{{ item.name }}</strong><span class="grade" :data-grade="item.peakLevel">L{{ item.peakLevel }}</span></span>
            <span class="incident-log-meta"><time :datetime="item.start">{{ clock(item.start) }}</time><span>{{ eventStateLabels[item.state] }}</span><span>{{ displayedDuration(item) }}</span></span>
          </button>
          <a v-if="detailHref(item)" class="incident-log-detail" :href="detailHref(item)" :aria-label="`查看${item.name}详情`" title="事件详情"><ArrowRight aria-hidden="true" /></a>
        </li>
      </ol>
    </section>
  </aside>
</template>
