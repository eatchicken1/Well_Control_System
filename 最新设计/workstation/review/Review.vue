<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watchEffect } from 'vue';
import { Aim, ArrowLeft, DataLine, Moon, Sunny } from '@element-plus/icons-vue';
import { ElButton, ElSegmented } from 'element-plus';
import { clock, risk, well } from '../src/model';
import MonitorProposal from './MonitorProposal.vue';
import AnalysisProposal from './AnalysisProposal.vue';
import WellSectionProof from './WellSectionProof.vue';
import { initialEvent, initialFrame, initialTheme, initialView, initialWindow, reviewUrl, type Selection } from './reviewState';

const theme = ref(initialTheme);
const selection = shallowRef<Selection>({ frame: initialFrame, event: initialEvent, window: initialWindow });
const mode = ref<'live' | 'replay'>('replay');
const now = ref(Date.now());
let timer = 0;
onMounted(() => { timer = window.setInterval(() => now.value = Date.now(), 1000); });
onUnmounted(() => window.clearInterval(timer));
watchEffect(() => document.documentElement.classList.toggle('dark', theme.value === 'dark'));
const frame = computed(() => selection.value.frame);
const title = initialView === 'monitor' ? '单井实时监测' : initialView === 'analysis' ? '单井井控分析' : '井筒剖面';
const link = (view: 'monitor' | 'analysis' | 'well') => reviewUrl(view, theme.value, selection.value);
</script>

<template>
  <div class="review-app">
    <header class="review-top">
      <div class="review-brand"><span class="brand-mark"><DataLine aria-hidden="true"/></span><b>WCS</b><i></i><h1>{{ title }}</h1></div>
      <dl class="top-readouts">
        <div><dt>井号</dt><dd>{{ well }}</dd></div>
        <div><dt>工况</dt><dd>{{ mode === 'replay' ? frame.operation.detail : '—' }}</dd></div>
        <div><dt>实时源</dt><dd><i class="offline-dot"></i>未接入</dd></div>
        <div><dt>风险</dt><dd><span class="review-grade" :data-grade="mode === 'replay' ? frame.level : undefined">{{ mode === 'replay' && frame.level != null ? `L${frame.level} ${risk[frame.level]}` : '—' }}</span></dd></div>
        <div><dt>{{ initialView === 'analysis' ? '分析选点' : '回放选点' }} · CST</dt><dd><time v-if="mode === 'replay'" :datetime="frame.time">{{ clock(frame.time) }}</time><span v-else>—</span></dd></div>
        <div v-if="initialView === 'monitor'"><dt>当前时间</dt><dd><time :datetime="new Date(now).toISOString()">{{ clock(now) }}</time></dd></div>
        <div v-if="initialView === 'analysis'"><dt>关联事件</dt><dd>{{ mode === 'replay' ? selection.event?.name || '无' : '—' }}</dd></div>
      </dl>
      <div class="review-controls">
        <a v-if="initialView === 'analysis'" class="toolbar-link" :href="link('monitor')"><ArrowLeft aria-hidden="true"/>返回监测</a>
        <ElSegmented v-if="initialView !== 'well'" v-model="mode" :options="[{label:'实时',value:'live'}, {label:'历史回放',value:'replay'}]" size="small" aria-label="数据模式"/>
        <ElButton circle size="small" :icon="theme === 'dark' ? Sunny : Moon" aria-label="切换主题" :title="theme === 'dark' ? '浅色主题' : '深色主题'"
          @click="theme = theme === 'dark' ? 'light' : 'dark'" />
        <span class="review-label">方案评审</span>
      </div>
    </header>
    <div class="review-frame">
      <nav class="review-sidebar" aria-label="评审入口">
        <a :href="link('monitor')" :aria-current="initialView === 'monitor' ? 'page' : undefined" title="监测工作台"><DataLine aria-hidden="true"/><span>监测</span></a>
        <a :href="link('analysis')" :aria-current="initialView === 'analysis' ? 'page' : undefined" title="分析工作台"><Aim aria-hidden="true"/><span>研判</span></a>
        <a :href="link('well')" :aria-current="initialView === 'well' ? 'page' : undefined" title="独立井筒组件"><span class="section-icon" aria-hidden="true"></span><span>井筒</span></a>
      </nav>
      <MonitorProposal v-if="initialView === 'monitor' && mode === 'replay'" :selection="selection" :theme="theme" @select="selection = $event" />
      <AnalysisProposal v-else-if="initialView === 'analysis' && mode === 'replay'" :selection="selection" :theme="theme" />
      <main v-else-if="initialView === 'well'" class="proof-stage"><WellSectionProof :frame="frame" /></main>
      <main v-else class="review-empty"><h2>实时数据未接入</h2><ElButton @click="mode = 'replay'">返回历史回放</ElButton></main>
    </div>
  </div>
</template>
