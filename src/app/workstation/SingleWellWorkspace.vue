<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import type { Alert, ReplaySpeed, SelectedWellViewState } from '../context/WellControlContext';
import { fetchWarningEventDetail, fetchWarningEventTrend, warningRequestMessage, type WarningEventReviewDetail } from '../api/warningsApi';
import type { WellboreProfile } from '../api/wellboreProfileApi';
import { isTrueFlowSemantic,outletDisplayUnit } from '../lib/telemetryContract';
import { formatSourceDateTime } from '../lib/sourceTime';
import { persistedEventAlert } from '../lib/persistedEventAlerts';
import Station from './App.vue';
import { monitoringEvents, reviewFrames, streamFrames } from './runtime';
import { sourceAt, type EventRecord, type Palette, type Signal } from './model';
import { auth, engine } from './runtimeBridge';
import { go, openWarningWindow, route } from './navigation';
import { isMonitoringRuntimeActive } from '../lib/monitoringRemovalGuard';
import { monitoringMode } from './monitoringPreferences';

type Mode = 'live' | 'replay';
type Props = { page:'monitoring'|'analysis'; wellId:string; theme:Palette; wellboreProfile:WellboreProfile|null; persistedAlerts:Alert[]; checkpointWarning:string };
const localTime = (time?:string|null) => formatSourceDateTime(time).replace(' ','T');
const connectionLabels: Record<string,string> = {
  connected:'实时已连接', connecting:'实时接入中', reconnecting:'实时重连中', catchingUp:'实时补齐中',
  disconnected:'实时已离线', error:'实时连接异常', unauthorized:'实时认证失败', paused:'实时已停止',
};

const input = defineProps<Props>();
const query = computed(()=>route.value.params);
const mode = computed<Mode>(()=>monitoringMode(query.value));
const archive = computed(()=>query.value.get('archive') === '1');
const sourceMode = computed(()=>mode.value === 'replay' ? 'historyReplay' as const : 'realtime' as const);
const requestedWell = computed(()=>input.wellId);
const activeWell = computed(()=>engine.value?.selectedWellId || '');
watch([requestedWell,activeWell,sourceMode,()=>engine.value?.wells],([well,active,source,wells])=>{
  if (well && active !== well && wells?.some(item=>item.wellId===well)) engine.value?.selectWell(well,source);
},{immediate:true});
watch([sourceMode,()=>Boolean(engine.value)],([mode])=>engine.value?.activateViewMode(mode),{immediate:true});
const [reviewResult,message] = [shallowRef<{ key:string; detail:WarningEventReviewDetail|null; error?:string }>(),shallowRef<{key:string;text:string}>()];
const session = computed(()=>{
  const runtime=engine.value;
  if (!runtime) return undefined;
  const {selectedWellId}=runtime;
  const modeValue=mode.value, isArchive=archive.value, params=query.value;
  const pendingWell=!!requestedWell.value && requestedWell.value!==selectedWellId;
  const requestedEvent=params.get('event') || undefined;
  const view = modeValue === 'replay' ? runtime.historyWellView : runtime.realtimeWellView;
  const history = runtime.historyRuntimeStates[selectedWellId];
  const live = runtime.wellRuntimeStates[selectedWellId];
  const alerts = (()=>{
    const activeSession = modeValue === 'replay' ? history?.sessionCode : live?.sessionCode;
    const items = new Map<string,Alert>();
    for (const alert of input.persistedAlerts) {
      if (alert.wellId===selectedWellId && (modeValue==='live' || activeSession && alert.sessionCode===activeSession))
        items.set(alert.backendEventId,alert);
    }
    for (const alert of runtime.alerts) {
      if (alert.wellId!==selectedWellId || !activeSession || alert.sessionCode!==activeSession) continue;
      const persisted = items.get(alert.backendEventId);
      items.set(alert.backendEventId,persisted ? {
        ...persisted,...alert,warningId:alert.warningId ?? persisted.warningId,
        acknowledged:persisted.acknowledged || alert.acknowledged, endTime:persisted.endTime || alert.endTime,
      } : alert);
    }
    return [...items.values()];
  })();
  const eventSession = modeValue === 'replay' ? history?.sessionCode : live?.sessionCode;
  const review = alerts.find(item=>item.backendEventId===(isArchive ? requestedEvent : view.backendDetection.eventId) &&
    (isArchive || eventSession && item.sessionCode===eventSession));
  const reviewId = isArchive ? requestedEvent || params.get('review') || undefined
    : review && (review.warningId || ('persisted' in review && review.persisted===true)) ? review.backendEventId : undefined;
  const reviewKey = [selectedWellId,modeValue,isArchive ? 'archive' : eventSession,reviewId,isArchive ? params.get('time') : ''].join(':');
  return {runtime,selectedWellId,pendingWell,requestedEvent,modeValue,isArchive,params,view,history,live,alerts,reviewId,reviewKey};
});
watch([()=>session.value?.pendingWell ? '' : session.value?.reviewKey,
  ()=>archive.value ? query.value.get('time') : null],async ([key,time],_old,onCleanup)=>{
  const active=session.value;
  if (!key || !active?.reviewId) return;
  const controller=new AbortController();onCleanup(()=>controller.abort());
  try {
    let detail=await fetchWarningEventDetail(active.reviewId,controller.signal,undefined,undefined,active.isArchive);
    if (controller.signal.aborted) return;
    const clean=(value:string)=>value.replace(/[\s_-]/g,'').toLowerCase();
    const matchesWell=(event:WarningEventReviewDetail['event'])=>active.runtime.wellInfo.databaseId != null && event.wellId > 0
      ? event.wellId===active.runtime.wellInfo.databaseId : clean(event.wellKey || '')===clean(active.selectedWellId);
    if (!matchesWell(detail.event)) throw new Error('事件与当前井不匹配，请从事件列表重新打开。');
    if (active.requestedEvent && detail.event.eventId!==active.requestedEvent) throw new Error('事件编号与所选事件不匹配。');
    if (time && detail.trend?.length && sourceAt(time)<sourceAt(detail.trend[0].sampleTime) && detail.trendNextCursor) {
      // The detail endpoint accepts an exclusive cursor in source time. Request one
      // slice around the target, so a link to an early event skips intervening pages.
      const end=new Date(sourceAt(time)+45_000).toISOString().slice(0,-1);
      const earlier=await fetchWarningEventTrend(detail.event.eventId,controller.signal,undefined,{sampleTime:end,frameId:Number.MAX_SAFE_INTEGER});
      if (earlier.eventId!==detail.event.eventId) throw new Error('事件测点与所选事件不匹配。');
      detail={...detail,...earlier};
    }
    if(!controller.signal.aborted) reviewResult.value={key,detail};
  } catch(cause) {
    if (!controller.signal.aborted) reviewResult.value={key,detail:null,error:warningRequestMessage(cause,'事件记录读取失败，请重新打开事件。')};
  }
},{immediate:true});
const reviewDetail=computed(()=>reviewResult.value?.key===session.value?.reviewKey ? reviewResult.value?.detail ?? null : null);
const streamView=computed<SelectedWellViewState | undefined>(previous=>{
  const active=session.value;
  if(!active || active.pendingWell || active.isArchive || !active.runtime.monitoredWellIds.includes(input.wellId)) return undefined;
  const view=active.view;
  if(previous?.flowHistory===view.flowHistory && previous.pressureHistory===view.pressureHistory
    && previous.historyRecords===view.historyRecords && previous.currentSampleTime===view.currentSampleTime
    && previous.currentData===view.currentData && previous.backendDetection===view.backendDetection) return previous;
  return view;
});
const archiveEventId=computed(()=>session.value?.isArchive && !session.value.pendingWell ? reviewDetail.value?.event.eventId : undefined);
const records=computed(()=>{
  if (archiveEventId.value && reviewDetail.value) return reviewFrames(reviewDetail.value,archiveEventId.value);
  return streamView.value ? streamFrames(streamView.value,reviewDetail.value) : [];
});
const events=computed(()=>{
  const active=session.value;
  if (!active || active.pendingWell || !active.isArchive && !active.runtime.monitoredWellIds.includes(input.wellId)) return [];
  const archived=archiveEventId.value && persistedEventAlert({...reviewDetail.value?.event,wellKey:active.selectedWellId},{wellId:active.selectedWellId});
  if (active.isArchive) return monitoringEvents(archived ? [archived] : [],records.value);
  return monitoringEvents(active.alerts,records.value);
});
const props = computed<InstanceType<typeof Station>['$props']|undefined>(()=>{
  const active=session.value;
  if (!active) return;
  const { runtime,view,history,live,reviewKey,reviewId,requestedEvent,selectedWellId,modeValue,isArchive,params }=active;
  const detail=reviewDetail.value;
  const invalidWell=active.pendingWell && runtime.realtimeWellsLoaded && !runtime.wells.some(well=>well.wellId===requestedWell.value);
  const loading=!invalidWell && (!runtime.realtimeWellsLoaded || active.pendingWell || isArchive && !!reviewId && reviewResult.value?.key!==reviewKey);
  const requestedTime=params.get('time') || undefined;
  const messageKey=selectedWellId+':'+modeValue;
  const monitored=runtime.monitoredWellIds.includes(input.wellId);
  const modeBlocked=modeValue==='replay' ? isMonitoringRuntimeActive(live) : isMonitoringRuntimeActive(history);
  const outletUnitMissing=monitored && !active.pendingWell && !runtime.wellInfo.outletUnit?.match(/^(%|L\/s|m[³3]\/s)$/i);
  const canOperate=monitored && runtime.realtimeWellsLoaded && !active.pendingWell && runtime.wells.some(well=>well.wellId===selectedWellId)
    && ['admin','administrator','engineer','operator'].includes(String(auth.value?.user?.role || '').toLowerCase());
  async function act(action:()=>unknown) {
    message.value=undefined;
    try {
      const result = await action() as {ok?:boolean;message?:string}|undefined;
      if (result?.ok===false) message.value={key:messageKey,text:result.message || '操作未获确认'};
    } catch {
      message.value={key:messageKey,text:'操作失败，请检查连接后重试'};
    }
  }
  const recordedContract = isArchive ? detail?.latestFrame : view.currentData;
  const hasRecords=records.value.length>0;
  const outletSemantic = recordedContract?.outletSemantic || (!hasRecords ? runtime.wellInfo.outletSemantic : undefined);
  const configuredUnit = recordedContract?.outletUnit || (!hasRecords ? runtime.wellInfo.outletUnit : undefined);
  const outletUnit = outletDisplayUnit(outletSemantic,configuredUnit);
  const replayCompleted = history?.backendRuntimeStatus==='Completed';
  const replayBusy=history?.backendRuntimeStatus==='Stopping' || ['connecting','reconnecting'].includes(history?.status || '');
  const canResume=!!history?.pausedSampleTime && !!history.sessionCode && history.runtimeStopReason!=='ManualBackendStop';
  const replayStatus=replayCompleted ? '回放完成' : history?.backendRuntimeStatus==='Stopping' ? '等待后端确认…'
    : history?.status==='error' ? history.message || '回放失败' : canResume ? '已暂停'
    : history?.status==='connecting' ? '正在启动…' : history?.status==='reconnecting' ? '正在重连…' : '';
  const archiveStatus=loading ? '正在读取…' : !reviewId ? '缺少事件编号，请从事件列表重新打开。'
    : reviewResult.value?.key===reviewKey ? reviewResult.value?.error || (hasRecords ? '' : '该事件暂无可回放测点。') : '';
  return {
    page:input.page, theme:input.theme, mode:modeValue, wellId:input.wellId, records:records.value, events:events.value,
    wellboreProfile:active.pendingWell ? null : input.wellboreProfile,
    outletUnit, trueOutletFlow:isTrueFlowSemantic(outletSemantic), inletUnit:(isArchive ? detail?.latestFrame?.inletUnit : runtime.wellInfo.inletUnit) || '', requestedTime,
    requestedEvent:archiveEventId.value || requestedEvent,
    requestedSignal:params.get('signal') || undefined, archive:isArchive, reviewId, eventWindow:params.get('window')==='event', loading,
    canOperate, modeBlocked, needsWellSelection:!isArchive && !monitored && runtime.realtimeWellsLoaded && !active.pendingWell,
    connection:connectionLabels[live?.status || ''] || '实时待接入',
    liveBusy:live?.backendRuntimeStatus==='Stopping' || live?.status==='connecting' && !live.sessionCode,
    replayRunning:history?.isRunning===true && !replayCompleted, replayCompleted,
    canResume, replayBusy,
    liveRunning:live?.isRunning===true || ['connected','connecting','reconnecting','catchingUp'].includes(live?.status || ''),
    startTime:active.pendingWell || !monitored ? '' : localTime(history?.selectedReplayStartTime || runtime.selectedStartTime || runtime.wellInfo.sampleStartTime || runtime.wellInfo.startTime),
    minTime:active.pendingWell ? undefined : localTime(runtime.wellInfo.sampleStartTime || runtime.wellInfo.startTime) || undefined,
    maxTime:active.pendingWell ? undefined : localTime(runtime.wellInfo.sampleEndTime || runtime.wellInfo.endTime) || undefined,
    speed:history?.replaySpeed ?? 1,
    status:invalidWell ? '所选井不可用，请在井列表重新选择。'
      : isArchive ? archiveStatus : !monitored && runtime.realtimeWellsLoaded ? input.wellId ? '请先在多井总览选择该井。' : '请先在多井总览选择监测井。'
      : message.value?.key===messageKey ? message.value.text
      : modeBlocked ? modeValue==='replay' ? '请先停止该井的实时监测。' : '请先暂停或结束该井的历史回放。'
      : outletUnitMissing ? '出口流量单位未登记，请在井档案中填写。'
      : modeValue==='replay' ? replayStatus : input.checkpointWarning,
    setMode:next=>go(input.page,{mode:next,...(input.wellId ? {wellId:input.wellId} : {})}),
    setStart:time=>runtime.updateWellReplayStartTime(selectedWellId,time),
    setSpeed:speed=>runtime.updateWellReplaySpeed(selectedWellId,speed as ReplaySpeed),
    startReplay:()=>void act(()=>replayCompleted ? runtime.restartHistoryReplay(selectedWellId) : runtime.startWellMonitoring(selectedWellId,{mode:'historyReplay'})),
    pauseReplay:()=>void act(()=>runtime.stopWellMonitoring(selectedWellId,'historyReplay','pause')),
    resumeReplay:()=>void act(()=>runtime.resumeWellMonitoring(selectedWellId)),
    stopReplay:()=>void act(()=>runtime.stopWellMonitoring(selectedWellId,'historyReplay')),
    startLive:()=>void act(()=>runtime.startRealtimeMonitoring(selectedWellId)),
    stopLive:()=>void act(()=>runtime.stopWellMonitoring(selectedWellId,'realtime')),
    openEvent:(event:EventRecord,time:string,signal?:Signal)=>{
      if (!event.reviewId) {message.value={key:messageKey,text:'该事件时刻不在当前数据窗口'};return}
      openWarningWindow(selectedWellId,event.id,event.reviewId,time,'monitoring',signal);
    },
  };
});
</script>

<template>
  <div class="single-well"><Station v-if="props" v-bind="props"/></div>
</template>
