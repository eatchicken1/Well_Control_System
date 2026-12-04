<script setup lang="ts">
import type { HydraulicPressureLoss } from '../lib/hydraulicPressureLoss';
import { format } from './model';

defineProps<{ loss?: HydraulicPressureLoss }>();

const statusText: Record<string, string> = {
  outside_profile_time: '超出资料有效时段',
  outside_steady_operation: '当前工况或数据连续性不满足稳态条件',
  inlet_flow_unavailable: '缺少匹配口径的实测入口排量',
  bit_depth_unavailable: '缺少有效钻头测深',
  outside_profile_range: '排量或钻头测深超出适用范围',
  invalid_calculation: '分项计算结果无效',
};
</script>

<template>
  <details v-if="loss?.status === 'estimated_subtotal'" class="hydraulic-loss-detail">
    <summary>内部压降估算小计 <strong>{{ format(loss.subtotalMpa) }} MPa</strong></summary>
    <div class="hydraulic-loss-panel">
      <p>按选点排量计算 · 仅用于水力复核</p>
      <dl>
        <dt>管内沿程摩阻</dt><dd>{{ format(loss.pipeFrictionMpa) }} MPa</dd>
        <dt>已知变径</dt><dd>{{ loss.junctionLossMpa == null ? '缺项' : format(loss.junctionLossMpa) + ' MPa' }}</dd>
        <dt>喷嘴</dt><dd>{{ loss.nozzleLossMpa == null ? '缺项' : format(loss.nozzleLossMpa) + ' MPa' }}</dd>
        <dt>入口排量</dt><dd>{{ format(loss.inletFlowLps) }} L/s</dd>
        <dt>钻头测深</dt><dd>{{ format(loss.bitDepthM) }} m</dd>
      </dl>
      <p v-if="loss.unmodeledInternalLosses.length">未计算的内部损失 {{ loss.unmodeledInternalLosses.join('、') }}</p>
      <p>计算范围为立管测点下游至喷嘴出口的已知分项。环空压降和液柱压差在此范围之外。</p>
      <p v-if="loss.transitionalFlow || loss.shearOutsideFitRange" class="hydraulic-loss-limit">
        {{ [loss.transitionalFlow ? '有管段处于流态转捩区' : '', loss.shearOutsideFitRange ? '有管段的剪切率超出流变拟合范围' : ''].filter(Boolean).join('，') }}
      </p>
      <p>{{ loss.profileId }} · {{ loss.basis }}</p>
    </div>
  </details>
  <p v-else class="hydraulic-loss-status">内部压降 · {{ loss ? statusText[loss.status] ?? '暂不可用' : '选点暂无诊断记录' }}</p>
</template>

<style scoped>
.hydraulic-loss-detail,
.hydraulic-loss-status {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.hydraulic-loss-detail { position: relative; }
.hydraulic-loss-detail summary { width: fit-content; cursor: pointer; color: var(--ink); }
.hydraulic-loss-detail strong { font-family: var(--digits); margin-inline-start: 4px; }
.hydraulic-loss-panel {
  position: absolute;
  inset-inline: 0;
  z-index: 5;
  max-height: min(285px, 40vh);
  overflow: auto;
  padding: 9px 12px;
  border: 1px solid var(--rule);
  border-radius: 4px;
  background: var(--paper);
  box-shadow: 0 4px 12px rgb(0 0 0 / 14%);
}
.hydraulic-loss-panel p { margin: 5px 0; overflow-wrap: anywhere; }
.hydraulic-loss-panel dl { display: grid; grid-template-columns: 1fr auto; gap: 3px 10px; margin: 6px 0; }
.hydraulic-loss-panel dd { margin: 0; color: var(--ink); font-family: var(--digits); text-align: end; }
.hydraulic-loss-limit { color: var(--amber); }
</style>
