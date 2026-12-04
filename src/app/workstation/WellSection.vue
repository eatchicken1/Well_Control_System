<script setup lang="ts">
import { computed, ref } from 'vue';
import SurfaceCircuit from './SurfaceCircuit.vue';
import { ElSegmented } from 'element-plus';
import { format, pumps, type Frame } from './model';
import type { WellSectionProfile } from './wellProfile';

const props = defineProps<{ frame: Frame; wellId: string; profile?: WellSectionProfile; samples: Frame[]; playing: boolean; channel: 'spp' | 'poolRaw' }>();
const emit = defineEmits<{ channel: [value: 'spp' | 'poolRaw'] }>();
const view = ref('full');
const flow = ref(true);
const selectedName = ref('技术套管');
const depth = computed(() => props.frame.values.wellDepth);
const bit = computed(() => {
  const value = props.frame.values.bitDepth;
  return value == null || depth.value == null || value < 0 || value > depth.value ? null : value;
});
const bitGap = computed(() => depth.value == null || bit.value == null ? null : depth.value - bit.value);
const casings = computed(() => (props.profile?.casings ?? []).map((item,index,all) => ({
  ...item, drawWidth: 36+(all.length-index-1)*9,
})));
const selected = computed(() => casings.value.find(item => item.name === selectedName.value) ?? casings.value.at(-1));
const knownHole = computed(() => props.profile?.openHoleMm != null && (depth.value ?? 0) > (casings.value.at(-1)?.shoe ?? Infinity));
const shoe = computed(() => casings.value.at(-1)?.shoe ?? 0);
const plotTop = 78;
const plotBottom = 523;
const center = 178;
const bottomMode = computed(() => view.value === 'bottom');
const localRange = computed(() => {
  const bits = props.samples.flatMap(row => row.values.bitDepth == null ? [] : [row.values.bitDepth]);
  const depths = props.samples.flatMap(row => row.values.wellDepth == null ? [] : [row.values.wellDepth]);
  const min = Math.max(0,Math.floor((Math.min(bit.value ?? depth.value ?? 0,...bits)-4)/5)*5);
  const max = Math.max(min+5,Math.ceil((Math.max(depth.value ?? 0,...depths)+3)/5)*5);
  const major = Math.max(5,Math.ceil((max-min)/35)*5);
  return {min,max,major,minor:major/5};
});
const range = computed(() => bottomMode.value ? localRange.value : {
  min:0, max:Math.max(1000,Math.ceil((depth.value ?? 0)/500)*500), major:1000, minor:250,
});
function insetY(md: number) {
  return 2 + 36 * (md-localRange.value.min)/(localRange.value.max-localRange.value.min);
}
function y(value: number) {
  return plotTop + (value - range.value.min) / (range.value.max - range.value.min) * (plotBottom - plotTop);
}
const ticks = computed(() => {
  const { min, max, major, minor } = range.value;
  return Array.from({ length: Math.floor((max - min) / minor) + 1 }, (_, index) => ({
    depth: min + index * minor, major: index % Math.round(major / minor) === 0,
  }));
});
const wellY = computed(() => y(depth.value ?? 0));
const drillY = computed(() => bit.value == null ? null : y(bit.value));
const openY = computed(() => Math.max(plotTop, y(shoe.value)));
const labelY = (index:number) => 133 + index * Math.min(61,230 / Math.max(1,casings.value.length-1));
const bitLabel = computed(() => Math.min(wellY.value - 27, (drillY.value ?? wellY.value) - 13));
const bottomLabel = computed(() => Math.min(wellY.value + 30, plotBottom + 3));
// Conventional open-hole outline. Its lateral detail is schematic, never a caliper measurement.
function wall(side: number) {
  const n = Math.max(1, Math.ceil((wellY.value-openY.value)/13));
  return Array.from({length:n+1}, (_,i) => {
    const offset = [0,1,-1,2,0,-1,1][i%7];
    return [center + side*(32 + offset),openY.value+(wellY.value-openY.value)*i/n];
  });
}
function formationEdge(side: number) {
  const edge = wall(side);
  const outside = edge.map(([x, y]) => [x + side * 9, y]).reverse();
  return 'M' + [...edge, ...outside].map(point => point.join(' ')).join(' L') + ' Z';
}
const openPath = computed(() => {
  const edge = [...wall(-1),...wall(1).reverse()];
  return 'M'+edge.map(pt => pt.join(' ')).join(' L');
});
</script>

<template>
  <section class="well-plane engineering-plane" aria-labelledby="section-heading">
    <header class="engineering-heading"><h2 id="section-heading">井筒工程剖面</h2>
      <ElSegmented v-model="view" :options="[{label:'全井',value:'full'},{label:'井底放大',value:'bottom'}]" size="small" aria-label="剖面范围"/>
    </header>
    <dl class="depth-readout">
      <div><dt>井深</dt><dd>{{ format(depth) }} <small>m</small></dd></div>
      <div><dt>钻头深度</dt><dd>{{ format(bit) }} <small>m</small></dd></div>
      <div class="depth-gap"><dt>钻头离底</dt><dd>{{ format(bitGap) }} <small>m</small>
        <button v-if="!bottomMode && bitGap != null" type="button" class="inset-control" aria-label="放大井底局部剖面" title="放大井底局部剖面" @click="view='bottom'">      <svg viewBox="0 0 92 40" aria-hidden="true"><template v-if="bit != null && depth != null"><path :d="`M14 1V${insetY(depth)}h34V1 M23 1V${insetY(bit)-2}l3 2h9l3-2V1`" class="inset-body"/><path :d="`M38 ${insetY(bit)}h20m-4 0V${insetY(depth)}m-5 0h10`" class="draw-bracket"/></template></svg></button></dd></div>
    </dl>
    <figure v-if="depth != null" class="proof-figure" :data-flow="flow" :data-circulating="flow && playing && frame.operation.pumpState === 'Running'" :data-playing="playing">
      <svg class="proof-svg section-drawing" :viewBox="bottomMode ? '16 0 430 563' : '16 -36 430 597'" role="group" aria-labelledby="section-title section-desc">
        <title id="section-title">{{ wellId }} · {{ bottomMode ? '井底放大剖面' : '全井剖面' }}</title>
        <desc id="section-desc">按实测 MD 定位。钻柱内部泵入、环空返出为路径示意。选中套管可查看尺寸。</desc>
        <defs>
          <pattern id="section-wall" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M-1 1l2-2m-1 5 5-5m-1 6 2-2" class="cut-hatch"/></pattern>
          <pattern id="section-rock" width="12" height="17" patternUnits="userSpaceOnUse"><path d="m1 6 4-1m2 8 3-1" class="formation-bedding"/></pattern>
          <clipPath id="depth-clip"><rect x="66" :y="plotTop" width="204" :height="plotBottom-plotTop+1"/></clipPath>
        </defs>
        <SurfaceCircuit v-if="!bottomMode" :frame="frame" :samples="samples" :channel="channel" :flow="flow" @channel="emit('channel',$event)"/>
        <g v-else><text x="47" y="51" class="draw-title">井底局部</text><text x="47" y="73" class="draw-meta">{{ format(range.min) }} – {{ format(range.max) }} m MD</text></g>
        <text x="27" :y="plotTop-9" class="draw-meta">MD / m</text>
        <path :d="`M76 ${plotTop}V${plotBottom}`" class="draw-rule"/>
        <g v-for="t in ticks" :key="t.depth" :transform="`translate(0 ${y(t.depth)})`">
          <path :d="t.major?'M67 0h9':'M72 0h4'" class="draw-rule"/><path v-if="t.major" d="M77 0h185" class="draw-guide"/>
          <text v-if="t.major" x="61" y="4" text-anchor="end" class="draw-axis">{{ format(t.depth) }}</text>
        </g>
        <g clip-path="url(#depth-clip)">
          <g v-if="knownHole">
            <g v-for="side in [-1,1]" :key="side">
              <path :d="formationEdge(side)" class="formation-edge"/>
              <path :d="formationEdge(side)" fill="url(#section-rock)"/>
            </g>
            <path :d="openPath" class="raw-hole"/>
          </g>
          <rect :x="center-(casings.at(-1)?.drawWidth ?? 36)" :y="plotTop" :width="2*(casings.at(-1)?.drawWidth ?? 36)" :height="Math.max(0,openY-plotTop)" class="annular-space"/>
          <g v-for="c in casings" :key="c.name" :class="{inspected:c.name===selected?.name}">
            <g v-for="side in [-1,1]" :key="side" :transform="`translate(${center + c.drawWidth*side} 0) scale(${side} 1)`">
              <rect x="0" :y="y(c.top ?? 0)" width="8" :height="y(c.shoe)-y(c.top ?? 0)" fill="url(#section-wall)"/>
              <rect x="-3.5" :y="y(c.top ?? 0)" width="3.5" :height="y(c.shoe)-y(c.top ?? 0)" class="section-steel"/>
              <path :d="`M-3.5 ${y(c.shoe)-6}v6h11z`" class="shoe-tip"/>
            </g>
          </g>
          <g v-if="drillY != null">
            <rect x="169" :y="plotTop" width="18" :height="Math.max(0,drillY-plotTop-9)" class="string-shell"/>
            <rect x="174" :y="plotTop" width="8" :height="Math.max(0,drillY-plotTop-9)" class="string-bore"/>
            <g :transform="`translate(178 ${drillY})`" class="tool-bit"><path d="M-8-17H8v4l4 4 2 5-4 3-6 1h-8l-6-1-4-3 2-5 4-4z"/><path d="M-8-13H8 M-11-8l4 5 3 1m0-8 4 7m3-7 5 6m3-4 2 3"/></g>
            <g v-if="flow && drillY > plotTop+17 && (casings.length || knownHole)" class="path-overlay">
              <path :d="`M178 ${plotTop}V${drillY-12}`" class="flow-dashes pump-course"/>
              <g v-for="side in [-1,1]" :key="side" :transform="`translate(178 0) scale(${side} 1)`">
                <path :d="`M5 ${drillY-4}Q20 ${drillY+1} 21 ${drillY-10}V${plotTop}`" class="flow-dashes return-course"/>
              </g>
              <g v-for="f in [.19,.51,.83]" :key="f" :transform="`translate(0 ${plotTop+f*(drillY-plotTop-20)})`">
                <path d="m175 -3 3 5 3-5" class="draw-pump"/>
                <path d="m154 3 3-5 3 5m36 0 3-5 3 5" class="draw-return"/>
              </g>
            </g>
          </g>
        </g>
        <g v-if="!bottomMode">
          <g v-for="(c,i) in casings" :key="c.name" class="casing-callout" tabindex="0" role="button" :aria-label="'查看'+c.name+'资料'" :aria-pressed="selected?.name===c.name" @click="selectedName=c.name" @keydown.enter="selectedName=c.name" @keydown.space.prevent="selectedName=c.name">
            <path :d="`M${center+c.drawWidth+7} ${y(c.shoe)}H258L278 ${labelY(i)-5}h10`" class="draw-leader"/>
            <rect x="291" :y="labelY(i)-15" width="139" height="38" rx="2"/><text x="298" :y="labelY(i)" class="draw-label">{{ c.name }}</text>
            <text x="298" :y="labelY(i)+16" class="draw-meta">{{ format(c.shoe) }} m MD</text>
          </g>
          <path d="M187 255h102" class="draw-leader"/><text x="298" y="259" class="draw-meta">钻柱</text>
          <path d="M201 365h87" class="draw-leader"/><text x="298" y="369" class="draw-meta">环空</text>
        </g>
        <g v-if="bottomMode && knownHole"><path d="M212 199h76" class="draw-leader"/><text x="296" y="197" class="draw-label">裸眼</text><text x="296" y="215" class="draw-meta">Ø {{ format(profile?.openHoleMm) }} mm</text></g>
        <g v-if="drillY != null">
          <path :d="`M190 ${drillY}H253L275 ${bitLabel-4}h14`" class="draw-leader draw-pin"/>
          <text x="298" :y="bitLabel" class="draw-label">钻头</text><text x="298" :y="bitLabel+16" class="draw-meta">{{ format(bit) }} m</text>
          <g v-if="bottomMode && bitGap != null"><path :d="`M227 ${drillY}h10m-5 0V${wellY}m-5 0h10`" class="draw-bracket"/><text x="239" :y="(drillY+wellY)/2+5" class="draw-bracket-label">{{ format(bitGap) }} m</text></g>
        </g>
        <path :d="`M209 ${wellY}H251L275 ${bottomLabel-3}h14`" class="draw-leader"/><text x="298" :y="bottomLabel" class="draw-label">井底</text><text x="298" :y="bottomLabel+16" class="draw-meta">{{ format(depth) }} m</text>
        <text v-if="!bottomMode && knownHole" x="84" :y="Math.min(wellY+35,545)" class="draw-meta">裸眼 · Ø {{ format(profile?.openHoleMm) }} mm</text>
      </svg>
      <figcaption><button type="button" :aria-pressed="flow" @click="flow = !flow">循环路径示意</button><span class="line-key">泵入</span><span class="line-key return-key">环空返出</span><span>泵态 · {{ frame.operation.pumpState === 'Stopping' ? '停泵中' : pumps[frame.operation.pumpState] || '未知' }}</span></figcaption>
    </figure>
    <p v-else class="empty-section">当前选点无有效井深</p>
    <footer class="well-inspector">
      <template v-if="!bottomMode && selected">
        <div><h3>{{ selected.name }}</h3><span>井身资料 · 横向示意</span></div>
        <dl><div><dt>顶部 MD</dt><dd>{{ selected.top == null ? "未提供" : format(selected.top) + " m" }}</dd></div><div><dt>鞋深 MD</dt><dd>{{ format(selected.shoe) }} m</dd></div><div><dt>套管外径</dt><dd>{{ selected.outside == null ? "未提供" : format(selected.outside) + " mm" }}</dd></div></dl>
      </template>
      <template v-else><div><h3>{{ bottomMode ? '井底局部测量' : '井身结构' }}</h3><span>纵向按 MD · 横向示意</span></div>
        <p v-if="!bottomMode">暂无套管资料</p></template>
    </footer>
  </section>
</template>
