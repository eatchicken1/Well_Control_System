<script setup lang="ts">
import { computed, ref, watch } from 'vue';

const props = defineProps<{ label: string; min: number; max: number; value: number; active: boolean }>();
const emit = defineEmits<{ select: [value: number] }>();
const list = ref<HTMLElement>();
const rowHeight = 32;
const options = computed(() => Array.from({ length: props.max - props.min + 1 }, (_, index) => props.min + index));
const display = (value: number) => String(value).padStart(2, '0');

watch([list, () => props.active, () => props.value, () => props.min, () => props.max], () => {
  const element = list.value;
  if (props.active && element && Math.round(element.scrollTop / rowHeight) !== props.value - props.min) {
    element.scrollTop = (props.value - props.min) * rowHeight;
  }
}, { flush: 'post' });

function select(value: number) {
  const next = Math.max(props.min, Math.min(props.max, value));
  if (next !== props.value) emit('select', next);
}

function onScroll(event: Event) {
  if (props.active) select(props.min + Math.round((event.currentTarget as HTMLElement).scrollTop / rowHeight));
}

function onKey(event: KeyboardEvent) {
  const destinations: Record<string, number> = {
    ArrowUp: props.value + 1, ArrowDown: props.value - 1,
    PageUp: props.value + 10, PageDown: props.value - 10, Home: props.min, End: props.max,
  };
  if (!(event.key in destinations)) return;
  event.preventDefault();
  select(destinations[event.key]);
}
</script>

<template>
  <div class="time-wheel" :style="{ '--time-wheel-row': `${rowHeight}px` }">
    <span class="time-wheel-label" aria-hidden="true">{{ label }}</span>
    <div class="time-wheel-track">
      <div ref="list" class="time-wheel-options" role="spinbutton" tabindex="0" :aria-label="label"
        :aria-valuemin="min" :aria-valuemax="max" :aria-valuenow="value" :aria-valuetext="display(value) + ' ' + label"
        @scroll.passive="onScroll" @keydown="onKey">
        <div v-for="option in options" :key="option" class="time-wheel-option" :class="{'is-selected': option === value}"
          aria-hidden="true" @click="select(option)">{{ display(option) }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.time-wheel-label { display:block; text-align:center; font-size:12px; margin-bottom:4px; }
.time-wheel-track { position:relative; }
.time-wheel-track::before { position:absolute; inset-block-start:calc(var(--time-wheel-row) * 2); height:var(--time-wheel-row); left:0; right:0; background:var(--el-color-primary-light-9); border-radius:4px; pointer-events:none; content:''; }
.time-wheel-options { position:relative; height:calc(var(--time-wheel-row) * 5); padding-block:calc(var(--time-wheel-row) * 2); box-sizing:border-box; overflow-y:auto; overscroll-behavior:contain; scroll-snap-type:y mandatory; scrollbar-width:none; border-radius:4px; }
.time-wheel-options::-webkit-scrollbar { display:none; }
.time-wheel-options:focus-visible { outline:2px solid var(--el-color-primary); outline-offset:-2px; }
.time-wheel-option { height:var(--time-wheel-row); display:grid; place-items:center; scroll-snap-align:center; font-variant-numeric:tabular-nums; color:var(--el-text-color-secondary); cursor:pointer; user-select:none; }
.time-wheel-option.is-selected { color:var(--el-color-primary); font-weight:700; }
</style>
