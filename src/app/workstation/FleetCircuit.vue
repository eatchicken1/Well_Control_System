<script setup lang="ts">
import type { MonitoringData, WellInfo } from '../context/WellControlContext';
import { inletFlowDisplayUnit, outletDisplayUnit } from '../lib/telemetryContract';
import { format,pumps,signed } from './model';
import pumpImage from '../../../precision-white/prototype/public/hydraulic/mud-pump-transparent.png';
import casingImage from '../../../precision-white/prototype/public/casing-realistic.png';
import shakerImage from '../../../precision-white/prototype/public/hydraulic/shale-shaker.png';

defineProps<{ readings?:MonitoringData; well?:WellInfo }>();
</script>

<template>
  <div class="fleet-circuit">
    <div class="circuit-stage"><small>循环池</small><div class="circuit-reading"><i class="pit-symbol" aria-hidden="true"/><dl><dt>总池体积</dt><dd>{{ format(readings?.pitVolume) }} <small>m³</small></dd><dt v-if="readings?.pitGain != null">池量变化 {{ signed(readings.pitGain) }} m³</dt></dl></div></div>
    <div class="circuit-stage"><small>泵入</small><div class="circuit-reading"><img :src="pumpImage" alt=""/><dl><dt>入口流量</dt><dd>{{ format(readings?.flowIn) }} <small>{{ inletFlowDisplayUnit(well?.inletUnit) }}</small></dd><dt v-if="readings?.pumpState && pumps[readings.pumpState]">{{ pumps[readings.pumpState] }}</dt></dl></div></div>
    <div class="circuit-stage"><small>井内循环</small><div class="circuit-reading"><img :src="casingImage" alt=""/><dl><dt>立管压力</dt><dd>{{ format(readings?.spp) }} <small>MPa</small></dd><dt>套压 {{ format(readings?.casingPressure) }} MPa</dt></dl></div></div>
    <div class="circuit-stage"><small>钻井液返出</small><div class="circuit-reading"><img :src="shakerImage" alt=""/><dl><dt>出口流量</dt><dd>{{ format(readings?.flowOut) }} <small>{{ readings ? outletDisplayUnit(readings.outletSemantic,readings.outletUnit) : well?.outletUnit ? outletDisplayUnit(well.outletSemantic,well.outletUnit) : '%' }}</small></dd><dt>全烃 {{ format(readings?.totalGas) }}</dt></dl></div></div>
  </div>
</template>
