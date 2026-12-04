<script setup lang="ts">
import { computed } from 'vue';
import { DataLine, Moon, Sunny } from '@element-plus/icons-vue';
import { ElSegmented } from 'element-plus';
import { clock, risk, type Frame } from './model';

const props = defineProps<{ wellId: string; frame: Frame; valid: boolean; now: number }>();
const mode = defineModel<'live' | 'replay'>('mode', { required: true });
const dark = defineModel<boolean>('dark', { required: true });
const source = computed(() => mode.value === 'replay' && props.valid ? props.frame : undefined);
const options = [{ label: '实时', value: 'live' }, { label: '历史回放', value: 'replay' }];
</script>

<template>
  <header class="monitor-status" aria-label="监测状态栏">
    <div class="monitor-brand"><DataLine aria-hidden="true"/><b>WCS</b></div>
    <h1>单井实时监测</h1>
    <div class="well-context"><small>井号</small><strong>{{ wellId }}</strong></div>
    <div class="well-context"><small>工况</small><strong>{{ source?.operation.detail || '未知' }}</strong></div>
    <div class="well-context"><small>选点风险</small><b class="grade" :data-grade="source?.level ?? 'unknown'">{{ source?.level != null ? 'L' + source.level + ' ' + risk[source.level] : '未知' }}</b></div>
    <span class="source-state"><i></i>实时源未接入</span>
    <div class="monitor-mode"><ElSegmented v-model="mode" :options="options" aria-label="数据模式" size="small"/>
      <div v-if="source" class="source-time"><small>选点 · CST</small><time :datetime="source.time" :title="source.time">{{ clock(source.time) }}</time></div>
    </div>
    <div class="station-clock"><small>本机 · CST</small><time>{{ clock(now) }}</time></div>
    <button type="button" class="theme-key" aria-label="切换深色主题" :aria-pressed="dark" @click="dark = !dark"><component :is="dark ? Sunny : Moon" aria-hidden="true"/></button>
  </header>
</template>