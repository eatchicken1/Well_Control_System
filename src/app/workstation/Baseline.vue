<script setup lang="ts">
import { computed,ref } from 'vue';
import { ElButton,ElMessageBox } from 'element-plus';
import { auth,engine } from './runtimeBridge';
import { resetRealtimeBaseline } from '../api/realtimeBaselineApi';
import { format,signals } from './model';
import { formatSourceDateTime } from '../lib/sourceTime';
const snapshot=computed(()=>engine.value?.realtimeWellView.backendDetection.baselineSnapshot);
const detection=computed(()=>engine.value?.realtimeWellView.backendDetection);
const channelRows=computed(()=>{
  const channels=snapshot.value?.channels;
  return channels?.length ? channels.map(item=>({
    key:item.channel, label:item.channel==='outlet_flow' ? signals.outletRaw.label : item.label || '未命名通道',
    state:item.ready ? '可用' : '未就绪', count:format(item.supportingSampleCount),
  })) : (['spp','inletRaw','outletRaw','poolRaw'] as const).map(key=>({key,label:signals[key].label,state:'待采集',count:'—'}));
});
const canReset=computed(()=>['admin','administrator','engineer'].includes(auth.value?.user?.role || ''));
const message=ref(''), error=ref(''), busy=ref(false);
async function reset() {
  const runtime=engine.value;
  if (!runtime?.selectedWellId || busy.value || !canReset.value) return;
  busy.value=true;message.value='';error.value='';
  try {
    try {await ElMessageBox.confirm('确认重置 '+runtime.wellInfo.wellName+' 的实时基线？','重置基线',{type:'warning'});} catch{return}
    const result=await resetRealtimeBaseline(runtime.realtimeEndpoint,runtime.selectedWellId);
    message.value=result.reset ? '实时基线已重置' : '服务未确认基线重置';
  }
  catch(cause){error.value=cause instanceof Error ? cause.message : '重置失败';}
  finally{busy.value=false;}
}
</script>

<template>
  <main class="ops-page">
    <header class="page-heading"><div><h1>参考基线</h1><p>{{ engine?.wellInfo.wellName }}</p></div>
      <ElButton v-if="canReset" :loading="busy" :disabled="!engine?.selectedWellId" @click="reset">重置实时基线</ElButton></header>
    <p v-if="message" role="status" class="page-note">{{ message }}</p><p v-if="error" role="alert" class="page-error">{{ error }}</p>
    <div class="ops-split">
    <section class="data-block well-record-context"><header><h2>{{ detection?.baselineValid ? '基线可用' : detection?.baselineWarmup ? '基线预热' : '基线当前不可用' }}</h2></header>
      <dl class="key-facts"><div><dt>起点</dt><dd>{{ formatSourceDateTime(detection?.baselineStartTime) || '—' }}</dd></div>
        <div><dt>终点</dt><dd>{{ formatSourceDateTime(detection?.baselineEndTime) || '—' }}</dd></div>
        <div><dt>样本数</dt><dd>{{ format(detection?.baselineCount) }}</dd></div></dl>
    </section>
    <div class="data-sheet"><table><thead><tr><th>测量通道</th><th>参考状态</th><th>样本数</th></tr></thead><tbody>
      <tr v-for="item in channelRows" :key="item.key"><td>{{ item.label }}</td><td>{{ item.state }}</td><td>{{ item.count }}</td></tr>
    </tbody></table></div>
    </div>
  </main>
</template>
