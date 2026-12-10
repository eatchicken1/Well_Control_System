<script setup lang="ts">
import { computed } from 'vue';
import { sourceAt, changeText, clock, evidenceChannels, format, type signals, type Evidence, type Frame, type Signal } from './model';

const props = defineProps<{frame:Frame; records:Frame[]; signals:typeof signals; observations:[Signal,Evidence][]}>();
const emit = defineEmits<{ focus:[key:Signal, time:string] }>();
const span = computed(() => {
  const first=props.records[0].at, last=props.records.at(-1)!.at;
  const recorded=sourceAt(props.observations[0]?.[1].observationTime);
  const centre=Number.isFinite(recorded) ? Math.max(first,Math.min(last,recorded)) : props.frame.at;
  return {start:Math.max(first,centre-120_000),end:Math.min(last,centre+45_000)};
});
const traces = computed(() => {
  const { start,end } = span.value;
  const rows = props.records.filter(row=>row.at>=start && row.at<=end);
  return props.observations.map(([key,item])=>{
    const values = rows.flatMap(row=>row.values[key] == null ? [] : [row.values[key]!]);
    const low = Math.min(...values), high = Math.max(...values);
    let previous = -Infinity;
    const segments: string[] = [];
    for (const row of rows) {
      const v = row.values[key];
      if (v == null) { previous = -Infinity; continue; }
      const x = 100*(row.at-start)/Math.max(1,end-start);
      const y = high===low ? 14 : 26-23*(v-low)/(high-low);
      segments.push((row.at-previous>30_000?'M':'L')+x.toFixed(2)+' '+y.toFixed(2));
      previous=row.at;
    }
    return {key,item,low,high,path:segments.join(' ')};
  });
});
const cursor = computed(()=>100*(props.frame.at-span.value.start)/Math.max(1,span.value.end-span.value.start));
</script>
<template>
  <section class="event-traces" aria-label="证据窗口与原始曲线">
    <div class="section-line"><h4>证据窗口对照</h4><span>CST</span></div>
    <button v-for="t in traces" :key="t.key" type="button" :aria-label="'定位'+signals[t.key].label+'证据'"
      @click="emit('focus',evidenceChannels[t.item.channel] || t.key,t.item.observationTime)">
      <span><strong>{{ signals[t.key].label }}</strong><b>{{ changeText(t.item) }}</b></span>
      <span class="mini-plot" :style="{'--trace-color':'light-dark('+signals[t.key].color[0]+','+signals[t.key].color[1]+')'}"><svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 14h100" class="mini-rule"/><path :d="t.path" fill="none" :style="{stroke:'var(--trace-color)'}"/>
        <path v-if="cursor>=0 && cursor<=100" :d="'M'+cursor+' 0v28'" class="mini-cursor"/>
      </svg><small>{{ Number.isFinite(t.low) ? format(t.low)+'–'+format(t.high)+' '+signals[t.key].unit : '无测点' }}</small></span>
    </button>
    <div class="mini-times"><time>{{ clock(span.start) }}</time><time>{{ clock(span.end) }}</time></div>
  </section>
</template>
