<script setup lang="ts">
import { computed,onMounted,onUnmounted,ref,shallowRef,watch } from 'vue';
import { ElConfigProvider } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import { Aim,Close,FullScreen,Histogram,Moon,Sunny } from '@element-plus/icons-vue';
import { auth,engine } from './runtimeBridge';
import { go,route,syncRoute,type Page } from './navigation';
import type { Palette } from './model';
import { fetchWellboreProfile,invalidateWellboreProfile,type WellboreProfile } from '../api/wellboreProfileApi';
import { fetchWarningEvents } from '../api/warningsApi';
import type { Alert } from '../context/WellControlContext';
import { persistedEventAlerts } from '../lib/persistedEventAlerts';
import { authenticatedFetch } from '../api/authToken';
import { AuthApiError } from '../api/authApi';
import { determineAlarmCue,getAlarmSoundPreference,playEscalationTone,type AlarmCue } from '../lib/alarmNotification';
import Overview from './Overview.vue';
import SingleWellWorkspace from './SingleWellWorkspace.vue';
import Warnings from './Warnings.vue';
import WellRecords from './WellRecords.vue';
import Baseline from './Baseline.vue';
import Settings from './Settings.vue';
import Login from './Login.vue';

const navigation:{page:Page;label:string}[]=[
  {page:'overview',label:'多井总览'},{page:'monitoring',label:'单井监测'},{page:'analysis',label:'井控分析'},
  {page:'alarms',label:'报警与事件'},{page:'wells',label:'井档案'},
];
const theme=ref<Palette>(localStorage.getItem('wcs-theme')==='dark' ? 'dark' : 'light');
const fullscreen=ref(Boolean(document.fullscreenElement));
const fullscreenError=ref('');
let fullscreenErrorTimer=0;
function syncFullscreen() { fullscreen.value=Boolean(document.fullscreenElement); }
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
    fullscreenError.value='';
  } catch {
    fullscreenError.value='无法进入全屏';
    window.clearTimeout(fullscreenErrorTimer);
    fullscreenErrorTimer=window.setTimeout(()=>{fullscreenError.value=''},3000);
  }
}
watch(theme,value=>{
  document.documentElement.classList.toggle('dark',value==='dark');
  document.documentElement.dataset.theme=value;
  localStorage.setItem('wcs-theme',value);
},{immediate:true});
const isSingle=computed(()=>route.value.page==='monitoring' || route.value.page==='analysis');
const activePage=computed(()=>({event:'alarms',well:'wells'} as Record<string,Page>)[route.value.page] || route.value.page);
const selected=computed(()=>engine.value?.selectedWellId || '');
const currentName=computed(()=>engine.value?.wellInfo.wellName || selected.value);
const wellbore=shallowRef<WellboreProfile|null>(null);
const alerts=shallowRef<Alert[]>([]);
const profileRevision=ref(0), warningRevision=ref(0);
const refreshWells=()=>{
  if(profileUrl.value) invalidateWellboreProfile(profileUrl.value);
  profileRevision.value++;
};
const refreshWarnings=()=>{warningRevision.value++};
const profileUrl=computed(()=>(isSingle.value || route.value.page==='wellbore') && engine.value && selected.value && engine.value.buildRealtimeApiUrl('/wells/'+encodeURIComponent(selected.value)+'/wellbore'));
const checkpointWarning=ref('');
const checkpointUrl=computed(()=>isSingle.value && route.value.params.get('mode')!=='replay' && engine.value && selected.value && engine.value.buildRealtimeApiUrl('/wells/'+encodeURIComponent(selected.value)+'/field-shadow-readiness'));
watch(checkpointUrl,(url,_,cleanup)=>{
  checkpointWarning.value='';
  if(!url) return;
  const controller=new AbortController();
  let reading=false;
  const read=async()=>{
    if(reading) return;
    reading=true;
    try {
      const response=await authenticatedFetch(url,{signal:controller.signal,cache:'no-store'});
      if(!response.ok) throw new Error('无法读取恢复状态');
      const payload=await response.json() as {gates?:Array<{name:string;status:string;reason?:string}>};
      const gate=payload.gates?.find(item=>item.name==='durable_engine_checkpoint');
      if(!controller.signal.aborted) checkpointWarning.value=gate && !['RESTORED','READY','OK'].includes(gate.status.toUpperCase())
        ? '实时恢复不可用' : '';
    } catch {
      if(!controller.signal.aborted) checkpointWarning.value='实时恢复状态未知';
    } finally {reading=false;}
  };
  void read();
  const timer=window.setInterval(read,30000);
  cleanup(()=>{controller.abort();window.clearInterval(timer);});
},{immediate:true});
watch([profileUrl,profileRevision],async ([url],_,cleanup)=>{
  wellbore.value=null;
  if (!url) return;
  const controller=new AbortController();cleanup(()=>controller.abort());
  try {const data=await fetchWellboreProfile(url,controller.signal);if(!controller.signal.aborted)wellbore.value=data;}
  catch { /* An unregistered well can still be monitored. */ }
},{immediate:true});
watch([selected,warningRevision,isSingle],([wellId,_,single],_previous,cleanup)=>{
  alerts.value=[];
  if (!wellId || !single) return;
  const controller=new AbortController();
  let inFlight=false;
  const refresh=async()=>{
    if(inFlight) return;
    inFlight=true;
    try {
      const response=await fetchWarningEvents({wellId,pageSize:80,page:1},controller.signal);
      if (!controller.signal.aborted) alerts.value=persistedEventAlerts(response.events,{wellId,wellName:currentName.value});
    } catch { /* The event workspace reports service errors with its own retry. */ }
    finally {inFlight=false;}
  };
  void refresh();
  const timer=window.setInterval(refresh,15_000);
  cleanup(()=>{controller.abort();window.clearInterval(timer);});
},{immediate:true});

const loginError=ref(''),loginBusy=ref(false);
async function login(username:string,password:string,remember:boolean){
  if (!username || !auth.value || loginBusy.value) return;
  loginBusy.value=true;loginError.value='';
  try {
    await auth.value.login(username,password);
    if(remember) localStorage.setItem('wcs-login-username',username);
    else localStorage.removeItem('wcs-login-username');
    if (location.pathname==='/login') go('overview');
  }catch(cause){
    const status=cause instanceof AuthApiError ? cause.status : 0;
    loginError.value=status===401 || status===403 ? '用户名或密码错误'
      : status>=500 || status===0 ? '服务连接异常，请稍后重试' : '登录失败，请检查账户信息';
  }
  finally{loginBusy.value=false;}
}
async function logout(){
  await auth.value?.logout();go('overview');
}
function changeWell(wellId:string) {
  const mode=route.value.params.get('mode')==='replay' ? 'replay' : 'live';
  engine.value?.selectWell(wellId,isSingle.value && mode==='replay' ? 'historyReplay' : 'realtime');
  if (isSingle.value) go(route.value.page as 'analysis'|'monitoring',{wellId,mode});
}
function navigate(page:Page){
  if (route.value.page===page) return;
  if (isSingle.value && (page==='analysis'||page==='monitoring')) {
    const selector=page==='analysis' ? '.station-controls .analysis-link' : '.monitor-mode .station-link';
    const link=document.querySelector<HTMLAnchorElement>(selector);
    if(link){link.click();return;}
  }
  go(page,selected.value && (page==='analysis'||page==='monitoring') ? {
    wellId:selected.value,
    ...(isSingle.value && route.value.params.get('mode')==='replay' ? {mode:'replay'} : {}),
  } : undefined);
}

const cue=shallowRef<AlarmCue|null>(null);
let cueTimer=0, previousLevels=new Map<string,number>(), initialized=false;
watch(()=>engine.value?.alerts,rows=>{
  if(!rows){previousLevels.clear();initialized=false;cue.value=null;return}
  if(!initialized&&!rows.length)return;
  const live=rows.filter(row=>row.wellId && row.sessionCode && !row.endTime &&
    engine.value?.wellRuntimeStates[row.wellId]?.sessionCode===row.sessionCode);
  const result=determineAlarmCue(live.map(row=>({eventId:row.backendEventId,level:Math.max(row.currentBackendLevel??0,row.backendLevel),acknowledged:row.acknowledged})),previousLevels,initialized);
  previousLevels=result.nextLevels;initialized=true;
  if (!result.cue) return;
  cue.value=result.cue;window.clearTimeout(cueTimer);
  cueTimer=window.setTimeout(()=>{cue.value=null},4200);
  if(result.cue.playSound && getAlarmSoundPreference()) void playEscalationTone(result.cue.level as 3|4).catch(()=>undefined);
});
onMounted(()=>{
  document.addEventListener('fullscreenchange',syncFullscreen);
  window.addEventListener('hashchange',syncRoute);window.addEventListener('popstate',syncRoute);
  window.addEventListener('wcs:refresh-wells',refreshWells);window.addEventListener('wcs:refresh-warning-events',refreshWarnings);
});
onUnmounted(()=>{
  document.removeEventListener('fullscreenchange',syncFullscreen);
  window.removeEventListener('hashchange',syncRoute);window.removeEventListener('popstate',syncRoute);
  window.removeEventListener('wcs:refresh-wells',refreshWells);window.removeEventListener('wcs:refresh-warning-events',refreshWarnings);
  window.clearTimeout(cueTimer);
  window.clearTimeout(fullscreenErrorTimer);
});
</script>

<template>
  <ElConfigProvider :locale="zhCn">
  <main v-if="!auth || auth.loading" class="portal-login"><p role="status">正在校验登录状态…</p></main>
  <Login v-else-if="!auth.user" :busy="loginBusy" :error="loginError" @submit="login" @edit="loginError=''" />
  <div v-else class="portal" :class="{'portal-station':isSingle,'portal-overview':route.page==='overview'}">
    <header class="portal-bar">
      <button type="button" class="portal-brand" aria-label="返回多井总览" @click="navigate('overview')"><Histogram aria-hidden="true"/>WCS</button>
      <nav aria-label="主导航"><button v-for="item in navigation" :key="item.page" type="button"
        :aria-current="activePage===item.page?'page':undefined" @click="navigate(item.page)">{{ item.label }}</button></nav>
      <div class="portal-utilities">
        <label v-if="isSingle || route.page==='baseline' || route.page==='wellbore'" class="portal-well"><span>当前井</span>
          <select aria-label="当前井" :value="route.params.get('wellId') || selected" @change="changeWell(($event.target as HTMLSelectElement).value)">
            <option v-if="!engine?.wells.length" value="">等待井列表</option>
            <option v-for="well in engine?.wells" :key="well.wellId" :value="well.wellId">{{ well.wellName || well.wellId }}</option>
          </select>
        </label>
        <details class="portal-tools"><summary>工具</summary><div>
          <button type="button" @click="navigate('baseline');($event.currentTarget as HTMLElement).closest('details')!.open=false">参考基线</button>
          <button type="button" @click="navigate('wellbore');($event.currentTarget as HTMLElement).closest('details')!.open=false">井身资料</button>
        </div></details>
        <button type="button" @click="navigate('settings')">设置</button>
        <button type="button" class="portal-theme" :aria-label="theme==='light'?'切换深色主题':'切换浅色主题'" @click="theme=theme==='light'?'dark':'light'"><component :is="theme==='light'?Moon:Sunny"/></button>
        <button type="button" class="portal-fullscreen" :aria-label="fullscreen?'退出全屏':'全屏'" :title="fullscreen?'退出全屏':'全屏'"
          :aria-pressed="fullscreen" @click="toggleFullscreen"><component :is="fullscreen?Aim:FullScreen" aria-hidden="true"/><span>{{ fullscreen?'退出全屏':'全屏' }}</span></button>
        <button type="button" @click="logout">退出</button>
      </div>
    </header>
    <div v-if="cue" class="alarm-beacon" role="alert">新 L{{ cue.level }} 井控事件 <button type="button" @click="navigate('alarms')">查看事件</button></div>
    <div v-if="fullscreenError" class="portal-notice" role="status">{{ fullscreenError }}</div>
    <div class="portal-content">
      <KeepAlive><Overview v-if="route.page==='overview'"/></KeepAlive>
      <SingleWellWorkspace v-if="route.page==='monitoring' || route.page==='analysis'" :page="route.page" :theme="theme" :wellbore-profile="wellbore" :persisted-alerts="alerts" :checkpoint-warning="checkpointWarning"/>
      <Warnings v-else-if="route.page==='alarms' || route.page==='event'"/>
      <WellRecords v-else-if="route.page==='wells' || route.page==='well' || route.page==='wellbore'" :profile="wellbore"/>
      <Baseline v-else-if="route.page==='baseline'"/>
      <Settings v-else-if="route.page==='settings'"/>
    </div>
  </div>
  </ElConfigProvider>
</template>
