<script setup lang="ts">
import { ref } from 'vue';
import { ArrowRight, Bell, DataLine, Hide, Lock, Operation, User, View } from '@element-plus/icons-vue';
import loginScene from '../../../precision-white/prototype/public/login-drilling-site.png';
import '../../../precision-white/prototype/src/access.css';

defineProps<{ busy: boolean; error: string }>();
const emit = defineEmits<{ submit: [username: string, password: string, remember: boolean]; edit: [] }>();
const rememberedUsername = localStorage.getItem('wcs-login-username');
const username = ref(rememberedUsername || 'admin');
const password = ref('');
const remember = ref(Boolean(rememberedUsername));
const visible = ref(false);
const help = ref(false);
</script>

<template>
  <main class="workstation-access">
    <img class="access-background" :src="loginScene" alt="" aria-hidden="true" />
    <div class="access-background-transition"></div><div class="access-shade"></div>
    <section class="access-scene">
      <img class="access-scene-background" :src="loginScene" alt="蓝调时刻的陆地钻井作业现场" />
      <div class="access-brand"><b>WCS</b><span>深井超深井溢流早期风险评估系统<small>WELL CONTROL SYSTEM</small></span></div>
      <div class="access-scene-copy">
        <div class="access-kicker">DRILLING OPERATIONS</div>
        <h1>井控作业<br />监测工作站</h1>
        <p>从实时趋势，到事件演进。</p>
        <div class="access-capabilities">
          <span><DataLine aria-hidden="true" />实时监测</span>
          <span><Bell aria-hidden="true" />事件追踪</span>
          <span><Operation aria-hidden="true" />工程资料</span>
        </div>
      </div>
    </section>
    <section class="access-panel">
      <form @submit.prevent="emit('submit', username.trim(), password, remember)">
        <div class="access-environment">WCS · OPERATOR ACCESS</div>
        <h2>登录工作站</h2>
        <p class="access-description">进入井控作业监测空间</p>
        <label class="access-field">账户
          <div><User aria-hidden="true" /><input v-model="username" aria-label="账户" autocomplete="username" placeholder="输入工作账户" :disabled="busy" required @input="emit('edit')" /></div>
        </label>
        <label class="access-field">密码
          <div><Lock aria-hidden="true" /><input v-model="password" aria-label="密码" :type="visible ? 'text' : 'password'" autocomplete="current-password" placeholder="输入密码" :disabled="busy" required @input="emit('edit')" />
            <button type="button" :aria-label="visible ? '隐藏密码' : '显示密码'" @click="visible = !visible"><component :is="visible ? Hide : View" aria-hidden="true" /></button>
          </div>
        </label>
        <div class="access-options">
          <label><input v-model="remember" type="checkbox" />记住账户</label>
          <button type="button" :aria-expanded="help" aria-controls="access-help" @click="help = !help">登录帮助</button>
        </div>
        <p v-if="help" id="access-help" class="access-help">现场账户请联系系统管理员获取；如密码遗失，请由管理员重置。</p>
        <p v-if="error" role="alert" class="access-help">{{ error }}</p>
        <button class="access-submit" type="submit" :disabled="busy">{{ busy ? '正在登录' : '登录工作站' }} <ArrowRight aria-hidden="true" /></button>
        <div class="access-demo"><span>现场环境</span><p>连接井控监测实时数据服务</p></div>
      </form>
      <div class="access-panel-footer"><span>WCS / 井控监测系统</span><span>工作站 v1.0</span></div>
    </section>
  </main>
</template>

<style scoped>
.workstation-access { --blue:#195bd7; --ink:#19324f; font-size:13px; line-height:1.5 }
.workstation-access button { cursor:pointer }
.workstation-access button:focus-visible { outline:2px solid var(--blue); outline-offset:2px }
.workstation-access svg { flex:none; width:18px; height:18px }
.access-field button,.access-submit { display:flex; align-items:center }
.access-submit { border:1px solid #195bd7; border-radius:3px }
.access-submit:disabled { cursor:wait; opacity:.7 }
.access-brand > b { line-height:1.5 }
.access-description { margin-top:6px }
@media (max-width:650px) {
  .workstation-access { grid-template-rows:minmax(120px,28%) minmax(0,1fr) }
  .access-scene,.access-panel { min-height:0 }
  .access-panel { padding:15px 24px 32px }
  .access-field { margin:12px 0 }
  .access-description { margin-bottom:14px }
  .access-options { margin:12px 0 16px }
  .access-demo { margin-top:14px; padding-top:12px }
  .access-panel-footer { bottom:10px }
}
@media (max-height:620px) {
  .access-panel { overflow:auto; justify-content:safe center }
  .access-panel-footer { position:static; width:100%; margin-top:12px }
}
</style>
