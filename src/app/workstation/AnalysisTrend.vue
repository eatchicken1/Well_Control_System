<script setup lang="ts">
import { computed } from 'vue';
import Chart from './Chart.vue';
import { responseTrend } from './charts';
import { sourceAt, clock, type Frame, type Palette } from './model';
const props = defineProps<{ rows: Frame[]; theme: Palette; channel: 'spp' | 'poolRaw'; marker: { time: string; label: string }; label: string }>();
const emit = defineEmits<{seek:[at:number]}>();
function select(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const x = (event.clientX-rect.left-43)/(rect.width-55);
  if (x>=0 && x<=1 && props.rows.length) emit('seek',props.rows[0].at+x*(props.rows.at(-1)!.at-props.rows[0].at));
}
const option = computed(() => responseTrend(props.rows, props.theme, props.channel));
const fraction = computed(() => {
  const first = props.rows[0]?.at, last = props.rows.at(-1)?.at, time = sourceAt(props.marker.time);
  if (first == null || last == null || time < first || time > last) return null;
  // A single source point has no elapsed time axis.
  return last === first ? null : (time - first) / (last - first);
});
</script>

<template>
  <div class="aligned-trend" @click="select">
    <Chart :option="option" :label="label"/>
    <div v-if="fraction != null" class="trend-overlay" aria-hidden="true">
      <span :style="{left: fraction * 100 + '%'}"><b :class="{ preceding: fraction > .58 }">{{ marker.label }} {{ clock(marker.time) }}</b></span>
    </div>
  </div>
</template>
