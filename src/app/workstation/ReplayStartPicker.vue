<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElButton, ElDatePicker, ElDialog } from 'element-plus';
import { formatSourceDateTime, parseSourceDateMs } from '../lib/sourceTime';
import ReplayTimeWheel from './ReplayTimeWheel.vue';

const props = defineProps<{ open: boolean; start: string; min?: string; max?: string; wellId: string }>();
const emit = defineEmits<{ 'update:open': [open: boolean]; confirm: [time: string] }>();
const day = ref('');
const secondOfDay = ref(0);
const error = ref('');
const first = computed(() => formatSourceDateTime(props.min));
const last = computed(() => formatSourceDateTime(props.max));
const hasRange = computed(() => Boolean(first.value && last.value && first.value <= last.value));
const units = [{ label: '时', size: 3600, radix: 24 }, { label: '分', size: 60, radix: 60 }, { label: '秒', size: 1, radix: 60 }];

function readSecondOfDay(time: string) {
  const [hour, minute, second] = time.split(':').map(Number);
  return hour * 3600 + minute * 60 + second;
}

const firstDay = computed(() => first.value.slice(0, 10));
const lastDay = computed(() => last.value.slice(0, 10));
const lower = computed(() => day.value === firstDay.value ? readSecondOfDay(first.value.slice(11)) : 0);
const upper = computed(() => day.value === lastDay.value ? readSecondOfDay(last.value.slice(11)) : 86399);
const columns = computed(() => units.map(({ label, size, radix }) => {
  const groupSize = size * radix;
  const group = Math.floor(secondOfDay.value / groupSize);
  const part = (value: number) => Math.floor(value / size) % radix;
  return {
    label, size, value: part(secondOfDay.value),
    min: group === Math.floor(lower.value / groupSize) ? part(lower.value) : 0,
    max: group === Math.floor(upper.value / groupSize) ? part(upper.value) : radix - 1,
  };
}));

function selectTime(value: number) {
  secondOfDay.value = Math.min(upper.value, Math.max(lower.value, value));
  error.value = '';
}

function fill(time = '') {
  const formatted = formatSourceDateTime(time);
  const available = !formatted || formatted < first.value ? first.value : formatted > last.value ? last.value : formatted;
  day.value = available.slice(0, 10);
  selectTime(available ? readSecondOfDay(available.slice(11)) : 0);
}

watch([() => props.open, hasRange], ([open, ready]) => {
  if (open && ready) fill(props.start || props.min);
}, { immediate: true });
watch(() => props.wellId, () => emit('update:open', false));
watch(day, () => selectTime(secondOfDay.value), { flush: 'sync' });

function disabledDay(date: Date) {
  const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return !hasRange.value || dateKey < firstDay.value || dateKey > lastDay.value;
}

function confirm() {
  const time = units.map(({ size, radix }) => String(Math.floor(secondOfDay.value / size) % radix).padStart(2, '0')).join(':');
  const value = `${day.value}T${time}`;
  const timestamp = parseSourceDateMs(value);
  if (timestamp == null || formatSourceDateTime(timestamp).replace(' ', 'T') !== value) {
    error.value = '请选择有效的日期和时间';
    return;
  }
  const earliest = parseSourceDateMs(props.min), latest = parseSourceDateMs(props.max);
  if (earliest == null || latest == null || timestamp < earliest || timestamp > latest) {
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
          aria-label="回放日期" :disabled-date="disabledDay" :clearable="false" :editable="false" :disabled="!hasRange"/></label>
        <fieldset v-if="hasRange" class="replay-time-wheels"><legend>时间 · CST</legend>
          <ReplayTimeWheel v-for="column in columns" :key="column.label" :label="column.label" :min="column.min" :max="column.max"
            :value="column.value" :active="open" @select="value => selectTime(secondOfDay + (value - column.value) * column.size)" />
        </fieldset>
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
.replay-time-fields { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.12fr); gap:18px; align-items:start; }
.replay-time-fields label { display:grid; gap:6px; font-weight:600; }
.replay-time-fields :deep(.el-date-editor) { width:100%; }
.replay-time-fields :deep(input),.replay-time-limits { font-variant-numeric:tabular-nums; }
.replay-time-wheels { min-inline-size:0; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; padding:0; margin:0; border:0; }
.replay-time-wheels legend { font-weight:600; padding:0; margin-bottom:6px; }
.replay-time-limits { display:flex; justify-content:space-between; flex-wrap:wrap; gap:4px 12px; }
.replay-time-limits :deep(.el-button) { margin:0; }
.replay-start-form p { margin:0; }
</style>
