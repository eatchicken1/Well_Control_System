<script setup lang="ts">
import { computed, h, nextTick, ref, shallowRef, watch } from 'vue';
import { ElButton, ElInput, ElMessage, ElMessageBox, ElPagination, ElSelect, ElOption } from 'element-plus';
import { acknowledgeWarningEvent, acknowledgeWarningEvents, fetchWarningEventDetail, fetchWarningEvents, fetchWarningReplayBatches, previewWarningAcknowledgements, warningRequestMessage, WarningRequestError,
  type WarningEventQuery, type WarningEventReviewDetail, type WarningEventReviewItem, type WarningEventReviewPage, type WarningReplayBatch } from '../api/warningsApi';
import { formatSourceDateTime } from '../lib/sourceTime';
import { auth, engine } from './runtimeBridge';
import { go, pageHref, route } from './navigation';
import { outletParameterText } from '../lib/telemetryContract';
import EventVerification from './EventVerification.vue';
import { eventHistory, traceTime } from './eventVerification';
import { displayedDuration, eventState, eventStateLabels, fieldParameter, incidentTitle, recordedLevel } from './eventPresentation';
import { readRiskIndex } from '../lib/kickProbability';

const isDetail=computed(()=>route.value.page==='event');
const id=computed(()=>isDetail.value ? route.value.params.get('id')?.trim() || '' : '');
const page=ref(1), status=ref<WarningEventQuery['status']>(), level=ref<number>(), well=ref('');
const mode=ref<NonNullable<WarningEventQuery['mode']>>('realtime');
const pageSize=ref(15), batchPage=ref(1), batchPageSize=15;
const batch=shallowRef<WarningReplayBatch>();
const batchStatusLabels:Record<string,string>={replaying:'回放中',paused:'已暂停',completed:'已完成',stopped:'已结束',failed:'失败',interrupted:'已中断',recorded:'旧记录'};
const browsingBatches=computed(()=>mode.value==='history_replay' && !batch.value);
const batchResult=shallowRef<Awaited<ReturnType<typeof fetchWarningReplayBatches>>>();
const result=shallowRef<WarningEventReviewPage>(), detail=shallowRef<WarningEventReviewDetail>();
const detailTabs=[{key:'verify',label:'事件验证'},{key:'overview',label:'事件概览'}] as const;
const detailTab=ref<typeof detailTabs[number]['key']>('verify'), locateStart=ref(0);
const loading=ref(false), error=ref(''), refresh=ref(0), comment=ref(''), submitting=ref(false);
const listReady=ref(false);
const canOperate=computed(()=>['admin','administrator','engineer','operator'].includes(auth.value?.user?.role || ''));
const filters=computed<WarningEventQuery>(()=>({
  mode:mode.value, wellId:well.value||undefined, sessionCode:batch.value?.sessionCode,
  status:mode.value==='realtime' ? status.value||undefined : undefined, level:level.value || undefined,
  page:page.value,pageSize:pageSize.value,
}));
watch([status,level,well,mode,batch,pageSize],()=>{page.value=1},{flush:'sync'});
watch([well,mode],()=>{batch.value=undefined;batchPage.value=1;batchResult.value=undefined});
watch(id,()=>{detail.value=undefined;comment.value='';detailTab.value='verify';locateStart.value=0});
watch([isDetail,id,filters,refresh],async ([show,selected,query],_,cleanup)=>{
  if (!show && browsingBatches.value) {
    result.value=undefined;listReady.value=false;
    return;
  }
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
        const lastPage=Math.max(1,response.totalPages);
        if (page.value>lastPage) {page.value=lastPage;return}
        result.value=response;
        listReady.value=true;
      }
    }
  } catch (cause) { if (!controller.signal.aborted) error.value=warningRequestMessage(cause,'事件读取失败，请刷新重试。'); }
  finally {if (!controller.signal.aborted) loading.value=false;}
},{immediate:true});
watch([isDetail,browsingBatches,well,batchPage,refresh],async ([show,browsing,wellId,currentPage],_,cleanup)=>{
  if (show || !browsing) return;
  const controller=new AbortController();cleanup(()=>controller.abort());
  loading.value=true;error.value='';
  try {
    const response=await fetchWarningReplayBatches(wellId,currentPage,batchPageSize,controller.signal);
    if (controller.signal.aborted) return;
    const lastPage=Math.max(1,Math.ceil(response.total/batchPageSize));
    if (currentPage>lastPage) {batchPage.value=lastPage;return}
    batchResult.value=response;
  } catch (cause) {
    if (!controller.signal.aborted) error.value=warningRequestMessage(cause,'回放批次读取失败，请刷新重试。');
  } finally {
    if (!controller.signal.aborted) loading.value=false;
  }
},{immediate:true});
const item=computed(()=>detail.value?.event);
const reviewedHistory=computed(()=>detail.value ? eventHistory(detail.value) : undefined);
const eventTitle=computed(()=>{
  const opening=reviewedHistory.value?.opening.comparisons;
  const parameters=opening?.map(comparison=>comparison.parameter).filter(Boolean) || [];
  return parameters.length ? incidentTitle([...new Set(parameters)].slice(0,3).join('、')) : titleOf(item.value);
});
const latestRisk=computed(()=>readRiskIndex(detail.value?.latestFrame?.riskIndex));
const peakRisk=computed(()=>readRiskIndex(detail.value?.latestFrame?.peakEventRiskIndex));
const eventDuration=computed(()=>item.value ? displayedDuration({
  start:item.value.startTime, resolvedAt:item.value.endTime, lastObservedAt:detail.value?.latestFrame?.sampleTime,
}) : '—');
function titleOf(event?:WarningEventReviewItem) {
  return incidentTitle(outletParameterText(event?.eventTitle || event?.primaryParameter || ''));
}
function stateOf(event:WarningEventReviewItem) {
  const state=eventState(event.incidentState || event.candidateState || event.status);
  return state === 'closed' ? state : event.endTime ? 'ended' : state;
}
function levelOf(value:unknown) {
  const level=recordedLevel(value);
  return level == null ? '—' : 'L'+level;
}
const alarmSummary=computed(()=>reviewedHistory.value?.opening.notes.join(' ') || '');
const reviewResult=computed(()=>detail.value?.acknowledgements.find(record=>record.action==='false-positive' || record.action==='acknowledge'));
const canAcknowledge=computed(()=>item.value?.mode==='realtime' && Number.isSafeInteger(item.value?.warningId) && Number(item.value?.warningId)>0);
function selectDetailTab(key:typeof detailTab.value, focus=false) {
  detailTab.value=key;
  if (focus) void nextTick(()=>document.getElementById(`event-tab-${key}`)?.focus());
}
function tabKey(event:KeyboardEvent) {
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  selectDetailTab(event.key==='Home' ? 'verify' : event.key==='End' ? 'overview' : detailTab.value==='overview' ? 'verify' : 'overview',true);
}
function locateOriginal() {
  selectDetailTab('verify',true);
  locateStart.value++;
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
  if (mode.value!=='realtime' || !canOperate.value || submitting.value || loading.value || !listReady.value) return;
  const query={...filters.value,page:undefined,pageSize:undefined};
  submitting.value=true;
  try {
    const { targets }=await previewWarningAcknowledgements(query);
    if (!targets.length) {ElMessage.info('当前筛选范围内已无待确认事件。');refresh.value++;return}
    const ids=targets.map(target=>target.warningId);
    const byWell=new Map<string,number>();
    for (const {wellName} of targets) byWell.set(wellName,(byWell.get(wellName)??0)+1);
    const onPage=new Set(result.value?.events.map(event=>event.warningId));
    const beyondPage=ids.filter(id=>!onPage.has(id)).length;
    const totalPending=result.value?.summary.unacknowledged ?? 0;
    const scope=h('div',[
      h('p',`本次确认 ${ids.length} 条实时事件，涉及 ${byWell.size} 口井。`),
      h('p',beyondPage ? `其中 ${beyondPage} 条在当前页之外。` : '本次事件均在当前页。'),
      ...(totalPending>ids.length && ids.length===500 ? [h('p','每次最多确认 500 条，完成后可继续处理余下事件。')] : []),
      h('ul',{class:'warning-confirm-wells'},[...byWell].map(([name,count])=>h('li',`${name} · ${count} 条`))),
    ]);
    try {await ElMessageBox.confirm(scope,'批量确认',{type:'warning',confirmButtonText:'确认这些事件',cancelButtonText:'取消'});}
    catch {return;}
    const outcome=await acknowledgeWarningEvents(query,undefined,ids);
    ElMessage.success(`已确认 ${outcome.acknowledged} / ${ids.length} 条事件。`);
    refresh.value++;window.dispatchEvent(new Event('wcs:refresh-warning-events'));
  } catch (cause) {error.value=warningRequestMessage(cause,'批量确认失败，请重试。');}
  finally {submitting.value=false;}
}
</script>

<template>
  <main class="ops-page review-desk" :class="{'event-review-page':isDetail}">
    <header v-if="!isDetail" class="page-heading"><h1>报警与事件</h1><ElButton @click="refresh++">刷新</ElButton></header>
    <header v-else class="event-detail-heading">
      <div class="event-heading-main">
        <ElButton size="small" @click="go('alarms')">← 事件列表</ElButton>
        <span v-if="item" class="risk-label" :data-risk="item.highestLevel">最高 L{{ item.highestLevel }}</span>
        <h1 :title="item ? eventTitle : undefined">{{ item ? eventTitle : '报警事件详情' }}</h1>
      </div>
      <p v-if="item" class="event-heading-meta"><span>{{ item.wellName }}</span><span>{{ item.mode==='history_replay' ? '历史回放' : item.mode==='realtime' ? '实时监测' : '来源未记录' }}</span>
        <span class="incident-state" :data-state="stateOf(item)">{{ eventStateLabels[stateOf(item)] }}</span>
        <span v-if="item.mode==='realtime'">{{ reviewResult?.action==='false-positive' ? '已标记误报' : item.isAcknowledged ? '已确认' : canAcknowledge ? '待确认' : '仅复核' }}</span></p>
      <div class="actions event-heading-actions"><ElButton size="small" @click="refresh++">刷新</ElButton></div>
    </header>
    <p v-if="error" class="page-error" role="alert">{{ error }}</p>
    <template v-if="!isDetail">
      <div class="page-toolbar">
        <ElButton :type="mode==='realtime' ? 'primary' : 'default'" :aria-pressed="mode==='realtime'" @click="mode='realtime'">实时事件</ElButton>
        <ElButton :type="mode==='history_replay' ? 'primary' : 'default'" :aria-pressed="mode==='history_replay'" @click="mode='history_replay'">历史回放</ElButton>
        <ElSelect v-model="well" clearable placeholder="所有井" aria-label="按井筛选"><ElOption v-for="w in engine?.wells" :key="w.wellId" :label="w.wellName" :value="w.wellId"/></ElSelect>
        <ElSelect v-if="!browsingBatches" v-model="level" clearable placeholder="全部等级" aria-label="按等级筛选"><ElOption v-for="n in [2,3,4]" :key="n" :label="'L'+n" :value="n"/></ElSelect>
        <ElSelect v-if="mode==='realtime'" v-model="status" clearable placeholder="全部状态" aria-label="按状态筛选"><ElOption label="进行中" value="active"/><ElOption label="已结束" value="ended"/><ElOption label="待确认" value="unacknowledged"/><ElOption label="已确认" value="acknowledged"/></ElSelect>
        <ElButton v-if="mode==='realtime' && canOperate && result?.summary.unacknowledged" :loading="submitting" :disabled="!listReady" @click="acknowledgeFiltered">批量确认</ElButton>
      </div>
      <template v-if="browsingBatches">
        <div class="data-sheet"><table aria-label="回放批次"><thead><tr><th>井号</th><th>回放起点 · CST</th><th>已播至 · CST</th><th>批次状态</th><th>事件数</th><th>发起时间 · CST</th><th>发起人</th><th>操作</th></tr></thead><tbody>
          <tr v-for="entry in loading || error ? [] : batchResult?.batches" :key="entry.sessionCode">
            <td>{{ entry.wellName }}</td><td>{{ formatSourceDateTime(entry.startTime) }}</td>
            <td :title="entry.status==='recorded' ? '旧批次最后存档的测点时间' : undefined">{{ formatSourceDateTime(entry.lastSampleTime) || '—' }}</td>
            <td>{{ batchStatusLabels[entry.status] || '—' }}</td><td>{{ entry.eventCount }}</td><td>{{ formatSourceDateTime(entry.createdAt) }}</td>
            <td>{{ entry.startedBy }}</td><td><ElButton link type="primary" @click="batch=entry">查看本批事件 →</ElButton></td>
          </tr>
        </tbody></table><p v-if="loading || !error && !batchResult?.batches.length" class="page-empty">{{ loading ? '正在读取回放批次' : '暂无回放批次' }}</p></div>
        <ElPagination v-if="batchResult" v-model:current-page="batchPage" :page-size="batchPageSize" :total="batchResult.total" :disabled="loading" layout="total, prev, pager, next" aria-label="回放批次分页"/>
      </template>
      <template v-else>
      <div v-if="batch" class="page-toolbar">
        <ElButton @click="batch=undefined">返回回放批次</ElButton>
        <p class="page-note">{{ batch.wellName }} · 回放起点 {{ formatSourceDateTime(batch.startTime) }} · 发起于 {{ formatSourceDateTime(batch.createdAt) }} · {{ batchStatusLabels[batch.status] || '—' }} · {{ batch.eventCount }} 条事件</p>
      </div>
      <div class="data-sheet"><table aria-label="井控监测事件"><thead><tr><th>井号 / 事件</th><th>事件状态</th><th>当前 / 最高等级</th><th>开始时间 · CST</th><th>持续时间</th><th v-if="mode==='realtime'">人工确认</th><th>操作</th></tr></thead><tbody>
        <tr v-for="event in listReady ? result?.events : []" :key="event.eventId">
          <td><div class="event-list-identity"><small>{{ event.wellName }}</small><a v-if="event.eventId" :href="pageHref('event',{id:event.eventId})">{{ titleOf(event) }}</a><strong v-else>{{ titleOf(event) }}</strong><small v-if="event.primaryParameter && event.primaryParameter!==titleOf(event)">{{ fieldParameter(event.primaryParameter) }}</small></div></td>
          <td><span class="incident-state" :data-state="stateOf(event)">{{ eventStateLabels[stateOf(event)] }}</span></td>
          <td><span class="event-list-levels">{{ levelOf(event.currentLevel) }} <span aria-hidden="true">/</span> <span class="risk-label" :data-risk="event.highestLevel">{{ levelOf(event.highestLevel) }}</span></span></td>
          <td>{{ formatSourceDateTime(event.startTime) || '—' }}</td><td>{{ event.endTime ? displayedDuration({start:event.startTime,resolvedAt:event.endTime}) : '—' }}</td>
          <td v-if="mode==='realtime'">{{ event.isAcknowledged ? '已确认' : event.warningId>0 ? '未确认' : '仅复核' }}</td><td><ElButton link type="primary" :disabled="!event.eventId" @click="go('event',{id:event.eventId})">详情 →</ElButton></td>
        </tr>
      </tbody></table><p v-if="loading || !error && !result?.events.length" class="page-empty">{{ loading ? '正在读取事件' : '暂无符合条件的事件' }}</p></div>
      <ElPagination v-if="result" v-model:current-page="page" v-model:page-size="pageSize" :page-sizes="[15,30,50]" :total="result.total" :disabled="loading" layout="total, sizes, prev, pager, next" aria-label="事件分页"/>
      </template>
    </template>
    <template v-else-if="item && detail">
      <div class="event-detail-bar">
        <div class="event-detail-tabs" role="tablist" aria-label="事件详情" @keydown="tabKey">
          <button v-for="tab in detailTabs" :id="`event-tab-${tab.key}`" :key="tab.key" type="button" role="tab" :aria-selected="tab.key===detailTab"
            :aria-controls="`event-tabpanel-${tab.key}`" :tabindex="tab.key===detailTab ? 0 : -1" @click="selectDetailTab(tab.key)">{{ tab.label }}</button>
        </div>
        <div class="event-time-summary">
          <dl class="event-identity-facts" aria-label="事件概况与时间 CST"><div><dt>当前等级</dt><dd>{{ levelOf(item.currentLevel) }}</dd></div>
            <div v-if="latestRisk!=null"><dt>最新风险指数</dt><dd>{{ latestRisk.toFixed(1) }}</dd></div>
            <div v-if="peakRisk!=null"><dt>峰值风险指数</dt><dd>{{ peakRisk.toFixed(1) }}</dd></div>
            <div><dt>开始</dt><dd>{{ traceTime(item.startTime) }}</dd></div>
            <div v-if="reviewedHistory?.peakTime"><dt>首次达最高</dt><dd>{{ traceTime(reviewedHistory.peakTime) }}</dd></div>
            <div v-if="item.endTime"><dt>结束</dt><dd>{{ traceTime(item.endTime) }}</dd></div>
            <div><dt>持续</dt><dd>{{ eventDuration }}</dd></div></dl><span aria-hidden="true" class="page-note">CST</span>
        </div>
      </div>
      <div v-show="detailTab==='verify'" id="event-tabpanel-verify" class="event-detail-panel" role="tabpanel" aria-labelledby="event-tab-verify">
        <EventVerification :detail="detail" :active="detailTab==='verify'" :locate-start="locateStart" :refresh-key="refresh" />
      </div>
      <div v-show="detailTab==='overview'" id="event-tabpanel-overview" class="event-detail-panel event-overview-grid" role="tabpanel" aria-labelledby="event-tab-overview">
        <section class="data-block event-overview-card" aria-labelledby="event-overview-heading"><header class="event-card-head"><h2 id="event-overview-heading">报警摘要</h2><ElButton size="small" @click="locateOriginal">查看录井曲线</ElButton></header>
          <dl class="event-overview-facts"><div><dt>井名</dt><dd>{{ item.wellName }}</dd></div><div><dt>最高报警等级</dt><dd>{{ levelOf(item.highestLevel) }}</dd></div>
            <div><dt>事件状态</dt><dd>{{ eventStateLabels[stateOf(item)] }}</dd></div><div><dt>持续时间</dt><dd>{{ eventDuration }}</dd></div></dl>
          <div class="event-overview-reason"><h3>首次发现的异常</h3><p>{{ alarmSummary }}</p></div>
          <div v-if="item.abnormalParameters?.length" class="event-overview-reason"><h3>异常参数</h3><p>{{ item.abnormalParameters.map(parameter=>fieldParameter(parameter)).join('、') }}</p></div>
        </section>
        <aside class="data-block event-review-actions" aria-labelledby="review-actions-heading"><header class="event-card-head"><h2 id="review-actions-heading">复核记录</h2></header>
          <div v-if="canOperate && canAcknowledge && !item.isAcknowledged" class="event-review-form"><ElInput v-model="comment" type="textarea" :rows="3" placeholder="复核意见" aria-label="复核意见"/><div class="actions"><ElButton type="primary" :loading="submitting" :disabled="loading" @click="acknowledge('acknowledge')">确认事件</ElButton><ElButton :disabled="loading || submitting" @click="acknowledge('false-positive')">标记误报</ElButton></div></div>
          <ol v-if="detail.acknowledgements.length" class="event-ledger review-history"><li v-for="record in detail.acknowledgements" :key="record.acknowledgementId"><b>{{ record.action==='false-positive' ? '标记误报' : '确认事件' }} · {{ record.user }}</b><time>{{ formatSourceDateTime(record.acknowledgedAt) }}</time><span v-if="record.comment">{{ record.comment }}</span></li></ol>
          <p v-else class="page-note event-source-note">{{ item.mode==='history_replay' ? '回放批次无实时确认记录。' : '暂无确认记录。' }}</p>
        </aside>
      </div>
    </template>
    <p v-else-if="loading" class="event-curve-message" role="status">正在读取事件详情…</p>
  </main>
</template>
