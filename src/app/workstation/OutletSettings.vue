<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { ElButton, ElCheckbox, ElOption, ElSegmented, ElSelect } from 'element-plus';
import { getWellProfile, updateWellProfile, type WellProfile } from '../api/wellManagementApi';
import { OUTLET_SIGNAL_TYPE_FLOW_PADDLE, OUTLET_SIGNAL_TYPE_TRUE_FLOW, defaultUnitForSignalType } from '../lib/wellMeasurementContract';
import { engine } from './runtimeBridge';

const props=defineProps<{ canConfigure: boolean }>();
const wells=computed(()=>engine.value?.wells ?? []);
const wellKey=ref('');
watch([wells,()=>engine.value?.selectedWellId],([rows,selected])=>{
  if (!rows.some(well=>well.wellId===wellKey.value)) {
    wellKey.value=rows.find(well=>well.wellId===selected)?.wellId ?? rows[0]?.wellId ?? '';
  }
},{immediate:true});
const wellId=computed(()=>wells.value.find(well=>well.wellId===wellKey.value)?.databaseId);
const locked=computed(()=>Boolean(wellKey.value && engine.value?.getWellRemovalBlockReason(wellKey.value)));
const snapshot=shallowRef<WellProfile>();
const type=ref('');
const unit=ref('');
const calibrated=ref(false);
const loading=ref(false), saving=ref(false), refresh=ref(0), message=ref(''), error=ref('');
const types=[
  {label:'百分比（%）',value:OUTLET_SIGNAL_TYPE_FLOW_PADDLE},
  {label:'体积流量',value:OUTLET_SIGNAL_TYPE_TRUE_FLOW},
];
const isVolume=computed(()=>type.value===OUTLET_SIGNAL_TYPE_TRUE_FLOW);
const dirty=computed(()=>!!snapshot.value && (snapshot.value.outletSignalType!==type.value ||
  snapshot.value.outletSignalUnit!==unit.value || snapshot.value.outletCalibrated!==calibrated.value));
function showProfile(profile:WellProfile) {
  snapshot.value=profile;
  type.value=profile.outletSignalType;
  unit.value=profile.outletSignalUnit;
  calibrated.value=profile.outletCalibrated;
}
watch([wellId,refresh],async ([id],_,cleanup)=>{
  snapshot.value=undefined;type.value='';unit.value='';calibrated.value=false;
  message.value='';error.value='';loading.value=Boolean(id);
  if(!id) return;
  const controller=new AbortController();
  cleanup(()=>controller.abort());
  try {
    const profile=await getWellProfile(id,controller.signal);
    if(!controller.signal.aborted) showProfile(profile);
  } catch {
    if(!controller.signal.aborted) error.value='读取出口流量设置失败';
  } finally {if(!controller.signal.aborted) loading.value=false;}
},{immediate:true});
function changeType(value: string | number | boolean) {
  if(typeof value!=='string' || value===type.value) return;
  type.value=value;
  unit.value=defaultUnitForSignalType(value);
  calibrated.value=false;
  message.value='';
}
async function save() {
  const id=wellId.value, previous=snapshot.value;
  if(!props.canConfigure || !id || !previous || locked.value || saving.value || !dirty.value || (isVolume.value && !calibrated.value)) return;
  saving.value=true;message.value='';error.value='';
  try {
    const latest=await getWellProfile(id);
    if ([latest.outletSignalType,latest.outletSignalUnit,latest.outletCalibrated].some((value,index)=>
      value!==[previous.outletSignalType,previous.outletSignalUnit,previous.outletCalibrated][index])) {
      showProfile(latest);
      error.value='出口流量设置已更新，请确认后再保存';
      return;
    }
    if (wellId.value!==id || engine.value?.getWellRemovalBlockReason(wellKey.value)) {
      error.value='请先停止该井监测与回放';
      return;
    }
    const saved=await updateWellProfile(id,{
      wellCode:latest.wellCode,wellName:latest.wellName,profileVersion:latest.profileVersion,blockName:latest.blockName ?? undefined,
      fieldName:latest.fieldName ?? undefined,targetLayer:latest.targetLayer ?? undefined,
      wellType:latest.wellType,wellStatus:latest.wellStatus,qualityGrade:latest.qualityGrade,
      outletSignalType:type.value,outletSignalUnit:unit.value,outletCalibrated:isVolume.value && calibrated.value,
      outletProfileVersion:latest.outletProfileVersion,
      inletSignalType:latest.inletSignalType,inletSignalUnit:latest.inletSignalUnit,inletCalibrated:latest.inletCalibrated,
      inletProfileVersion:latest.inletProfileVersion,pitCalibrationIdentity:latest.pitCalibrationIdentity,
    });
    window.dispatchEvent(new Event('wcs:refresh-wells'));
    if(wellId.value===id) {showProfile(saved);message.value='已保存，下次启动时生效';}
  } catch (cause) {
    error.value=cause instanceof Error && /[\u4e00-\u9fff]/.test(cause.message) ? cause.message : '出口流量设置保存失败';
  } finally {saving.value=false;}
}
</script>

<template>
  <section class="data-block outlet-settings">
    <header><h2>出口流量</h2></header>
    <form class="settings-form" @submit.prevent="save">
      <label>井名
        <ElSelect v-model="wellKey" filterable :disabled="saving" aria-label="出口流量设置井">
          <ElOption v-for="well in wells" :key="well.wellId" :label="well.wellName || well.wellId" :value="well.wellId" />
        </ElSelect>
      </label>
      <fieldset :disabled="!snapshot || !canConfigure || locked || saving" class="outlet-options" :aria-busy="loading">
        <ElSegmented :model-value="type" :options="types" :disabled="!snapshot || !canConfigure || locked || saving"
          aria-label="出口流量量纲" @update:model-value="changeType" />
        <div v-if="isVolume" class="outlet-volume-options">
          <ElSelect v-model="unit" aria-label="出口流量单位" :disabled="!canConfigure || locked || saving"><ElOption label="L/s" value="L/s"/><ElOption label="m³/s" value="m3/s"/></ElSelect>
          <ElCheckbox v-model="calibrated" :disabled="!canConfigure || locked || saving">流量计已现场标定</ElCheckbox>
        </div>
      </fieldset>
      <p v-if="error" class="page-error" role="alert">{{ error }}</p>
      <p v-else-if="message" class="page-note" role="status">{{ message }}</p>
      <p v-else-if="locked && canConfigure" class="page-note" role="status">停止该井监测与回放后可修改</p>
      <p v-else-if="loading" class="page-note" role="status">正在读取设置…</p>
      <p v-else-if="!wellId" class="page-note" role="status">暂无可配置的井档案</p>
      <div class="actions">
        <ElButton v-if="canConfigure" type="primary" native-type="submit" :loading="saving" :disabled="!dirty || locked || (isVolume && !calibrated)">保存设置</ElButton>
        <ElButton v-if="error && !snapshot && wellId" @click="refresh++">重新读取</ElButton>
      </div>
    </form>
  </section>
</template>
