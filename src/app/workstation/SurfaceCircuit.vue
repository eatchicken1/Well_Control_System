<script setup lang="ts">
import { computed } from 'vue';
import { format, type Frame } from './model';

const props = defineProps<{ frame: Frame; samples: Frame[]; channel: 'spp' | 'poolRaw'; flow: boolean }>();
const emit = defineEmits<{ channel: [value: 'spp' | 'poolRaw'] }>();

// A calibrated window on the total volume. No tank capacity or measured level is available.
const pitScale = computed(() => {
  const values = props.samples.map(row => row.values.poolRaw).filter((v): v is number => v != null && Number.isFinite(v) && v >= 0);
  if (!values.length) return null;
  const low = Math.min(...values), high = Math.max(...values);
  const step = 10 ** Math.floor(Math.log10(Math.max(1, high - low)));
  const min = Math.max(0, Math.floor(low / step) * step);
  return { min, max: Math.max(min + step, Math.ceil(high / step) * step) };
});
const pitY = computed(() => {
  const scale = pitScale.value, v = props.frame.values.poolRaw;
  if (!scale || v == null || !Number.isFinite(v) || v < 0) return null;
  return 84 - 36 * (v - scale.min) / (scale.max - scale.min);
});
</script>

<template>
  <g class="surface-assembly">
    <title>典型地面循环接管示意。池体积采用当前时间窗标尺。</title>
    <g class="surface-instrument" :aria-pressed="channel==='spp'" role="button" tabindex="0" aria-label="对照立管压力"
       @click="emit('channel','spp')" @keydown.enter="emit('channel','spp')" @keydown.space.prevent="emit('channel','spp')">
      <rect x="29" y="-30" width="110" height="33" rx="2"/>
      <text x="36" y="-16" class="instrument-label">立管压力</text>
      <text x="36" y="1" class="instrument-number">{{ format(frame.values.spp) }}<tspan class="instrument-unit"> MPa</tspan></text>
    </g>
    <!-- Section through the return housing. The far-side connection is behind the string. -->
    <path d="M148 19h60v8l-7 8v6h-46v-6l-7-8z" class="head-cavity"/>
    <path d="M148 17h7v9l5 8v10h-7V34l-5-7z M208 17h-7v9l-5 8v10h7V34l5-7z" class="head-metal"/>
    <path d="M201 21h16v9h-18" class="head-cavity"/>
    <path d="M157 43v-9q0-9 9-9h30" class="back-bore"/>
    <path d="M169 7h18v71h-18z" class="string-shell"/>
    <path d="M174 7h8v71h-8z" class="string-bore"/>
    <path d="M166 5h24v6h-24z" class="head-metal"/>
    <g v-for="side in [-1,1]" :key="side" :transform="`translate(178 0) scale(${side} 1)`">
      <path d="M22 40h9v8l5 6v11l6 7v4H22z" class="head-metal"/>
      <path d="M24 47h4l5 8v9h-9z" fill="url(#section-wall)"/>
      <path d="M22 40h13v4H22z M22 72h24v5H22z" class="head-flange"/>
      <path d="M39 70v9m-2-8h4m-4 7h4" class="flange-stud"/>
    </g>
    <path d="M122 78h112" class="draw-rule"/>
    <g class="permanent-pipe">
      <path d="M62 15h74q8 0 8-8V2q0-5 6-5h20q8 0 8 9v8"/>
      <path d="M214 25h15l37 8h16"/>
    </g>
    <g class="pipe-bore">
      <path d="M62 15h74q8 0 8-8V2q0-5 6-5h20q8 0 8 9v8"/>
      <path d="M214 25h15l37 8h16"/>
    </g>
    <path d="M89 10V1 M68 10v10m3-10v10 M217 19v12m3-12v12" class="draw-rule"/>
    <text x="225" y="12" class="pipe-label">返出管线</text>
    <g v-if="flow" class="path-overlay">
      <path d="M62 15h74q8 0 8-8V2q0-5 6-5h20q8 0 8 9v71" class="flow-dashes pump-course"/>
      <path d="M157 78V34q0-9 9-9h4 m16 0h12 M199 78V33q0-8 8-8h22l37 8h16" class="flow-dashes return-course"/>
      <path d="m110 12 5 3-5 3" class="draw-pump"/>
      <path d="m154 65 3-5 3 5m36 0 3-5 3 5m49-35 5 4-6 2" class="draw-return"/>
    </g>
    <!-- Screen and mud tank are schematic surface equipment, not an installed inventory. -->
    <path d="m278 28 24 6-2 5-24-6z M280 34l5 9h8l4-6 M286 43v4l8 5" class="head-flange"/>
    <path d="m282 30-2 3m7-2-2 3m7-2-2 3m7-2-2 3" class="draw-rule"/>
    <g class="surface-instrument pit-instrument" :aria-pressed="channel==='poolRaw'" role="button" tabindex="0"
       aria-label="对照总池体积" @click="emit('channel','poolRaw')" @keydown.enter="emit('channel','poolRaw')" @keydown.space.prevent="emit('channel','poolRaw')">
      <title>总池体积 · 窗口刻度为 m³，点击对照体积趋势</title>
      <rect x="301" y="-30" width="124" height="33" rx="2"/>
      <text x="308" y="-16" class="instrument-label">总池体积</text>
      <text x="308" y="1" class="instrument-number">{{ pitY == null ? '—' : format(frame.values.poolRaw) }}<tspan class="instrument-unit"> m³</tspan></text>
      <g transform="translate(0 -1)">
      <path d="M285 48v41h93V44" class="tank-interior"/>
      <svg v-if="pitY != null" y="47" x="287" width="89" height="41" overflow="hidden">
        <g class="pit-sample" :style="{transform:`translateY(${pitY-47}px)`}">
          <rect width="89" height="41" class="pit-fill"/><path d="M0 1h89" class="pit-meniscus"/>
        </g>
      </svg>
      <path d="M283 47v44h97V43m-100 4h8m88-4h7 M289 91v5h8v-5m69 0v5h8v-5 M301 89v-5m15 5v-5m15 5v-5m15 5v-5" class="tank-steel"/>
      <template v-if="pitScale">
        <path d="M385 48v36m0-36h5m-5 9h3m-3 9h5m-5 9h3m-3 9h5" class="draw-rule"/>
        <text x="394" y="52" class="tank-tick">{{ pitScale.max }}</text><text x="394" y="87" class="tank-tick">{{ pitScale.min }}</text>
      </template>
      </g>
      <text x="285" y="108" class="instrument-label">{{ pitY == null ? '池量缺测' : '窗口量程 · m³' }}</text>
    </g>
  </g>
</template>
