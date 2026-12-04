<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElDatePicker, ElDialog, ElInput } from 'element-plus';
import { formatSourceDateTime, parseSourceDateMs } from '../lib/sourceTime';

const props = defineProps<{ open: boolean; start: string; min?: string; max?: string; wellId: string }>();
const emit = defineEmits<{ 'update:open': [open: boolean]; confirm: [time: string] }>();
const day = ref('');
const clock = ref('');
const error = ref('');
const hasRange = computed(() => Boolean(props.min && props.max));

function fill(time = '') {
  const formatted = formatSourceDateTime(time);
  day.value = formatted.slice(0, 10);
  clock.value = formatted.slice(11);
  error.value = '';
}

watch(() => props.open, open => {
  if (open) fill(props.start || props.min);
});
watch(() => props.wellId, () => emit('update:open', false));
watch([day, clock], () => { error.value = ''; });

function disabledDay(date: Date) {
  const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return Boolean(props.min && dateKey < props.min.slice(0, 10) || props.max && dateKey > props.max.slice(0, 10));
}

function confirm() {
  const time = clock.value.trim();
  const seconds = time.length === 5 ? `${time}:00` : time;
  const value = `${day.value}T${seconds}`;
  const timestamp = parseSourceDateMs(value);
  if (!/^\d{2}:\d{2}:\d{2}$/.test(seconds) || timestamp == null || formatSourceDateTime(timestamp).replace(' ', 'T') !== value) {
    error.value = '请选择日期，并输入有效的时分秒';
    return;
  }
  const first = parseSourceDateMs(props.min), last = parseSourceDateMs(props.max);
  if (first == null || last == null || timestamp < first || timestamp > last) {
    error.value = '起点超出可回放时间范围';
    return;
  }
  emit('confirm', value);
  emit('update:open', false);
}
</script>

<template>
  <ElDialog :model-value="open" title="选择回放起点" width="min(490px, 94vw)" append-to-body
    @update:model-value="emit('update:open', $event)">
    <form id="replay-start-form" class="replay-start-form" @submit.prevent="confirm">
      <div class="replay-time-fields">
        <label>日期<ElDatePicker v-model="day" type="date" format="YYYY-MM-DD" value-format="YYYY-MM-DD"
          aria-label="回放日期" :disabled-date="disabledDay" :clearable="false" :disabled="!hasRange"/></label>
        <label>时间 · CST<ElInput v-model="clock" aria-label="回放时间" placeholder="HH:mm:ss" maxlength="8" :disabled="!hasRange"/></label>
      </div>
      <div class="replay-time-limits" aria-label="可回放时间范围">
        <template v-if="hasRange">
          <ElButton link type="primary" @click="fill(min)">最早 {{ formatSourceDateTime(min) }}</ElButton>
          <ElButton link type="primary" @click="fill(max)">最新 {{ formatSourceDateTime(max) }}</ElButton>
        </template>
        <span v-else role="status">该井暂无可回放时间范围</span>
      </div>
      <p v-if="error" class="page-error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <ElButton @click="emit('update:open', false)">取消</ElButton>
      <ElButton type="primary" native-type="submit" form="replay-start-form" :disabled="!hasRange">确认起点</ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
.replay-start-form { display:grid; gap:14px; }
.replay-time-fields { display:grid; grid-template-columns:minmax(0,1.45fr) minmax(0,1fr); gap:12px; }
.replay-time-fields label { display:grid; gap:6px; font-weight:600; }
.replay-time-fields :deep(.el-date-editor) { width:100%; }
.replay-time-fields :deep(input),.replay-time-limits { font-variant-numeric:tabular-nums; }
.replay-time-limits { display:flex; justify-content:space-between; flex-wrap:wrap; gap:4px 12px; }
.replay-time-limits :deep(.el-button) { margin:0; }
.replay-start-form p { margin:0; }
</style>
