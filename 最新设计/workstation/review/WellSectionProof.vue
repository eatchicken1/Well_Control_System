<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElSegmented } from 'element-plus';
import { format, pumps, type Frame } from '../src/model';
import { fengshenProfile } from '../src/wellProfile';

const props = defineProps<{ frame: Frame }>();
const view = ref('full');
const focus = ref('structure');
const depth = computed(() => props.frame.values.wellDepth);
const bit = computed(() => {
  const value = props.frame.values.bitDepth;
  return value == null || depth.value == null || value < 0 || value > depth.value ? null : value;
});
const bitGap = computed(() => depth.value == null || bit.value == null ? null : depth.value - bit.value);
const casings = computed(() => fengshenProfile.casings.filter(item => (depth.value ?? 0) > item.installedAfterDepth));
const shoe = computed(() => casings.value.at(-1)?.shoe ?? 0);
const plotTop = 112;
const plotBottom = 570;
const center = 263;
const bottomMode = computed(() => view.value === 'bottom');
const range = computed(() => {
  const end = depth.value ?? 0;
  if (!bottomMode.value) return { min: 0, max: Math.max(1000, Math.ceil(end / 1000) * 1000), major: 1000, minor: 250 };
  const min = Math.max(0, Math.floor(((bit.value ?? end) - 12) / 5) * 5);
  const max = Math.max(min + 5, Math.ceil((end + 8) / 5) * 5);
  const major = Math.max(5, Math.ceil((max - min) / 35) * 5);
  return { min, max, major, minor: major / 5 };
});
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
const size = (diameter: number) => diameter * .107 + 13;
const casingLabelY = [153, 216, 344, 399];
const bitLabel = computed(() => Math.min(wellY.value - 30, (drillY.value ?? wellY.value) - 13));
const bottomLabel = computed(() => Math.min(wellY.value + 29, plotBottom + 4));
const notes = {
  structure: '套管鞋深来自井身资料。裸眼边界按选点井深截取。',
  flow: '蓝线为钻柱泵入，青线为环空返出。箭头标示循环方向。',
  bottom: '井深与钻头深度来自同一回放帧，离底距离为两者之差。',
};
function choose(part: keyof typeof notes) {
  focus.value = part;
  view.value = part === 'bottom' ? 'bottom' : 'full';
}
</script>

<template>
  <section class="proof-module" aria-labelledby="proof-title">
    <header class="proof-header">
      <div><h2 id="proof-title">主井筒剖面</h2><span>丰深1 <i></i> 测量井深 MD</span></div>
      <ElSegmented :model-value="view" :options="[{label:'全井',value:'full'},{label:'井底放大',value:'bottom'}]"
        size="small" aria-label="剖面范围" @update:model-value="choose($event === 'bottom' ? 'bottom' : 'structure')" />
    </header>
    <dl class="proof-readouts">
      <div><dt>井深</dt><dd>{{ format(depth) }} <small>m</small></dd></div>
      <div><dt>钻头深度</dt><dd>{{ format(bit) }} <small>m</small></dd></div>
      <div><dt>钻头离底</dt><dd>{{ format(bitGap) }} <small>m</small></dd></div>
    </dl>
    <figure v-if="depth != null" class="proof-figure" :data-focus="focus">
      <svg class="proof-svg" viewBox="0 0 575 615" role="img" aria-labelledby="section-title section-desc">
        <title id="section-title">{{ bottomMode ? '丰深1井底放大剖面' : '丰深1全井剖面' }}</title>
        <desc id="section-desc">井深 {{ format(depth) }} 米，钻头深度 {{ format(bit) }} 米，钻头离底 {{ format(bitGap) }} 米。</desc>
        <defs>
          <pattern id="rock-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(37)">
            <path d="M0 0V8" class="draw-hatch" />
          </pattern>
          <marker id="pump-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5.8" markerHeight="5.8" orient="auto"><path d="M1 1l6 3-6 3" class="draw-pump" /></marker>
          <marker id="return-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5.8" markerHeight="5.8" orient="auto"><path d="M1 1l6 3-6 3" class="draw-return" /></marker>
          <clipPath id="cutaway"><rect x="95" :y="plotTop" width="289" :height="plotBottom - plotTop"/></clipPath>
        </defs>

        <g v-if="!bottomMode">
          <path d="M147 66h29V48H263V96" class="draw-pump" marker-end="url(#pump-tip)"/>
          <path d="M289 106V69h151" class="draw-return" marker-end="url(#return-tip)"/>
          <path d="M111 65l7-7h21l7 7v14h-35z M117 70h22 M107 79h43" class="draw-device"/>
          <path d="M438 65v24h53V65 M441 81h47" class="draw-device"/>
          <path d="M246 99h34v13h-34z M254 91h18v8" class="draw-device"/>
          <text x="110" y="48" class="draw-label">泥浆泵</text><text x="194" y="39" class="draw-pump-label">立管 · 泵入</text>
          <text x="335" y="60" class="draw-return-label">返出管线</text><text x="444" y="55" class="draw-label">池罐</text>
          <path d="M94 112h415" class="draw-rule"/>
        </g>
        <g v-else>
          <text x="102" y="58" class="draw-title">钻头 / 井底</text>
          <text x="102" y="82" class="draw-meta">{{ format(range.min) }}–{{ format(range.max) }} m MD</text>
        </g>

        <g>
          <text x="49" :y="plotTop - 13" class="draw-meta">MD / m</text>
          <path :d="`M94 ${plotTop}V${plotBottom}`" class="draw-rule"/>
          <g v-for="tick in ticks" :key="tick.depth" :transform="`translate(0 ${y(tick.depth)})`">
            <line :x1="tick.major ? 83 : 89" x2="94" :class="tick.major ? 'draw-rule' : 'draw-micro'"/>
            <line v-if="tick.major" x1="95" x2="382" class="draw-guide"/>
            <text v-if="tick.major" x="77" y="4.5" text-anchor="end" class="draw-axis">{{ format(tick.depth) }}</text>
          </g>
        </g>

        <g clip-path="url(#cutaway)">
          <rect x="95" :y="plotTop" width="289" :height="plotBottom - plotTop" class="draw-rock"/>
          <rect x="95" :y="plotTop" width="289" :height="plotBottom - plotTop" fill="url(#rock-hatch)"/>
          <path :d="`M${center - 53} ${plotTop}H${center + 53}V${openY}H${center + 37}V${wellY - 5}L${center + 30} ${wellY}H${center - 30}L${center - 37} ${wellY - 5}V${openY}H${center - 53}Z`" class="draw-annulus"/>
          <path :d="`M${center - 37} ${openY}V${wellY - 5}L${center - 30} ${wellY}H${center + 30}L${center + 37} ${wellY - 5}V${openY}`" class="draw-open-hole"/>
          <g class="draw-casings">
            <g v-for="casing in casings.filter(item => item.shoe >= range.min)" :key="casing.name">
              <path v-for="side in [-1,1]" :key="side" :d="`M${center + size(casing.outside) * side} ${Math.max(plotTop, y(casing.top))}V${y(casing.shoe)}h${7 * side}`"
                class="draw-casing"/>
            </g>
          </g>
          <g v-if="drillY != null">
            <rect :x="center - 9" :y="plotTop" width="18" :height="Math.max(0, drillY - plotTop - 10)" class="draw-drill-string"/>
            <path :d="`M${center-10} ${drillY-10}h20v4l5 3-5 3h-20l-5-3 5-3z`" class="draw-bit"/>
            <path :d="`M263 ${plotTop + 2}V${Math.max(plotTop + 3,drillY-14)}`" class="draw-pump" marker-end="url(#pump-tip)"/>
            <path :d="`M289 ${Math.max(plotTop + 3,drillY-12)}V${plotTop + 2}`" class="draw-return" marker-end="url(#return-tip)"/>
            <g v-if="drillY > 420 && !bottomMode">
              <path d="M263 236v76 M263 380v57" class="draw-pump" marker-end="url(#pump-tip)"/>
              <path d="M289 432v-65 M289 304v-64" class="draw-return" marker-end="url(#return-tip)"/>
            </g>
          </g>
        </g>

        <g v-if="!bottomMode">
          <g v-for="(casing,index) in casings" :key="casing.name">
            <path :d="`M${center+size(casing.outside)+7} ${y(casing.shoe)}H365L392 ${casingLabelY[index]-5}H409`" class="draw-leader"/>
            <text x="420" :y="casingLabelY[index]" class="draw-label">{{ casing.name }}</text>
            <text x="420" :y="casingLabelY[index]+17" class="draw-meta">鞋深 {{ format(casing.shoe) }} m</text>
          </g>
          <path d="M274 276H410 M291 404H410" class="draw-leader"/>
          <text x="420" y="280" class="draw-label">钻柱</text><text x="420" y="408" class="draw-return-label">环空返出</text>
          <text x="115" y="427" class="draw-meta">地层</text>
        </g>
        <g v-else>
          <text x="113" y="246" class="draw-meta">地层</text>
          <path d="M302 256h108" class="draw-leader"/>
          <text x="420" y="260" class="draw-label">三开裸眼</text><text x="420" y="279" class="draw-meta">Ø {{ format(fengshenProfile.openHoleMm) }} mm</text>
        </g>
        <template v-if="drillY != null">
          <path :d="`M278 ${drillY}H367L392 ${bitLabel - 5}H410`" class="draw-leader draw-pin"/>
          <text x="420" :y="bitLabel" class="draw-label">钻头</text><text x="420" :y="bitLabel + 18" class="draw-meta">{{ format(bit) }} m</text>
          <path v-if="bottomMode && bitGap" :d="`M315 ${drillY}h-9 M312 ${drillY}V${wellY} M315 ${wellY}h-9`" class="draw-bracket"/>
          <text v-if="bottomMode && bitGap" x="318" :y="(drillY + wellY)/2 + 4" class="draw-bracket-label">{{ format(bitGap) }} m</text>
        </template>
        <path :d="`M301 ${wellY}H370L392 ${bottomLabel-5}H410`" class="draw-leader"/>
        <text x="420" :y="bottomLabel" class="draw-label">井底</text><text x="420" :y="bottomLabel+18" class="draw-meta">{{ format(depth) }} m</text>
        <text v-if="!bottomMode" x="112" :y="Math.min(wellY + 37, 592)" class="draw-meta">三开裸眼 · Ø {{ format(fengshenProfile.openHoleMm) }} mm</text>
      </svg>
      <figcaption><span class="line-key pump-key">钻柱泵入</span><span class="line-key return-key">环空返出</span><span>泵状态 <b>{{ pumps[frame.operation.pumpState] || '未知' }}</b></span></figcaption>
    </figure>
    <p v-else class="missing-profile">当前选点无有效井深</p>
    <footer class="proof-inspect">
      <div class="proof-focus" aria-label="剖面检查">
        <button v-for="item in ([['structure','井身结构'],['flow','环空流路'],['bottom','井底间距']] as const)" :key="item[0]"
          type="button" :aria-pressed="focus === item[0]" @click="choose(item[0])">{{ item[1] }}</button>
      </div>
      <p>{{ notes[focus as keyof typeof notes] }}</p>
    </footer>
  </section>
</template>
