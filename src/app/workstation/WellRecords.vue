<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { ElButton,ElDialog,ElInput,ElCheckbox,ElOption,ElSelect,ElTabs,ElTabPane } from 'element-plus';
import { createWellProfile, getManagedWellbore, getWellProfile, listWellProfiles, updateWellProfile, type WellProfile, type WellProfileMutationRequest } from '../api/wellManagementApi';
import type { WellboreProfile } from '../api/wellboreProfileApi';
import { auth,engine } from './runtimeBridge';
import { go,route } from './navigation';
import { format } from './model';
import { DEFAULT_MEASUREMENT_CONTRACT, INLET_SIGNAL_TYPE_UNKNOWN, MEASUREMENT_CONTRACT_FIELDS, OUTLET_SIGNAL_TYPE_FLOW_PADDLE, OUTLET_SIGNAL_TYPE_TRUE_FLOW,
  UNCONFIGURED_PIT_CALIBRATION, defaultInletUnitForSignalType, defaultUnitForSignalType,
  normalizeMeasurementContract, validateMeasurementContract } from '../lib/wellMeasurementContract';

const props=defineProps<{profile:WellboreProfile|null}>();
const wells=shallowRef<WellProfile[]>([]), selected=shallowRef<WellProfile>(), structure=shallowRef<WellboreProfile>();
const error=ref(''), search=ref(''), loading=ref(false), refresh=ref(0), saving=ref(false), edit=ref(false), editedId=ref<number>();
const id=computed(()=>route.value.page==='well'?route.value.params.get('id'):'');
const canEdit=computed(()=>['admin','administrator','engineer'].includes(auth.value?.user?.role || ''));
const filtered=computed(()=>wells.value.filter(well=>[well.wellName,well.wellCode,well.blockName].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())));
const blanks = ():WellProfileMutationRequest => ({
  wellName:'',wellCode:'',blockName:'',fieldName:'',targetLayer:'',wellType:'',wellStatus:'',qualityGrade:'',
  ...DEFAULT_MEASUREMENT_CONTRACT,
});
const draft=ref(blanks());
const dialogError=ref('');
const original=shallowRef<WellProfile>();
const editing=ref(false);
const fields = [
  ['wellName','井名'],['wellCode','井编码'],['blockName','区块'],['fieldName','油气田'],['targetLayer','目的层'],
  ['wellType','井型'],['wellStatus','井状态'],['qualityGrade','资料质量'],
  ['inletProfileVersion','入口配置版本'],['outletProfileVersion','出口配置版本'],
  ['pitCalibrationIdentity','池量标定标识'],
] as const;
watch([()=>route.value.page,id,refresh],async ([page,wellId],_,cleanup)=>{
  selected.value=undefined;structure.value=undefined;error.value='';
  if (page==='wellbore') return;
  const controller=new AbortController();cleanup(()=>controller.abort());loading.value=true;
  try {
    if (page==='well' && wellId) {
      const [record,profile]=await Promise.allSettled([getWellProfile(wellId,controller.signal),getManagedWellbore(wellId,controller.signal)]);
      if (controller.signal.aborted) return;
      if (record.status==='rejected') throw record.reason;
      selected.value=record.value;
      if (profile.status==='fulfilled') structure.value=profile.value;
      else error.value='井身资料读取失败';
    } else {
      const rows=await listWellProfiles(controller.signal);if(!controller.signal.aborted) wells.value=rows;
    }
  } catch (cause) {if(!controller.signal.aborted) error.value=cause instanceof Error ? cause.message : '读取失败';}
  finally {if(!controller.signal.aborted) loading.value=false;}
},{immediate:true});
function toDraft(row?:WellProfile) {
  const next=blanks();
  if(row) {
    for(const [key] of fields) next[key]=row[key] ?? '';
    next.inletSignalType=row.inletSignalType || next.inletSignalType;
    next.inletSignalUnit=row.inletSignalUnit || next.inletSignalUnit;
    next.outletSignalType=row.outletSignalType || next.outletSignalType;
    next.outletSignalUnit=row.outletSignalUnit || next.outletSignalUnit;
    next.outletCalibrated=row.outletCalibrated;next.inletCalibrated=row.inletCalibrated;
  }
  return next;
}
async function open(row?:WellProfile) {
  if (editing.value || saving.value || !canEdit.value) return;
  editing.value=true;
  const currentRoute=route.value;
  try {
    const profile=row ? await getWellProfile(row.wellId) : undefined;
    if (currentRoute!==route.value) return;
    original.value=profile;
    editedId.value=profile?.wellId;draft.value=toDraft(profile);dialogError.value='';edit.value=true;
  } catch { if (currentRoute===route.value) error.value='井档案读取失败，请刷新后重试。'; }
  finally {editing.value=false;}
}
async function save() {
  if (saving.value || !canEdit.value) return;
  saving.value=true;dialogError.value='';
  try {
    const request={...draft.value,wellName:draft.value.wellName.trim(),wellCode:draft.value.wellCode?.trim()};
    if (!request.wellName) throw new Error('请输入井名');
    if (editedId.value != null && !request.wellCode) throw new Error('请输入井编码');
    const prior=original.value;
    const pit=prior?.pitCalibrationIdentity?.trim().toLowerCase();
    const contractError=validateMeasurementContract(request,{
      requirePitCalibration:editedId.value!=null,
      allowExistingUnconfigured:!pit || pit===UNCONFIGURED_PIT_CALIBRATION,
    });
    if (contractError) throw new Error(contractError);
    const normalized={...request,...normalizeMeasurementContract(request)};
    if (prior && request.wellCode) {
      const latest=await getWellProfile(prior.wellId);
      const previousDraft=toDraft(prior), latestDraft=toDraft(latest);
      const editable=[...fields.map(([key])=>key),...MEASUREMENT_CONTRACT_FIELDS];
      if (editable.some(key=>latestDraft[key]!==previousDraft[key])) throw new Error('井档案已被更新，请关闭后重新打开，再应用修改。');
      const runtime=engine.value;
      const key=runtime?.wells.find(well=>well.databaseId===prior.wellId)?.wellId;
      const previousMeasurement=normalizeMeasurementContract(previousDraft);
      const operational=normalized.wellCode!==previousDraft.wellCode || MEASUREMENT_CONTRACT_FIELDS.some(field=>normalized[field]!==previousMeasurement[field]);
      if (operational && key && runtime?.getWellRemovalBlockReason(key)) throw new Error('请先停止该井监测与回放，再修改井编码或测量配置。');
      await updateWellProfile(prior.wellId,{...normalized,wellCode:request.wellCode,profileVersion:latest.profileVersion});
    } else await createWellProfile(normalized);
    edit.value=false;refresh.value++;window.dispatchEvent(new Event('wcs:refresh-wells'));
  } catch (cause) {dialogError.value=cause instanceof Error ? cause.message : '保存失败';}
  finally {saving.value=false;}
}
function changeMeasurement(channel:'inlet'|'outlet', signalType:string) {
  const row=draft.value;
  if (channel==='inlet') {
    row.inletSignalType=signalType;row.inletSignalUnit=defaultInletUnitForSignalType(signalType);row.inletCalibrated=false;
  } else {
    row.outletSignalType=signalType;row.outletSignalUnit=defaultUnitForSignalType(signalType);row.outletCalibrated=false;
  }
  dialogError.value='';
}
const displayed=computed(()=>route.value.page==='wellbore' ? props.profile : structure.value);
function monitor(well:WellProfile) {
  const matching=engine.value?.wells.find(item=>item.databaseId===well.wellId);
  if (matching) go('monitoring',{wellId:matching.wellId});
  else error.value='该井暂无关联的监测数据';
}
</script>

<template>
  <main class="ops-page">
    <header class="page-heading"><div><h1>{{ route.page==='wells' ? '井档案' : selected?.wellName || '井身与钻具资料' }}</h1><p v-if="selected">{{ selected.wellCode }} · {{ selected.blockName }} · {{ selected.targetLayer }}</p></div>
      <div class="actions"><ElButton v-if="route.page!=='wells'" @click="go('wells')">返回井档案</ElButton><ElButton v-if="selected" @click="monitor(selected)">打开监测</ElButton>
        <ElButton v-if="canEdit && (route.page==='wells' || selected)" :loading="editing" type="primary" @click="open(selected)">{{ selected ? '编辑井档案' : '新建井档案' }}</ElButton></div>
    </header>
    <p v-if="error" class="page-error" role="alert">{{ error }}</p>
    <div v-if="route.page==='wells'" class="page-toolbar"><ElInput v-model="search" clearable placeholder="井名、编码或区块" aria-label="搜索井档案"/><ElButton @click="refresh++">刷新</ElButton></div>
    <section v-if="route.page==='wells'" class="data-sheet"><table><thead><tr><th>井名</th><th>井编码</th><th>区块</th><th>井深资料</th><th>状态</th><th>操作</th></tr></thead><tbody>
      <tr v-for="well in filtered" :key="well.wellId"><td>{{ well.wellName }}</td><td>{{ well.wellCode }}</td><td>{{ well.blockName || '—' }}</td><td>{{ format(well.registeredDepthMax) }} m</td><td>{{ well.wellStatus || '—' }}</td>
        <td><ElButton link type="primary" @click="go('well',{id:String(well.wellId)})">打开档案 →</ElButton><ElButton v-if="canEdit" :disabled="editing" link @click="open(well)">编辑</ElButton></td></tr></tbody></table>
      <p v-if="!filtered.length" class="page-empty">{{ loading ? '正在加载' : '暂无井档案' }}</p>
    </section>
    <template v-else>
      <div :class="{'ops-split':!!selected}">
      <section v-if="selected" class="data-block well-record-context"><header><h2>测量通道</h2></header><dl class="key-facts">
        <div><dt>入口定义</dt><dd>{{ selected.inletSignalType || '未登记' }} {{ selected.inletSignalUnit }}</dd></div>
        <div><dt>出口定义</dt><dd>{{ selected.outletSignalType || '未登记' }} {{ selected.outletSignalUnit }}</dd></div>
        <div><dt>池量标定</dt><dd>{{ selected.pitCalibrationIdentity || '未登记' }}</dd></div></dl></section>
      <ElTabs>
      <ElTabPane label="井身结构"><div class="data-sheet"><table><thead><tr><th>开次</th><th>套管</th><th>底深 MD · m</th><th>井眼 · mm</th><th>地层</th></tr></thead><tbody>
          <tr v-for="row in displayed?.sections" :key="row.sectionId"><td>{{ row.spudSequence }}</td><td>{{ row.casingName }}</td><td>{{ format(row.bottomDepthM) }}</td><td>{{ format(row.holeSizeMm) }}</td><td>{{ row.formation }}</td></tr>
          <tr v-if="!displayed?.sections.length"><td colspan="5" class="table-initial" role="status">{{ loading ? '正在读取…' : '暂无井身结构' }}</td></tr></tbody></table></div></ElTabPane>
        <ElTabPane label="井斜轨迹"><div class="data-sheet"><table><thead><tr><th>MD · m</th><th>TVD · m</th><th>井斜 · °</th><th>方位 · °</th></tr></thead><tbody>
          <tr v-for="(row,i) in displayed?.trajectory" :key="i"><td>{{ format(row.measuredDepthM) }}</td><td>{{ format(row.verticalDepthM) }}</td><td>{{ format(row.inclinationDeg) }}</td><td>{{ format(row.azimuthDeg) }}</td></tr>
          <tr v-if="!displayed?.trajectory.length"><td colspan="4" class="table-initial" role="status">{{ loading ? '正在读取…' : '暂无井斜轨迹' }}</td></tr></tbody></table></div></ElTabPane>
        <ElTabPane label="钻具组合"><div class="data-sheet"><table><thead><tr><th>序号</th><th>名称</th><th>型号</th><th>长度 · m</th><th>外径 · mm</th><th>内径 · mm</th></tr></thead><tbody>
          <tr v-for="row in displayed?.bhaComponents" :key="row.componentId"><td>{{ row.componentOrder }}</td><td>{{ row.componentName }}</td><td>{{ row.specModel }}</td><td>{{ format(row.lengthM) }}</td><td>{{ format(row.outerDiameterMm) }}</td><td>{{ format(row.innerDiameterMm) }}</td></tr>
          <tr v-if="!displayed?.bhaComponents.length"><td colspan="6" class="table-initial" role="status">{{ loading ? '正在读取…' : '暂无钻具组合' }}</td></tr></tbody></table></div></ElTabPane>
      </ElTabs>
      </div>
    </template>
    <ElDialog v-model="edit" :title="editedId ? '编辑井档案' : '新建井档案'" width="min(760px,94vw)" :close-on-click-modal="!saving">
      <form class="form-grid" @submit.prevent="save">
        <label v-for="[key,label] in fields" :key="key">{{ label }}<ElInput v-model="draft[key]" :aria-label="label"/></label>
        <label>入口流量类型<ElSelect :model-value="draft.inletSignalType" aria-label="入口流量类型" @update:model-value="changeMeasurement('inlet',$event)"><ElOption label="未配置" :value="INLET_SIGNAL_TYPE_UNKNOWN"/><ElOption label="体积流量" :value="OUTLET_SIGNAL_TYPE_TRUE_FLOW"/></ElSelect></label>
        <label>出口流量类型<ElSelect :model-value="draft.outletSignalType" aria-label="出口流量类型" @update:model-value="changeMeasurement('outlet',$event)"><ElOption label="百分比（%）" :value="OUTLET_SIGNAL_TYPE_FLOW_PADDLE"/><ElOption label="体积流量" :value="OUTLET_SIGNAL_TYPE_TRUE_FLOW"/></ElSelect></label>
        <label v-if="draft.inletSignalType===OUTLET_SIGNAL_TYPE_TRUE_FLOW">入口流量单位<ElSelect v-model="draft.inletSignalUnit" aria-label="入口流量单位"><ElOption label="L/s" value="L/s"/><ElOption label="m³/s" value="m3/s"/></ElSelect><ElCheckbox v-model="draft.inletCalibrated">入口已现场标定</ElCheckbox></label>
        <label v-if="draft.outletSignalType===OUTLET_SIGNAL_TYPE_TRUE_FLOW">出口流量单位<ElSelect v-model="draft.outletSignalUnit" aria-label="出口流量单位"><ElOption label="L/s" value="L/s"/><ElOption label="m³/s" value="m3/s"/></ElSelect><ElCheckbox v-model="draft.outletCalibrated">出口已现场标定</ElCheckbox></label>
        <p v-if="dialogError" role="alert" class="page-error">{{ dialogError }}</p>
        <div class="actions"><ElButton :disabled="saving" @click="edit=false">取消</ElButton><ElButton type="primary" native-type="submit" :loading="saving">保存</ElButton></div>
      </form>
    </ElDialog>
  </main>
</template>
