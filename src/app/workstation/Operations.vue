<script setup lang="ts">
import { computed } from 'vue';
import { ArrowRight, Top, Bottom, Operation, Guide, Timer } from '@element-plus/icons-vue';
import { ElButton } from 'element-plus';
import { changes, clock, duration, format, pumps, tone, type Frame } from './model';

const props = defineProps<{ frame?: Frame; records: Frame[] }>();
const emit = defineEmits<{ pick: [frame: Frame]; details: [] }>();
const history = computed(() => props.frame ? changes(props.frame,props.records) : []);
const recent = computed(() => history.value.slice(-4).reverse());
const start = computed(() => props.frame ? Math.max(props.records[0]?.at ?? props.frame.at, props.frame.at - 15 * 60_000) : undefined);
const segments = computed(() => history.value.flatMap((entry, index) => {
  if (!props.frame || start.value==null) return [];
  const from = Math.max(entry.at, start.value);
  const to = Math.min(history.value[index + 1]?.at ?? props.frame.at, props.frame.at);
  if (to <= from) return [];
  return [{ entry, width: (to - from) / (props.frame.at - start.value) * 100 }];
}));
const row = computed(() => props.frame);
const motion = computed(() => {
  if (!row.value?.operation.recognitionAvailable) return '—';
  if (row.value.operation.categoryLabel === '起钻') return '上行工况';
  if (row.value.operation.categoryLabel === '下钻') return '下行工况';
  return '当前不可得';
});
const offBottom = computed(() => {
  const wellDepth=row.value?.values.wellDepth, bitDepth=row.value?.values.bitDepth;
  return wellDepth == null || bitDepth == null || wellDepth < bitDepth ? null : wellDepth - bitDepth;
});
</script>

<template>
  <aside class="ops pane" aria-labelledby="ops-title">
    <header class="pane-header">
      <div><Guide aria-hidden="true" /><h2 id="ops-title">工况与运行状态</h2></div>
      <ElButton text :icon="ArrowRight" :disabled="!frame" title="工况详情" aria-label="工况详情" @click="emit('details')" />
    </header>
    <div class="ops-content">
      <section class="operation-lead" :data-op="tone(frame?.operation.detail || '')">
        <span v-if="frame?.operation.mechanicalTransient || frame?.operation.pumpState === 'Transition'" class="status-pill" data-tone="limited">过渡</span>
        <div class="op-identity"><h3>{{ frame?.operation.detail || '—' }}</h3><component :is="frame?.operation.categoryLabel === '起钻' ? Top : frame?.operation.categoryLabel === '下钻' ? Bottom : Operation" aria-hidden="true"/></div>
        <div class="op-elapsed"><Timer aria-hidden="true"/>持续 {{ frame ? duration(frame,records) : '—' }}</div>
      </section>
      <section class="op-section run-state">
        <h3>设备状态</h3>
        <dl class="ops-facts">
          <div><dt>泵状态</dt><dd><i v-if="frame" :data-state="frame.operation.pumpState"></i>{{ frame ? pumps[frame.operation.pumpState] || '未知' : '—' }}</dd></div>
          <div><dt>地面转盘</dt><dd>{{ frame?.values.rotaryRpm == null ? '—' : frame.values.rotaryRpm === 0 ? '停转' : '旋转' }}
            <small v-if="frame?.values.rotaryRpm != null">{{ format(frame.values.rotaryRpm) }} rpm</small></dd></div>
          <div><dt>钻头运动</dt><dd>{{ motion }}</dd></div>
        </dl>
      </section>
      <section class="op-section depth-block">
        <div class="section-line"><h3>井深位置</h3><span>m</span></div>
        <dl class="depth-ledger">
          <div><dt>井深</dt><dd>{{ format(frame?.values.wellDepth) }}</dd></div>
          <div><dt>钻头深度</dt><dd>{{ format(frame?.values.bitDepth) }}</dd></div>
          <div><dt>钻头离底</dt><dd>{{ format(offBottom) }}</dd></div>
        </dl>
      </section>
      <section class="op-section">
        <div class="section-line"><h3>工况切换</h3><span>近 15 分</span></div>
        <div class="operation-strip" role="group" aria-label="源工况时间带">
          <button v-for="{ entry, width } in segments" :key="entry.row" :style="{ width: width + '%' }"
            :data-op="tone(entry.operation.detail)" type="button"
            :title="`${clock(entry.time)} ${entry.operation.detail}`" :aria-label="`定位 ${entry.operation.detail} ${clock(entry.time)}`" @click="emit('pick', entry)" />
        </div>
        <div class="strip-times"><time>{{ start == null ? '—' : clock(start) }}</time><time>{{ frame ? clock(frame.at) : '—' }}</time></div>
        <div class="op-changes">
          <button v-for="(entry, index) in recent" :key="entry.row" type="button" :aria-current="index === 0 ? 'step' : undefined" @click="emit('pick', entry)">
            <i :data-op="tone(entry.operation.detail)"></i><time>{{ clock(entry.time) }}</time><span>{{ entry.operation.detail }}</span><ArrowRight aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  </aside>
</template>
