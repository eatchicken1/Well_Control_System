<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { ElButton, ElInput, ElPagination, ElSelect, ElOption } from 'element-plus';
import { acknowledgeWarningEvent, acknowledgeWarningEvents, fetchWarningEventDetail, fetchWarningEventTrend, fetchWarningEvents, warningRequestMessage, WarningRequestError,
  type WarningEventQuery, type WarningEventReviewDetail, type WarningEventReviewPage, type WarningEventReviewTrend } from '../api/warningsApi';
import { formatSourceDateTime } from '../lib/sourceTime';
import { auth, engine } from './runtimeBridge';
import { go, openWarningWindow, route } from './navigation';
import { format } from './model';
import { ElMessageBox } from 'element-plus';
import { outletParameterText } from '../lib/telemetryContract';

const isDetail=computed(()=>route.value.page==='event');
const id=computed(()=>isDetail.value ? route.value.params.get('id')?.trim() || '' : '');
const page=ref(1), status=ref<WarningEventQuery['status']>(), level=ref<number>(), well=ref('');
const result=shallowRef<WarningEventReviewPage>(), detail=shallowRef<WarningEventReviewDetail>();
const cursor=shallowRef<{sampleTime:string;frameId:number}>();
const trend=shallowRef<WarningEventReviewTrend>(), trendRequested=ref(false), trendLoading=ref(false), trendError=ref(''), trendRevision=ref(0);
const loading=ref(false), error=ref(''), refresh=ref(0), comment=ref(''), submitting=ref(false);
const listReady=ref(false);
const canOperate=computed(()=>['admin','administrator','engineer','operator'].includes(auth.value?.user?.role || ''));
const filters=computed<WarningEventQuery>(()=>({wellId:well.value||undefined,status:status.value||undefined,level:level.value || undefined,page:page.value,pageSize:30}));
watch([status,level,well],()=>{page.value=1});
watch(id,()=>{cursor.value=undefined;detail.value=undefined;comment.value='';trendRequested.value=false;trend.value=undefined;trendError.value='';trendLoading.value=false});
watch([isDetail,id,filters,refresh],async ([show,selected,query],_,cleanup)=>{
  loading.value=true;error.value='';
  if (!show) listReady.value=false;
  const controller=new AbortController();cleanup(()=>controller.abort());
  try {
    if (show) {
      if (!selected) { error.value='缺少事件编号，请返回事件列表重新打开。'; return; }
      const response=await fetchWarningEventDetail(selected,controller.signal,undefined,undefined,false).catch(async cause=>{
        if (!(cause instanceof WarningRequestError) || cause.status!==404 || !/^\d+$/.test(selected) || controller.signal.aborted) throw cause;
        // Previous Vue links used warningId. Try the authorized list only once;
        // the server still owns resolution of older IDs outside that list page.
        const list=await fetchWarningEvents({page:1,pageSize:80},controller.signal);
        const matches=list.events.filter(event=>String(event.warningId)===selected);
        const eventId=matches.length===1 ? matches[0].eventId : '';
        if (!eventId || eventId===selected) throw cause;
        if (!controller.signal.aborted) go('event',{id:eventId},true);
      });
      if (!controller.signal.aborted && response) detail.value=response;
    } else {
      const response=await fetchWarningEvents(query,controller.signal);
      if (!controller.signal.aborted) {
        result.value=response;
        listReady.value=true;
      }
    }
  } catch (cause) { if (!controller.signal.aborted) error.value=warningRequestMessage(cause,'事件读取失败，请刷新重试。'); }
  finally {if (!controller.signal.aborted) loading.value=false;}
},{immediate:true});
const item=computed(()=>detail.value?.event);
watch([()=>item.value?.eventId,trendRequested,cursor,trendRevision],async ([eventId,requested,before],_,cleanup)=>{
  if (!eventId || !requested) return;
  const controller=new AbortController();cleanup(()=>controller.abort());
  trendLoading.value=true;trendError.value='';
  try {
    const window=await fetchWarningEventTrend(eventId,controller.signal,undefined,before);
    if (!controller.signal.aborted) trend.value=window;
  } catch (cause) {
    if (!controller.signal.aborted) trendError.value=warningRequestMessage(cause,'历史测点读取失败，请重试。');
  } finally { if (!controller.signal.aborted) trendLoading.value=false; }
});
function retryTrend() {
  if (!trendRequested.value) trendRequested.value=true;
  else trendRevision.value++;
}
const canAcknowledge=computed(()=>Number.isSafeInteger(item.value?.warningId) && Number(item.value?.warningId)>0);
function openWindow(page:'analysis'|'monitoring',time?:string) {
  const event=item.value;
  if (!event) return;
  const wellKey=engine.value?.wells.find(well=>well.databaseId===event.wellId)?.wellId || event.wellKey;
  openWarningWindow(wellKey,event.eventId,event.eventId,time || detail.value?.latestFrame?.sampleTime || event.startTime,page);
}
async function acknowledge(action:'acknowledge'|'false-positive') {
  if (!item.value || !canOperate.value || !canAcknowledge.value || submitting.value || loading.value) return;
  if (action==='false-positive' && !comment.value.trim()) {error.value='标记误报前请填写复核依据';return}
  submitting.value=true;error.value='';
  try {
    await acknowledgeWarningEvent(item.value.warningId,comment.value,action);
    comment.value='';refresh.value++;
    window.dispatchEvent(new Event('wcs:refresh-warning-events'));
  } catch (cause) {error.value=warningRequestMessage(cause,'事件确认失败，请重试。');}
  finally {submitting.value=false;}
}
async function acknowledgeFiltered() {
  if (!canOperate.value || submitting.value || loading.value || !listReady.value) return;
  const query={...filters.value,page:undefined,pageSize:undefined};
  submitting.value=true;
  try {
    try {await ElMessageBox.confirm('确认当前筛选范围内的未确认事件？','批量确认',{type:'warning'});}
    catch {return;}
    await acknowledgeWarningEvents(query);
    refresh.value++;window.dispatchEvent(new Event('wcs:refresh-warning-events'));
  } catch (cause) {error.value=warningRequestMessage(cause,'批量确认失败，请重试。');}
  finally {submitting.value=false;}
}
</script>

<template>
  <main class="ops-page review-desk">
    <header class="page-heading"><div><h1>{{ isDetail ? '报警事件详情' : '报警与事件' }}</h1><p v-if="isDetail && item">{{ item.wellName }}</p></div>
      <div class="actions"><ElButton v-if="isDetail" @click="go('alarms')">返回事件列表</ElButton><ElButton @click="refresh++">刷新</ElButton></div></header>
    <p v-if="error" class="page-error" role="alert">{{ error }}</p>
    <template v-if="!isDetail">
      <div class="page-toolbar">
        <ElSelect v-model="well" clearable placeholder="所有井" aria-label="按井筛选"><ElOption v-for="w in engine?.wells" :key="w.wellId" :label="w.wellName" :value="w.wellId"/></ElSelect>
        <ElSelect v-model="level" clearable placeholder="全部等级" aria-label="按等级筛选"><ElOption v-for="n in [1,2,3,4]" :key="n" :label="'L'+n" :value="n"/></ElSelect>
        <ElSelect v-model="status" clearable placeholder="全部状态" aria-label="按状态筛选"><ElOption label="进行中" value="active"/><ElOption label="已结束" value="ended"/><ElOption label="待确认" value="unacknowledged"/><ElOption label="已确认" value="acknowledged"/></ElSelect>
        <ElButton v-if="canOperate && result?.summary.unacknowledged" :loading="submitting" :disabled="!listReady" @click="acknowledgeFiltered">批量确认</ElButton>
      </div>
      <div class="data-sheet"><table><thead><tr><th>等级</th><th>井号</th><th>事件</th><th>开始时间 · CST</th><th>确认</th><th>操作</th></tr></thead><tbody>
        <tr v-for="event in result?.events" :key="event.eventId">
          <td><span class="risk-label" :data-risk="event.highestLevel">L{{ event.highestLevel }}</span></td><td>{{ event.wellName }}</td>
          <td>{{ outletParameterText(event.eventTitle || event.primaryParameter || '监测事件') }}</td><td>{{ formatSourceDateTime(event.startTime) }}</td>
          <td>{{ event.isAcknowledged ? '已确认' : event.warningId>0 ? '未确认' : '仅复核' }}</td><td><ElButton link type="primary" :disabled="!event.eventId" @click="go('event',{id:event.eventId})">复核 →</ElButton></td>
        </tr>
      </tbody></table><p v-if="!result?.events.length" class="page-empty">{{ loading ? '正在读取事件' : '暂无符合条件的事件' }}</p></div>
      <ElPagination v-if="result" v-model:current-page="page" :page-size="30" :total="result.total" layout="total, prev, pager, next"/>
    </template>
    <template v-else-if="item && detail">
      <section class="data-block event-identity" aria-label="事件摘要">
        <div><header><span class="risk-label" :data-risk="item.highestLevel">最高 L{{ item.highestLevel }}</span><h2>{{ outletParameterText(item.eventTitle || item.primaryParameter || '监测事件') }}</h2></header>
          <p v-if="item.physicalDescription">{{ outletParameterText(item.physicalDescription) }}</p></div>
        <dl class="key-facts"><div><dt>事件起始 · CST</dt><dd>{{ formatSourceDateTime(item.startTime) }}</dd></div><div><dt>结束 · CST</dt><dd>{{ formatSourceDateTime(item.endTime) || '—' }}</dd></div><div><dt>确认状态</dt><dd>{{ item.isAcknowledged ? item.acknowledgedBy || '已确认' : canAcknowledge ? '未确认' : '仅复核' }}</dd></div></dl>
        <div class="actions"><ElButton type="primary" @click="openWindow('analysis')">井控分析</ElButton><ElButton @click="openWindow('monitoring',item.startTime)">定位原始曲线</ElButton></div>
      </section>
      <div class="event-review-layout">
      <div class="event-observations">
      <section class="data-block review-evidence" aria-labelledby="review-evidence-heading"><header><h2 id="review-evidence-heading">观测证据</h2></header>
        <div v-if="detail.evidenceComparisons?.length" class="data-sheet"><table><thead><tr><th>观测参数</th><th>参考</th><th>实测</th><th>变化</th><th>观测时间 · CST</th></tr></thead><tbody>
          <tr v-for="(observation,i) in detail.evidenceComparisons" :key="i"><td>{{ outletParameterText(observation.parameter) }}</td><td>{{ format(observation.referenceValue) }}</td><td>{{ format(observation.observedValue) }}</td><td>{{ format(observation.change) }} {{ observation.unit }}</td><td><ElButton v-if="observation.observationTime" link type="primary" @click="openWindow('monitoring',observation.observationTime)">{{ formatSourceDateTime(observation.observationTime) }}</ElButton><span v-else>—</span></td></tr>
        </tbody></table></div><p v-else class="page-note">暂无观测对照</p>
      </section>
      <section class="data-block"><header><h2>事件过程</h2></header>
        <ol class="event-ledger"><li v-for="node in detail.lifecycle" :key="node.revisionSequence"><time>{{ formatSourceDateTime(node.sampleTime) }}</time><b>L{{ node.publicLevel }} · {{ ({open:'告警',watch:'观察',hold:'待复核',recovery:'恢复观察',resolved:'已结束'} as Record<string,string>)[node.eventState?.toLowerCase()] || '状态更新' }}</b></li></ol>
        <p v-if="!detail.lifecycle.length" class="page-note">暂无状态变更记录</p>
      </section>
      <section class="data-block" aria-labelledby="review-window-heading"><header><h2 id="review-window-heading">历史测点</h2><span v-if="trend && !trendError && !trendLoading" class="page-note">{{ trend.trend?.length || 0 }} 个测点</span></header>
        <p v-if="trendError" class="page-error" role="alert">{{ trendError }}</p>
        <p v-else-if="trend && !trendLoading && !trend.trend?.length" class="page-note">此区段暂无测点</p>
        <dl v-else-if="trend?.trend?.length && !trendLoading" class="key-facts"><div><dt>区段起点</dt><dd>{{ formatSourceDateTime(trend.trend[0].sampleTime) }}</dd></div><div><dt>区段终点</dt><dd>{{ formatSourceDateTime(trend.trend.at(-1)?.sampleTime) }}</dd></div></dl>
        <div class="actions">
          <ElButton v-if="!trend || trendError" :loading="trendLoading" @click="retryTrend">{{ trendError ? '重新读取测点' : '载入测点窗口' }}</ElButton>
          <ElButton v-if="trend?.trendNextCursor && !trendError" :loading="trendLoading" @click="cursor=trend.trendNextCursor || undefined">查看更早测点</ElButton>
          <ElButton v-if="cursor && !trendError" :disabled="trendLoading" @click="cursor=undefined">返回最新区段</ElButton>
          <ElButton v-if="trend?.trend?.length && !trendError" :disabled="trendLoading" @click="openWindow('monitoring',trend.trend[0].sampleTime)">打开此段曲线</ElButton>
        </div>
      </section>
      </div>
      <aside class="data-block event-review-actions" aria-labelledby="review-actions-heading"><header><h2 id="review-actions-heading">事件复核</h2></header>
        <div v-if="canOperate && canAcknowledge && !item.isAcknowledged" class="event-review-form"><ElInput v-model="comment" type="textarea" :rows="3" placeholder="复核意见" aria-label="复核意见"/><div class="actions"><ElButton type="primary" :loading="submitting" :disabled="loading" @click="acknowledge('acknowledge')">确认事件</ElButton><ElButton :disabled="loading || submitting" @click="acknowledge('false-positive')">标记误报</ElButton></div></div>
        <h3>确认记录</h3>
        <ol v-if="detail.acknowledgements.length" class="event-ledger review-history"><li v-for="record in detail.acknowledgements" :key="record.acknowledgementId"><b>{{ record.user }}</b><time>{{ formatSourceDateTime(record.acknowledgedAt) }}</time><span>{{ record.comment || (record.action==='false-positive' ? '标记误报' : '确认事件') }}</span></li></ol>
        <p v-else class="page-note">暂无确认记录</p>
      </aside>
      </div>
    </template>
    <section v-else class="data-block">
      <header><h2>{{ loading ? '正在读取事件详情…' : '事件详情未就绪' }}</h2></header>
      <dl class="key-facts"><div><dt>事件起始</dt><dd>—</dd></div><div><dt>结束</dt><dd>—</dd></div><div><dt>确认状态</dt><dd>—</dd></div></dl>
    </section>
  </main>
</template>
