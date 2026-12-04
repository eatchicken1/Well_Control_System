<script setup lang="ts">
import EventTrace from './EventTrace.vue';
import { computed } from 'vue';
import { Aim, ArrowRight, Bell } from '@element-plus/icons-vue';
import { ElButton } from 'element-plus';
import { clock, events, evidenceChannels, records, risk, type Frame, type EventRecord, type Evidence, type Signal } from './model';

const props = defineProps<{ event?: EventRecord; frame:Frame; live: boolean; analysisHref?: string }>();
const emit = defineEmits<{ locate: [event: EventRecord, time?: string]; focus:[key:Signal,time:string]; analysis: [event: MouseEvent] }>();
const peak = computed(() => records.find(row => row.time === props.event?.peakTime));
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
      <small v-if="!live" class="panel-clock">CST</small>
    </header>
    <section v-if="event && !live" class="event-summary" aria-labelledby="summary-title">
      <div class="alarm-heading"><span class="grade" :data-grade="event.peakLevel">L{{ event.peakLevel }} {{ risk[event.peakLevel] }}</span><small>事件峰值等级</small></div>
      <h3 id="summary-title">{{ event.name }}</h3>
      <p v-if="peak?.event.status" class="alarm-type">{{ peak.event.status }}</p>
      <ol class="event-sequence" aria-label="事件时间">
        <li><span>起点</span><button type="button" :title="'定位起点 ' + clock(event.start)" @click="emit('locate',event,event.start)">{{ clock(event.start) }}</button></li>
        <li class="peak-step"><span>峰值</span><button type="button" :title="'定位峰值 ' + clock(event.peakTime)" @click="emit('locate',event,event.peakTime)">{{ clock(event.peakTime) }}</button></li>
        <li><span>结束</span><time v-if="event.resolvedAt" :datetime="event.resolvedAt">{{ clock(event.resolvedAt) }}</time><small v-else>回放末未记录</small></li>
      </ol>
      <div class="confirm-meta"><span>确认状态</span><span>无确认记录</span></div>
      <EventTrace v-if="observations.length" :event="event" :frame="frame" :observations="observations" @focus="(key,time)=>emit('focus',key,time)"/>
      <ElButton :icon="Aim" class="event-locate" @click="emit('locate', event)">定位到曲线</ElButton>
    </section>
    <section v-else class="event-summary event-empty">
      <h3>{{ live ? '等待实时事件' : '选点无异常事件' }}</h3>
    </section>
    <section v-if="!live" class="monitor-event-log" aria-labelledby="monitor-event-log-title">
      <div class="section-line"><h3 id="monitor-event-log-title">最近事件</h3><span>{{ events.length }} 条</span></div>
      <ol>
        <li v-for="item in events" :key="item.id">
          <button type="button" class="monitor-event-row" :aria-current="item.id === event?.id ? 'true' : undefined" @click="emit('locate', item)">
            <time :datetime="item.peakTime">{{ clock(item.peakTime) }}</time>
            <span class="grade" :data-grade="item.peakLevel">L{{ item.peakLevel }}</span>
            <strong>{{ item.name }}</strong>
            <ArrowRight aria-hidden="true" />
          </button>
        </li>
      </ol>
    </section>
    <footer v-if="analysisHref" class="monitor-event-footer">
      <a class="analysis-link" :href="analysisHref" @click="emit('analysis', $event)">查看井控分析 <ArrowRight aria-hidden="true" /></a>
    </footer>
  </aside>
</template>
