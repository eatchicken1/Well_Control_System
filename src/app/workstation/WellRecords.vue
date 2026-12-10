<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { ElButton,ElDialog,ElInput,ElInputNumber,ElPagination,ElCheckbox,ElOption,ElSelect,ElTabs,ElTabPane } from 'element-plus';
import { createWellProfile, getManagedWellbore, getWellProfile, listWellProfilesWithAccess, updateWellProfile, type WellProfile, type WellProfileMutationRequest } from '../api/wellManagementApi';
import type { WellboreProfile } from '../api/wellboreProfileApi';
import { engine } from './runtimeBridge';
import { go,route } from './navigation';
import { format } from './model';
import { DEFAULT_MEASUREMENT_CONTRACT, INLET_SIGNAL_TYPE_UNKNOWN, MEASUREMENT_CONTRACT_FIELDS, OUTLET_SIGNAL_TYPE_FLOW_PADDLE, OUTLET_SIGNAL_TYPE_TRUE_FLOW,
  UNCONFIGURED_PIT_CALIBRATION, defaultInletUnitForSignalType, defaultUnitForSignalType,
  normalizeMeasurementContract, validateMeasurementContract } from '../lib/wellMeasurementContract';

const props=defineProps<{profile:WellboreProfile|null}>();
const wells=shallowRef<WellProfile[]>([]), selected=shallowRef<WellProfile>(), structure=shallowRef<WellboreProfile>();
const error=ref(''), search=ref(''), loading=ref(false), refresh=ref(0), saving=ref(false), edit=ref(false), editedId=ref<number>();
const id=computed(()=>route.value.page==='well'?route.value.params.get('id'):'');
const listCanEdit=ref(false);
const canEdit=computed(()=>route.value.page==='wells' ? listCanEdit.value : selected.value?.canEditProfile===true);
const page=ref(1), pageSize=ref(15);
const filtered=computed(()=>wells.value.filter(well=>[well.wellName,well.wellCode,well.blockName].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())));
const visibleWells=computed(()=>filtered.value.slice((page.value-1)*pageSize.value,page.value*pageSize.value));
watch([search,pageSize],()=>{page.value=1});
watch(filtered,rows=>{page.value=Math.min(page.value,Math.max(1,Math.ceil(rows.length/pageSize.value)))});
const motorSelection=computed({
  get:()=>draft.value.hasMudMotor==null ? 'unknown' : draft.value.hasMudMotor ? 'yes' : 'no',
  set:(value:string)=>{draft.value.hasMudMotor=value==='yes' ? true : value==='no' ? false : null},
});
const blanks = ():WellProfileMutationRequest => ({
  hasMudMotor:null,bitDiameterMm:null,
  wellName:'',wellCode:'',blockName:'',fieldName:'',targetLayer:'',wellType:'',wellStatus:'',qualityGrade:'',
  ...DEFAULT_MEASUREMENT_CONTRACT,
  outletSignalType:'',outletSignalUnit:'',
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
      const result=await listWellProfilesWithAccess(controller.signal);
      if (!controller.signal.aborted) {
        listCanEdit.value=result.canEditProfiles;
        wells.value=result.wells;
      }
    }
  } catch (cause) {if(!controller.signal.aborted) error.value=cause instanceof Error ? cause.message : '读取失败';}
  finally {if(!controller.signal.aborted) loading.value=false;}
},{immediate:true});
function toDraft(row?:WellProfile) {
  const next=blanks();
  if(row) {
    for(const [key] of fields) next[key]=row[key] ?? '';
    next.inletSignalType=row.inletSignalType || next.inletSignalType;
    next.inletSignalUnit=row.inletSignalUnit && row.inletSignalUnit!=='unknown' ? row.inletSignalUnit : 'L/s';
    next.outletSignalType=row.outletSignalType || '';
    next.outletSignalUnit=row.outletSignalUnit || '';
    next.hasMudMotor=row.hasMudMotor ?? null;
    next.bitDiameterMm=row.bitDiameterMm ?? null;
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
    request.bitDiameterMm=request.bitDiameterMm ?? null;
    if (!request.wellName) throw new Error('请输入井名');
    if (!request.outletSignalUnit.trim()) throw new Error('请选择出口流量单位。');
    if (request.bitDiameterMm != null && (!Number.isFinite(request.bitDiameterMm) || request.bitDiameterMm<25 || request.bitDiameterMm>1200))
      throw new Error('钻头直径须在 25 至 1200 mm 之间。');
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
      const editable=[...fields.map(([key])=>key),...MEASUREMENT_CONTRACT_FIELDS,'hasMudMotor','bitDiameterMm'] as const;
      if (editable.some(key=>latestDraft[key]!==previousDraft[key])) throw new Error('井档案已被更新，请关闭后重新打开，再应用修改。');
      const runtime=engine.value;
      const key=runtime?.wells.find(well=>well.databaseId===prior.wellId)?.wellId;
      const previousMeasurement=normalizeMeasurementContract(previousDraft);
      const operational=normalized.wellCode!==previousDraft.wellCode || normalized.bitDiameterMm!==previousDraft.bitDiameterMm
        || MEASUREMENT_CONTRACT_FIELDS.some(field=>normalized[field]!==previousMeasurement[field]);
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
    row.outletSignalType=signalType;row.outletSignalUnit=signalType===OUTLET_SIGNAL_TYPE_FLOW_PADDLE ? defaultUnitForSignalType(signalType) : '';row.outletCalibrated=false;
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
        <ElButton v-if="route.page==='wells' || selected" :disabled="!canEdit" :title="canEdit ? undefined : '当前账号没有井档案维护权限'" :loading="editing" type="primary" @click="open(selected)">{{ selected ? '编辑井档案' : '添加井' }}</ElButton></div>
    </header>
    <p v-if="error" class="page-error" role="alert">{{ error }}</p>
    <div v-if="route.page==='wells'" class="page-toolbar"><ElInput v-model="search" clearable placeholder="井名、编码或区块" aria-label="搜索井档案"/><ElButton @click="refresh++">刷新</ElButton></div>
    <section v-if="route.page==='wells'" class="data-sheet"><table><thead><tr><th>井名</th><th>井编码</th><th>区块</th><th>井深资料</th><th>出口单位</th><th>状态</th><th>操作</th></tr></thead><tbody>
      <tr v-for="well in visibleWells" :key="well.wellId"><td>{{ well.wellName }}</td><td>{{ well.wellCode }}</td><td>{{ well.blockName || '—' }}</td><td>{{ format(well.registeredDepthMax) }} m</td><td>{{ well.outletSignalUnit && well.outletSignalUnit!=='unknown' ? well.outletSignalUnit.replace('m3','m³') : '待填写' }}</td><td>{{ well.wellStatus || '—' }}</td>
        <td><ElButton link type="primary" @click="go('well',{id:String(well.wellId)})">打开档案 →</ElButton><ElButton v-if="canEdit" :disabled="editing" link @click="open(well)">编辑</ElButton></td></tr></tbody></table>
      <p v-if="!filtered.length" class="page-empty">{{ loading ? '正在加载' : '暂无井档案' }}</p>
    </section>
    <ElPagination v-if="route.page==='wells' && filtered.length" v-model:current-page="page" v-model:page-size="pageSize" :page-sizes="[15,30,50]" :total="filtered.length" layout="total, sizes, prev, pager, next" aria-label="井档案分页"/>
    <template v-else-if="route.page!=='wells'">
      <div :class="{'ops-split':!!selected}">
      <section v-if="selected" class="data-block well-record-context"><header><h2>测量通道</h2></header><dl class="key-facts">
        <div><dt>入口流量单位</dt><dd>{{ selected.inletSignalUnit==='m3/s' ? 'm³/s' : 'L/s' }}</dd></div>
        <div><dt>出口流量单位</dt><dd>{{ selected.outletSignalUnit ? selected.outletSignalUnit.replace('m3','m³') : '待填写' }}</dd></div>
        <div><dt>螺杆</dt><dd>{{ selected.hasMudMotor==null ? '未登记' : selected.hasMudMotor ? '带螺杆' : '无螺杆' }}</dd></div>
        <div><dt>钻头直径</dt><dd>{{ selected.bitDiameterMm==null ? '未登记' : format(selected.bitDiameterMm)+' mm' }}</dd></div>
        <div><dt>池体积标定编号</dt><dd>{{ selected.pitCalibrationIdentity && selected.pitCalibrationIdentity!==UNCONFIGURED_PIT_CALIBRATION ? selected.pitCalibrationIdentity : '未登记' }}</dd></div></dl></section>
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
    <ElDialog v-model="edit" :title="editedId ? '修改井参数' : '添加井'" width="min(760px,94vw)" :close-on-click-modal="!saving">
      <form class="form-grid" @submit.prevent="save">
        <label>螺杆<ElSelect v-model="motorSelection" aria-label="是否带螺杆"><ElOption label="未登记" value="unknown"/><ElOption label="带螺杆" value="yes"/><ElOption label="无螺杆" value="no"/></ElSelect></label>
        <label>钻头直径（mm，可选）<ElInputNumber v-model="draft.bitDiameterMm" :controls="false" :value-on-clear="null" :precision="3" aria-label="钻头直径"/></label>
        <label v-for="[key,label] in !editedId ? fields.filter(([key])=>key!=='pitCalibrationIdentity') : []" :key="key">{{ label }}<ElInput v-model="draft[key]" :aria-label="label"/></label>
        <label v-if="!editedId">入口流量单位<ElInput model-value="L/s" readonly aria-label="入口流量单位"/></label>
        <label v-if="!editedId">入口标定<ElSelect :model-value="draft.inletSignalType" aria-label="入口标定" @update:model-value="changeMeasurement('inlet',$event)"><ElOption label="未登记" :value="INLET_SIGNAL_TYPE_UNKNOWN"/><ElOption label="登记现场标定" :value="OUTLET_SIGNAL_TYPE_TRUE_FLOW"/></ElSelect></label>
        <label v-if="!editedId">池体积标定编号（可选）<ElInput :model-value="draft.pitCalibrationIdentity===UNCONFIGURED_PIT_CALIBRATION ? '' : draft.pitCalibrationIdentity" placeholder="填写现场标定记录编号" @update:model-value="draft.pitCalibrationIdentity=$event.trim() || UNCONFIGURED_PIT_CALIBRATION"/></label>
        <label>出口流量类型<ElSelect :model-value="draft.outletSignalType" aria-label="出口流量类型" @update:model-value="changeMeasurement('outlet',$event)"><ElOption label="百分比（%）" :value="OUTLET_SIGNAL_TYPE_FLOW_PADDLE"/><ElOption label="体积流量" :value="OUTLET_SIGNAL_TYPE_TRUE_FLOW"/></ElSelect></label>
        <label v-if="!editedId && draft.inletSignalType===OUTLET_SIGNAL_TYPE_TRUE_FLOW"><ElCheckbox v-model="draft.inletCalibrated">入口已现场标定</ElCheckbox></label>
        <label v-if="draft.outletSignalType===OUTLET_SIGNAL_TYPE_FLOW_PADDLE">出口流量单位<ElInput model-value="%" readonly aria-label="出口流量单位"/></label>
        <label v-if="draft.outletSignalType===OUTLET_SIGNAL_TYPE_TRUE_FLOW">出口流量单位<ElSelect v-model="draft.outletSignalUnit" aria-label="出口流量单位"><ElOption label="L/s" value="L/s"/><ElOption label="m³/s" value="m3/s"/></ElSelect><ElCheckbox v-model="draft.outletCalibrated">出口已现场标定</ElCheckbox></label>
        <p v-if="dialogError" role="alert" class="page-error">{{ dialogError }}</p>
        <div class="actions"><ElButton :disabled="saving" @click="edit=false">取消</ElButton><ElButton type="primary" native-type="submit" :loading="saving">保存</ElButton></div>
      </form>
    </ElDialog>
  </main>
</template>
