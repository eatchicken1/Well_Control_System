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
let drawFrame = 0;
let updateOptions = false;
let updateSize = false;
function scheduleDraw() {
  if (drawFrame) return;
  drawFrame=requestAnimationFrame(()=>{
    drawFrame=0;
    if (!element.value?.clientWidth || !element.value.clientHeight) return;
    if (updateSize) chart?.resize();
    if (updateOptions) chart?.setOption(props.option,{notMerge:true});
    updateOptions=false;
    updateSize=false;
  });
}
onMounted(() => {
  if (!element.value) return;
  chart = init(element.value, undefined, { renderer: 'svg' });
  updateOptions=true;
  scheduleDraw();
  resize = new ResizeObserver(() => { updateSize=true; scheduleDraw(); });
  resize.observe(element.value);
});
watch(() => props.option, () => { updateOptions=true; scheduleDraw(); }, { flush:'post' });
onBeforeUnmount(() => { cancelAnimationFrame(drawFrame); resize?.disconnect(); chart?.dispose(); });
</script>

<template>
  <div ref="element" class="chart-canvas" role="img" :aria-label="label" />
</template>
