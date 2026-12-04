<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { init, use, type EChartsType } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import type { EChartsOption } from 'echarts';

use([LineChart, GridComponent, TooltipComponent, SVGRenderer]);
const props = defineProps<{ option: EChartsOption; label: string }>();
const element = ref<HTMLElement>();
let chart: EChartsType | undefined;
let resize: ResizeObserver | undefined;
function refresh() {
  chart?.setOption(props.option, { notMerge: true });
}
onMounted(() => {
  if (!element.value) return;
  chart = init(element.value, undefined, { renderer: 'svg' });
  refresh();
  resize = new ResizeObserver(() => chart?.resize());
  resize.observe(element.value);
});
watch(() => props.option, refresh, { flush: 'post' });
onBeforeUnmount(() => { resize?.disconnect(); chart?.dispose(); });
</script>

<template>
  <div ref="element" class="chart-canvas" role="img" :aria-label="label" />
</template>
