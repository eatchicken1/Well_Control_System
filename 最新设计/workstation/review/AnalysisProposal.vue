<script setup lang="ts">
import { computed, ref } from 'vue';
import { Aim, ArrowRight, DataLine } from '@element-plus/icons-vue';
import Chart from '../src/Chart.vue';
import { responseTrend } from '../src/charts';
import { interpretations, observationsAt, pairText, poolRate } from '../src/engineering';
import { baseline, changeText, clock, evidenceChannels, format, records, residual, risk, signed, type Palette, type Signal } from '../src/model';
import { reviewUrl, type Selection } from './reviewState';

const props = defineProps<{ selection:Selection; theme:Palette }>();
const frame = computed(() => props.selection.frame);
const chosenEvent = computed(() => props.selection.event);
const observations = computed(() => observationsAt(frame.value, chosenEvent.value));
const pressure = computed(() => observations.value.find(item => item.channel === 'standpipe_pressure'));
const pool = computed(() => observations.value.find(item => item.channel === 'operation_pit_anchor') ?? observations.value.find(item => evidenceChannels[item.channel] === 'poolRaw'));
const rate = computed(() => poolRate(frame.value));
const relative = computed(() => pool.value && pool.value.referenceValue > 0 ? pool.value.change / pool.value.referenceValue * 100 : null);
const reference = computed(() => baseline(frame.value));
const referenceDiff = computed(() => residual(frame.value));
const windowRows = computed(() => records.filter(row => row.at <= frame.value.at && row.at >= frame.value.at - 240_000));
const pressurePlot = computed(() => responseTrend(windowRows.value, props.theme, 'spp'));
const poolPlot = computed(() => responseTrend(windowRows.value, props.theme, 'poolRaw'));
const referenceVisible = computed(() => windowRows.value.some(row => baseline(row) != null));
const candidates = computed(() => interpretations(frame.value, observations.value));
const selectedCandidate = ref('influx');
const candidate = computed(() => candidates.value.find(item => item.id === selectedCandidate.value) ?? candidates.value[0]);
const evidence = computed(() => observations.value.slice().sort((a,b) => Date.parse(a.observationTime) - Date.parse(b.observationTime)));
const rows = computed(() => [
  {label:'立管压力', key:'spp', time:pressure.value?.observationTime, reading:pressure.value ? changeText(pressure.value) : '无对照', remark:pressure.value ? pairText(pressure.value) : '实测通道'},
  {label:'总池体积', key:'poolRaw', time:pool.value?.observationTime, reading:pool.value ? changeText(pool.value) : '无对照', remark:pool.value ? pairText(pool.value) : '实测通道'},
  {label:'出口开度', key:'outletRaw', time:undefined, reading:`${format(frame.value.values.outletRaw)} %`, remark:'阀门开度代理 · 返出量待核'},
  {label:'全烃', key:'gas', time:undefined, reading:format(frame.value.values.gas), remark:'原始值 · 标定单位待核'},
] as const);
const drawing = computed(() => props.theme === 'dark' ? new URL('./assets/well-dark.png',import.meta.url).href : new URL('./assets/well-light.png',import.meta.url).href);
function monitor(at = frame.value.time, signal?:Signal, isEventWindow = false) {
  const selected = records.find(row => row.at === Date.parse(at)) ?? frame.value;
  return reviewUrl('monitor',props.theme,{...props.selection,frame:selected},signal,isEventWindow);
}
</script>

<template>
  <main class="analysis-plan">
    <section class="analysis-drawing" aria-labelledby="drawing-title">
      <header class="station-head"><h2 id="drawing-title">井筒与循环路径</h2><a :href="reviewUrl('well',theme,selection)" class="toolbar-link">打开独立组件<ArrowRight aria-hidden="true"/></a></header>
      <img :src="drawing" alt="井筒独立组件在 04:52:01 的定帧图，包含测量井深、钻柱及环空路径" class="captured-proof"/>
      <footer>井筒组件定帧 <time>04:52:01 CST</time></footer>
    </section>
    <div class="analysis-desk">
      <header class="analysis-context">
        <div><span class="review-grade" :data-grade="frame.level">{{ frame.level == null ? '未知' : `L${frame.level} ${risk[frame.level]}` }}</span>
          <h2>{{ chosenEvent?.name || frame.event.primaryParameter || '当前选点无关联事件' }}</h2></div>
        <span>{{ frame.event.status || '历史回放' }}</span>
      </header>
      <div class="analysis-upper">
        <section class="responses" aria-labelledby="responses-title">
          <header class="station-head"><h3 id="responses-title">水力与体积响应</h3><small>选点前 4 min</small></header>
          <div class="response-unit">
            <div class="response-meta"><h4>立管压力 <small>MPa</small></h4><small v-if="referenceVisible" class="reference-key">同工况参考</small><span>实测 <b>{{ format(frame.values.spp) }}</b></span></div>
            <Chart class="review-topic-chart" :option="pressurePlot" label="四分钟实测立管压力和可用参考" />
            <div class="response-foot"><span>窗口差 <b>{{ pressure ? changeText(pressure) : '—' }}</b></span>
              <span v-if="reference == null" class="limit-text">选点参考不可用</span>
              <span v-else>参考 {{ format(reference) }} · 残差 {{ signed(referenceDiff) }} MPa</span>
            </div>
          </div>
          <div class="response-unit">
            <div class="response-meta"><h4>总池体积 <small>m³</small></h4><span>实测 <b>{{ format(frame.values.poolRaw) }}</b></span></div>
            <Chart class="review-topic-chart" :option="poolPlot" label="四分钟实测总池体积" />
            <div class="response-foot"><span>相对增量 <b>{{ pool ? changeText(pool) : '—' }}</b><small v-if="relative != null"> ({{ signed(relative) }}%)</small></span></div>
            <div class="response-foot" v-if="rate"><span>{{ rate.seconds }}s 端点速率 <b>{{ signed(rate.value) }} m³/min</b></span><span v-if="rate.crossedOperations">跨工况</span></div>
          </div>
        </section>
        <section class="evidence-desk" aria-labelledby="evidence-title">
          <header class="station-head"><h3 id="evidence-title">异常证据链</h3><small>源记录</small></header>
          <ol class="signal-evidence">
            <li v-for="row in rows" :key="row.key"><a :href="monitor(row.time,row.key)" :aria-label="'看原始曲线 '+row.label">
              <span>{{ row.label }}</span><b>{{ row.reading }}</b><Aim aria-hidden="true"/><small>{{ row.remark }}</small>
            </a></li>
          </ol>
          <dl class="reasoning">
            <div><dt>支持信息</dt><dd>{{ (pool?.change ?? 0) > 0 && (pressure?.change ?? 0) < 0 ? '同事件记录池量上升、立压下降' : '当前对照证据有限' }}</dd></div>
            <div><dt>证据缺口</dt><dd>真实返出流量、气测标定</dd></div>
            <div class="reasoning-action"><dt>源系统建议</dt><dd>{{ frame.event.suggestedAction || '当前不可得' }}</dd></div>
          </dl>
        </section>
      </div>
      <div class="decision-bar"><span>当前结论</span><b>{{ chosenEvent || observations.length ? '暂不归因 · 待现场复核' : '选点无可归因异常' }}</b></div>
      <div class="analysis-lower">
        <section class="candidate-desk" aria-labelledby="candidate-title">
          <header class="station-head"><h3 id="candidate-title">竞争解释</h3></header>
          <div class="candidate-select"><button v-for="item in candidates" :key="item.id" type="button" :aria-pressed="selectedCandidate === item.id" @click="selectedCandidate = item.id">{{ item.name }}</button></div>
          <dl class="candidate-notes" :aria-label="candidate.name">
            <div><dt>{{ candidate.level }}</dt><dd>{{ candidate.support }}</dd></div>
            <div><dt>反证</dt><dd>{{ candidate.against }}</dd></div>
            <div><dt>缺口</dt><dd>{{ candidate.missing }}</dd></div>
          </dl>
        </section>
        <section class="review-history" aria-labelledby="history-title">
          <header class="station-head"><h3 id="history-title">事件复盘</h3><small>CST</small></header>
          <ol>
            <li v-if="chosenEvent" class="event-origin"><time>{{ clock(chosenEvent.start) }}</time><span>事件起始</span></li>
            <li v-for="item in evidence" :key="item.channel+item.observationTime"><a :href="monitor(item.observationTime,evidenceChannels[item.channel])">
              <time>{{ clock(item.observationTime) }}</time><span>{{ item.parameter }}</span><b>{{ changeText(item) }}</b>
            </a></li>
          </ol>
          <div class="history-actions"><a :href="monitor()" class="toolbar-link"><DataLine aria-hidden="true"/>原始曲线</a>
            <a v-if="chosenEvent" class="toolbar-link" :href="monitor(chosenEvent.peakTime,undefined,true)">定位事件窗<ArrowRight aria-hidden="true"/></a></div>
        </section>
      </div>
    </div>
  </main>
</template>
