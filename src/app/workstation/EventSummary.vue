<script setup lang="ts">
import EventTrace from './EventTrace.vue';
import { computed } from 'vue';
import { Aim, ArrowRight, Bell } from '@element-plus/icons-vue';
import { ElButton } from 'element-plus';
import { clock, evidenceChannels, risk, type Frame, type signals, type EventRecord, type Evidence, type Signal } from './model';
import { pageHref } from './navigation';

const props = defineProps<{ event?: EventRecord; frame?:Frame; records:Frame[]; events:EventRecord[]; replay:boolean; signals:typeof signals; analysisHref?: string }>();
const emit = defineEmits<{ locate: [event: EventRecord, time?: string]; focus:[key:Signal,time:string] }>();
const peak = computed(() => props.records.findLast(row => row.eventId === props.event?.id &&
  row.at <= (props.frame?.at ?? Infinity) && row.event.comparisons.length) ??
  (props.frame?.eventId === props.event?.id ? props.frame : undefined));
const observations = computed(() => {
  const channels = new Map<Signal, Evidence>();
  for (const item of peak.value?.event.comparisons ?? []) {
    const key = evidenceChannels[item.channel];
    if (key && !channels.has(key)) channels.set(key, item);
  }
  return [...channels].slice(0, 3);
});
</script>

<template>
  <aside class="monitor-events pane" aria-labelledby="monitor-events-title">
    <header class="pane-header">
      <div><Bell aria-hidden="true" /><h2 id="monitor-events-title">监测事件</h2></div>
      <small  class="panel-clock">CST</small>
    </header>
    <section v-if="event" class="event-summary" aria-labelledby="summary-title">
      <div class="alarm-heading"><span class="grade" :data-grade="event.peakLevel">最高 L{{ event.peakLevel }} {{ risk[event.peakLevel] }}</span><small>{{ event.acknowledged ? '已确认' : '未确认' }}</small></div>
      <h3 id="summary-title">{{ event.name }}</h3>
      <p v-if="peak?.event.status" class="alarm-type">{{ peak.event.status }}</p>
      <ol class="event-sequence" aria-label="事件时间">
        <li><span>起点</span><button type="button" :title="'定位起点 ' + clock(event.start)" @click="emit('locate',event,event.start)">{{ clock(event.start) }}</button></li>
        <li v-if="event.peakTimeKnown" class="peak-step"><span>峰值</span><button type="button" :title="'定位峰值 ' + clock(event.peakTime)" @click="emit('locate',event,event.peakTime)">{{ clock(event.peakTime) }}</button></li>
        <li><span>结束</span><time v-if="event.resolvedAt" :datetime="event.resolvedAt">{{ clock(event.resolvedAt) }}</time><small v-else>暂无结束记录</small></li>
      </ol>
      <EventTrace v-if="frame && observations.length && records.length" :records="records" :signals="signals" :event="event" :frame="frame" :observations="observations" @focus="(key,time)=>emit('focus',key,time)"/>
      <ElButton :icon="Aim" class="event-locate" @click="emit('locate', event)">定位到曲线</ElButton>
    </section>
    <section v-else class="event-summary event-empty">
      <h3>{{ frame ? '选点无异常事件' : '等待数据' }}</h3>
    </section>
    <section  class="monitor-event-log" aria-labelledby="monitor-event-log-title">
      <div class="section-line"><h3 id="monitor-event-log-title">{{ replay ? '本次回放事件' : '最近实时事件' }}</h3><span>{{ events.length }} 条</span></div>
      <ol>
        <li v-for="item in events" :key="item.id">
          <a class="monitor-event-row" :data-selected="item.id===event?.id" :href="pageHref('event',{id:item.reviewId || item.id})">
            <time :datetime="item.start">{{ clock(item.start) }}</time>
            <span class="grade" :data-grade="item.peakLevel">L{{ item.peakLevel }}</span>
            <strong>{{ item.name }}</strong>
            <ArrowRight aria-hidden="true" />
          </a>
        </li>
      </ol>
    </section>
    <footer v-if="analysisHref" class="monitor-event-footer">
      <a class="analysis-link" :href="analysisHref">查看井控分析 <ArrowRight aria-hidden="true" /></a>
    </footer>
  </aside>
</template>
