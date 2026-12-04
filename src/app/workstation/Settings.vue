<script setup lang="ts">
import { computed,ref,watch } from 'vue';
import { ElButton,ElInput,ElSwitch,ElTabs,ElTabPane } from 'element-plus';
import { getAlarmSoundPreference,playEscalationTone,setAlarmSoundPreference } from '../lib/alarmNotification';
import { auth,engine } from './runtimeBridge';
import OutletSettings from './OutletSettings.vue';

const endpoint=ref(''), sound=ref(getAlarmSoundPreference());
const oldPassword=ref(''), password=ref(''), confirm=ref(''), message=ref(''), error=ref(''), busy=ref(false);
const canConfigure=computed(()=>['admin','administrator','engineer'].includes(auth.value?.user?.role || ''));
watch(()=>engine.value?.realtimeEndpoint,value=>{endpoint.value=value || ''},{immediate:true});
function saveConnection() {
  if (!canConfigure.value || !engine.value || busy.value) return;
  const address=endpoint.value.trim();
  if(!/^\/api\/realtime(?:\/[^\s?#]*)?$/.test(address)) {error.value='请输入以 /api/realtime 开头的站内地址';return}
  void save(()=>engine.value?.updateRealtimeEndpoint(address),'数据连接地址已保存');
}
async function save(task:()=>unknown, success:string) {
  if (busy.value) return;
  busy.value=true;error.value='';message.value='';
  try {await task();message.value=success;}
  catch (cause) {error.value=cause instanceof Error ? cause.message : '保存失败';}
  finally {busy.value=false;}
}
function savePassword() {
  if (!auth.value || busy.value) return;
  if (!confirm.value || !oldPassword.value || password.value!==confirm.value) {error.value='请填写原密码并确认两次新密码一致';return}
  if(password.value.length<12 || password.value.length>128 || !password.value.trim()){error.value='新密码须为 12 至 128 个字符';return}
  const session=auth.value;
  void save(async()=>{
    await session.changePassword(oldPassword.value,password.value,confirm.value);
    oldPassword.value='';password.value='';confirm.value='';
  },'密码已修改');
}
</script>

<template>
  <main class="ops-page settings-page">
    <header class="page-heading"><div><h1>系统设置</h1><p>{{ auth?.user?.displayName || auth?.user?.username }}</p></div></header>
    <p v-if="message" role="status" class="page-note">{{ message }}</p><p v-if="error" role="alert" class="page-error">{{ error }}</p>
    <ElTabs>
      <ElTabPane label="数据连接">
        <div class="settings-connection-grid">
        <section class="data-block"><header><h2>实时数据连接</h2></header>
          <form class="settings-form" @submit.prevent="saveConnection">
            <label>接入地址<ElInput v-model="endpoint" :disabled="!canConfigure" aria-label="接入地址"/></label>
            <div><ElButton v-if="canConfigure" native-type="submit" type="primary" :loading="busy">保存连接设置</ElButton></div>
          </form>
        </section>
        <OutletSettings :can-configure="canConfigure"/>
        </div>
      </ElTabPane>
      <ElTabPane label="报警提示"><section class="data-block"><header><h2>报警声音</h2></header>
        <label class="actions"><ElSwitch v-model="sound" aria-label="高等级事件声音" @change="setAlarmSoundPreference(Boolean($event))"/>L3、L4 事件声音提示</label>
        <ElButton @click="save(()=>playEscalationTone(3),'已播放本机试听音')">试听提示音</ElButton>
      </section></ElTabPane>
      <ElTabPane label="账户安全"><section class="data-block"><header><h2>修改密码</h2></header>
        <form class="settings-form" @submit.prevent="savePassword">
          <label>原密码<ElInput v-model="oldPassword" type="password" autocomplete="current-password" aria-label="原密码"/></label>
          <label>新密码<ElInput v-model="password" type="password" autocomplete="new-password" aria-label="新密码"/></label>
          <label>确认新密码<ElInput v-model="confirm" type="password" autocomplete="new-password" aria-label="确认新密码"/></label>
          <div><ElButton native-type="submit" type="primary" :loading="busy">更新密码</ElButton></div>
        </form>
      </section></ElTabPane>
    </ElTabs>
  </main>
</template>
