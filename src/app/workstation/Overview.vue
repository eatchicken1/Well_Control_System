<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ElButton, ElCheckbox, ElDialog, ElInput, ElPagination, ElSegmented } from 'element-plus';
import { engine, auth } from './runtimeBridge';
import { go, route } from './navigation';
import { clock, format, risk } from './model';
import { formatSourceDateTime } from '../lib/sourceTime';
import FleetCircuit from './FleetCircuit.vue';
import { isMonitoringRuntimeActive } from '../lib/monitoringRemovalGuard';

const search=ref(''), page=ref(1), pageSize=ref(4), message=ref('');
const filter=ref<'all'|'live'|'replay'>('all');
const list=ref<HTMLElement>();
let observer: ResizeObserver | undefined;
function fitWells() {
  const element=list.value;
  if (!element?.clientHeight) return;
  const style=getComputedStyle(element);
  const minimum=Number.parseFloat(style.getPropertyValue('--fleet-min-row'));
  const gap=Number.parseFloat(style.rowGap);
  const nextSize=Math.max(1,Math.min(6,Math.floor((element.clientHeight+gap)/(minimum+gap))));
  if(nextSize===pageSize.value) return;
  const firstIndex=(page.value-1)*pageSize.value;
  pageSize.value=nextSize;
  page.value=Math.floor(firstIndex/nextSize)+1;
}
onMounted(()=>{
  observer=new ResizeObserver(fitWells);
  if(list.value) observer.observe(list.value);
  fitWells();
});
onActivated(fitWells);
onBeforeUnmount(()=>observer?.disconnect());
const busy=ref(new Set<string>());
const pickerOpen=ref(false), pickerQuery=ref(''), pickerMessage=ref('');
function openPicker(query='') {
  pickerQuery.value=query;pickerMessage.value='';pickerOpen.value=true;
}
watch(route,({page,params})=>{
  if(page!=='overview') pickerOpen.value=false;
  else if(params.has('selectWell')) openPicker(params.get('selectWell') || '');
},{immediate:true});
const monitored=computed(()=>new Set(engine.value?.monitoredWellIds ?? []));
const availableWells=computed(()=>engine.value?.wells.filter(well=>
  [well.wellName,well.wellId,well.blockName].join(' ').toLowerCase().includes(pickerQuery.value.trim().toLowerCase())) ?? []);
function chooseWell(wellId:string) {
  const runtime=engine.value;
  if(!runtime) return;
  pickerMessage.value='';
  const blocked=monitored.value.has(wellId) ? runtime.getWellRemovalBlockReason(wellId) : null;
  if(blocked) {pickerMessage.value=blocked;return}
  if(!runtime.toggleMonitoredWell(wellId)) pickerMessage.value='请先停止该井监测或回放';
}
const canOperate=computed(()=>['admin','administrator','engineer','operator'].includes(auth.value?.user?.role || ''));
const wells=computed(()=>engine.value?.wells.filter(well=>monitored.value.has(well.wellId)).map(well=>{
  const session=engine.value?.wellRuntimeStates[well.wellId];
  const replaySession=engine.value?.historyRuntimeStates[well.wellId];
  const replaying=isMonitoringRuntimeActive(replaySession);
  const running=!replaying && session?.monitoringMode==='realtime' && isMonitoringRuntimeActive(session);
  const completed=replaySession?.backendRuntimeStatus==='Completed' || replaySession?.runtimeStopReason==='ReplayCompleted';
  const paused=replaySession?.status==='paused' && !!replaySession.pausedSampleTime && replaySession.runtimeStopReason!=='ManualBackendStop';
  const showReplay=replaying || !running && (completed || paused);
  const current=showReplay ? replaySession : running ? session : undefined;
  const candidate=showReplay ? engine.value?.historyMonitoringSnapshots[well.wellId] : engine.value?.wellMonitoringSnapshots[well.wellId];
  const snap=current?.sessionCode && candidate?.sessionCode===current.sessionCode ? candidate : undefined;
  const alert=running && session?.sessionCode
    ? engine.value?.alerts.find(item=>item.wellId===well.wellId && item.sessionCode===session.sessionCode && !item.endTime && item.backendLevel>=2)
    : undefined;
  const at=snap?.currentSampleTime || snap?.lastRecordAt || '';
  const readings=at ? snap?.currentData : undefined;
  const operation=readings?.operationDetail || readings?.condition || '—';
  const detection=snap?.backendDetection;
  const level=readings && detection?.advisoryAvailable ? detection.advisoryLevel : undefined;
  const sourceLabel=showReplay ? replaying ? '回放中' : completed ? '回放完成' : '回放暂停' : running ? '监测中' : '待启动';
  return {well,running,replaying,showReplay,sourceLabel,at,readings,operation,alert,level};
}) ?? []);
const filters=computed(()=>[
  {label:'全部 '+wells.value.length,value:'all'},
  {label:'实时监测 '+wells.value.filter(item=>item.running).length,value:'live'},
  {label:'历史回放 '+wells.value.filter(item=>item.showReplay).length,value:'replay'},
]);
const filtered=computed(()=>wells.value.filter(item=>{
  const w=item.well;
  return [w.wellName,w.wellId,w.blockName].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()) &&
    (filter.value==='all' || (filter.value==='live' ? item.running : item.showReplay));
}));
watch([search,filter],()=>{page.value=1});
watch(filtered,rows=>{page.value=Math.min(page.value,Math.max(1,Math.ceil(rows.length/pageSize.value)))});
const visible=computed(()=>filtered.value.slice((page.value-1)*pageSize.value,page.value*pageSize.value));
function station(wellId:string, mode:'live'|'replay') {
  engine.value?.selectWell(wellId,mode==='live' ? 'realtime' : 'historyReplay');
  go('monitoring',{wellId,mode});
}
async function toggle(wellId:string,running:boolean) {
  if (!engine.value || busy.value.has(wellId)) return;
  busy.value.add(wellId);message.value='';
  try {
    const result=await (running ? engine.value.stopWellMonitoring(wellId,'realtime') : engine.value.startRealtimeMonitoring(wellId));
    if (!result.ok) message.value=result.message;
  } catch { message.value='监测操作失败'; }
  finally { busy.value.delete(wellId); }
}
</script>

<template>
  <main class="ops-page fleet">
    <div class="fleet-toolbar">
      <h1>循环监测总览</h1>
      <ElSegmented v-model="filter" :options="filters" aria-label="监测模式筛选"/>
      <ElInput v-model="search" clearable placeholder="搜索井名、区块" aria-label="搜索监测井"/>
      <ElButton type="primary" class="fleet-picker-action" @click="openPicker()">选择监测井</ElButton>
    </div>
    <p v-if="message" role="alert" class="page-error">{{ message }}</p>
    <div ref="list" class="fleet-list">
    <section v-if="!visible.length" class="fleet-well fleet-outline">
      <header><h2 role="status">{{ !engine?.realtimeWellsLoaded ? '正在读取井列表…' : wells.length ? '没有匹配的监测井' : '尚未选择监测井' }}</h2></header>
      <FleetCircuit/>
    </section>
    <section v-for="{well,running,replaying,showReplay,sourceLabel,at,readings,operation,alert,level} in visible" :key="well.wellId" class="fleet-well">
      <header>
        <div class="fleet-well-name"><h2>{{ well.wellName || well.wellId }}</h2><p v-if="well.blockName">{{ well.blockName }}</p></div>
        <dl class="fleet-metrics">
          <div class="fleet-operation"><dt>工况</dt><dd :title="operation">{{ operation }}</dd></div>
          <div><dt>井深</dt><dd>{{ format(readings?.wellDepth) }} m</dd></div>
          <div><dt>钻头深度</dt><dd>{{ format(readings?.bitDepth) }} m</dd></div>
        </dl>
        <span class="risk-label" :data-risk="level ?? 'unknown'">{{ level == null ? '风险未知' : 'L'+level+' '+risk[level] }}</span>
        <span class="fleet-source" :data-source="showReplay ? 'replay' : running ? 'live' : 'idle'">{{ sourceLabel }} <time v-if="at" :datetime="at" :title="formatSourceDateTime(at)+' · CST'">{{ showReplay ? formatSourceDateTime(at) : clock(at) }}</time></span>
        <div class="actions">
          <ElButton v-if="canOperate" size="small" :loading="busy.has(well.wellId)" :disabled="replaying" @click="toggle(well.wellId,running)">{{ running ? '停止' : '启动' }}</ElButton>
          <ElButton v-if="alert?.warningId" size="small" @click="go('event',{id:alert.backendEventId})">事件</ElButton>
          <ElButton size="small" @click="station(well.wellId,'replay')">回放</ElButton>
          <ElButton type="primary" size="small" @click="station(well.wellId,'live')">监测 →</ElButton>
        </div>
      </header>
      <FleetCircuit :well="well" :readings="readings"/>
    </section>
    </div>
    <footer class="fleet-footer">
      <span>{{ filtered.length }} 口井</span>
      <ElPagination v-if="filtered.length > pageSize" v-model:current-page="page" :page-size="pageSize" :total="filtered.length" :pager-count="5" layout="prev, pager, next" aria-label="多井总览分页"/>
    </footer>
    <ElDialog v-model="pickerOpen" title="选择监测井" append-to-body width="min(560px,94vw)">
      <ElInput v-model="pickerQuery" clearable aria-label="查找可选井" placeholder="搜索井名、井号或区块"/>
      <div class="well-picker-list" role="group" aria-label="监测井列表">
        <div v-for="well in availableWells" :key="well.wellId" class="well-picker-row">
          <ElCheckbox :model-value="monitored.has(well.wellId)" @change="chooseWell(well.wellId)">{{ well.wellName || well.wellId }}</ElCheckbox>
          <span>{{ well.blockName }}</span>
        </div>
        <p v-if="!availableWells.length" role="status">{{ engine?.realtimeWellsLoaded ? '没有可选的井' : '正在读取井列表…' }}</p>
      </div>
      <p v-if="pickerMessage" role="status" class="page-error">{{ pickerMessage }}</p>
      <p v-else-if="engine?.dataSourceState.message.startsWith('总览选择保存失败')" role="status" class="page-error">账户偏好同步失败，请重新选择。</p>
      <template #footer><div class="well-picker-footer"><span>已选 {{ monitored.size }} 口井</span><ElButton type="primary" @click="pickerOpen=false">完成</ElButton></div></template>
    </ElDialog>
  </main>
</template>
