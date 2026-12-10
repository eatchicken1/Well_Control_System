<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { ElButton, ElDialog, ElInput, ElInputNumber, ElOption, ElPagination, ElSelect, ElSwitch } from 'element-plus';
import {
  listRealtimeConnections, saveRealtimeConnection, testRealtimeConnection,
  type RealtimeConnectionConfig, type RealtimeConnectionRow, type RealtimeConnectionState, type RealtimeConnectionTest,
} from '../api/realtimeConnectionsApi';
import { formatSourceDateTime } from '../lib/sourceTime';

const labels: Record<string, string> = {
  unconfigured:'待配置', disabled:'已停用', starting:'正在接入', receiving:'收数正常', waiting_data:'等待录井数据',
  data_timeout:'有效数据已超时', invalid_data:'收到数据，未通过解析或时间校验', sender_mismatch:'收到未获允许的发送端数据',
  port_in_use:'监听端口被占用', endpoint_in_use:'设备地址已由其他井使用', connect_timeout:'连接超时',
  connect_refused:'设备拒绝连接', network_error:'网络连接失败', disconnected:'设备已断开',
  receiver_error:'采集服务异常', storage_error:'录井数据写入失败', not_ready:'连接尚未就绪', config_changed:'配置已变化，请重新测试',
};
const details: Record<string, string> = {
  field_count_too_small:'录井帧字段不足', invalid_protocol_shape:'录井帧结构不匹配', invalid_timestamp:'测点时间格式不正确',
  invalid_numeric_field:'录井帧含无效数值', no_usable_measurements:'录井帧没有有效测量值',
  invalid_encoding:'录井数据编码不匹配', future_sample_time:'测点时间超前',
  duplicate_sample_time:'测点时间重复', nonmonotonic_sample_time:'测点时间倒退', packet_too_large:'单帧长度超限',
  frame_too_large:'单帧长度超限', incomplete_frame:'未收到完整帧', raw_insert_failed:'原始数据写入失败',
  target_lookup_failed:'找不到该井的数据表', target_table_missing:'该井数据表不完整', database_insert_failed:'测点入库失败',
};
const stateText=(state:RealtimeConnectionState)=>labels[state.status] || '状态待确认';
const issueText=(state:RealtimeConnectionState)=>state.issue ? details[state.issue] || '' : '';
const valueFormat=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:3});
const valueText=(value:number|null)=>typeof value==='number' && Number.isFinite(value) ? valueFormat.format(value) : '—';
const sampleTimeText=(value?:string|null)=>formatSourceDateTime(value) || '—';
const editOpen=ref(false), testOpen=ref(false), saveBusy=ref(false), loading=ref(false);
const rows=ref<RealtimeConnectionRow[]>([]), canConfigure=ref(false), error=ref(''), formError=ref(''), notice=ref('');
const editing=ref<RealtimeConnectionRow>();
const draft=ref<RealtimeConnectionConfig>({enabled:false,transport:'tcp',host:null,port:19002,senderAddress:null,connectTimeoutSeconds:5});
const query=ref(''), page=ref(1), stateFilter=ref('');
const checked=ref(new Set<number>());
const selectedResult=ref<number>();
const results=ref<Record<number,RealtimeConnectionTest>>({}), failures=ref<Record<number,string>>({});
const pending=ref(new Set<number>());
const batch=ref<{total:number;done:number;passed:number;ids:number[]}>();
const requestLife=new AbortController();
let timer:number|undefined;
const pageSize=10;
const filtered=computed(()=>rows.value.filter(row=>(!query.value.trim() || row.wellName.toLowerCase().includes(query.value.trim().toLowerCase()))
  && (!stateFilter.value || (stateFilter.value==='configured' ? Boolean(row.configuration) : row.state.status===stateFilter.value)))
  .sort((left,right)=>Number(Boolean(right.configuration))-Number(Boolean(left.configuration))));
const visible=computed(()=>filtered.value.slice((page.value-1)*pageSize,page.value*pageSize));
const pageConfigured=computed(()=>visible.value.filter(row=>row.configuration));
const pageChecked=computed(()=>pageConfigured.value.length>0 && pageConfigured.value.every(row=>checked.value.has(row.wellId)));
const failedBatch=computed(()=>batch.value?.ids.filter(id=>rows.value.some(row=>row.wellId===id && row.configuration)
  && (failures.value[id] || results.value[id]?.state.status!=='receiving')) || []);
const testRow=computed(()=>rows.value.find(row=>row.wellId===selectedResult.value));
const activeResult=computed(()=>selectedResult.value===undefined ? undefined : results.value[selectedResult.value]);
const endpointText=(config:RealtimeConnectionConfig|null)=>!config ? '—' : config.transport==='udp'
  ? `本机端口 ${config.port}${config.senderAddress ? ` · 来源 ${config.senderAddress}` : ''}`
  : `${config.host?.includes(':') ? `[${config.host}]` : config.host || '—'}:${config.port}`;

watch([query,stateFilter],()=>{page.value=1;});
watch(()=>filtered.value.length,total=>{page.value=Math.min(page.value,Math.max(1,Math.ceil(total/pageSize)));});
async function refresh(quiet=false) {
  if (loading.value) return;
  loading.value=true;
  try {
    const payload=await listRealtimeConnections(requestLife.signal);
    rows.value=payload.wells;
    canConfigure.value=payload.canConfigure;
    const wellIds=new Set(payload.wells.map(row=>row.wellId));
    const configuredIds=new Set(payload.wells.filter(row=>row.configuration).map(row=>row.wellId));
    checked.value=new Set([...checked.value].filter(id=>configuredIds.has(id)));
    if (editing.value && !wellIds.has(editing.value.wellId)) {
      editOpen.value=false;
      editing.value=undefined;
    }
    if (selectedResult.value!==undefined && !wellIds.has(selectedResult.value)) {
      testOpen.value=false;
      selectedResult.value=undefined;
    }
    error.value='';
  } catch(cause) {
    if (!requestLife.signal.aborted && (!quiet || !rows.value.length)) error.value=cause instanceof Error ? cause.message : '读取井连接失败';
  } finally { loading.value=false; }
}
onMounted(()=>{void refresh();timer=window.setInterval(()=>void refresh(true),5000);});
onUnmounted(()=>{requestLife.abort();window.clearInterval(timer);});

function setChecked(ids:number[],value:boolean) {
  const next=new Set(checked.value);
  for (const id of ids) {
    if (value) next.add(id); else next.delete(id);
  }
  checked.value=next;
}
function openEdit(row:RealtimeConnectionRow) {
  editing.value=row;
  draft.value=row.configuration ? {...row.configuration} : {enabled:false,transport:'tcp',host:null,port:19002,senderAddress:null,connectTimeoutSeconds:5};
  formError.value='';notice.value='';editOpen.value=true;
}
async function save() {
  if (!editing.value || saveBusy.value) return;
  saveBusy.value=true;formError.value='';notice.value='';
  try {
    const saved=await saveRealtimeConnection(editing.value.wellId,draft.value,requestLife.signal);
    rows.value=rows.value.map(row=>row.wellId===saved.wellId ? saved : row);
    delete results.value[saved.wellId];delete failures.value[saved.wellId];
    notice.value=`已保存 ${saved.wellName} 的连接设置`;
    editOpen.value=false;
  } catch(cause) { if (!requestLife.signal.aborted) formError.value=cause instanceof Error ? cause.message : '保存失败'; }
  finally { saveBusy.value=false; }
}
async function testOne(id:number) {
  if (pending.value.has(id) || !rows.value.some(row=>row.wellId===id && row.configuration)) return;
  pending.value.add(id);
  delete results.value[id];delete failures.value[id];
  try { results.value[id]=await testRealtimeConnection(id,requestLife.signal); }
  catch(cause) { if (!requestLife.signal.aborted) failures.value[id]=cause instanceof Error ? cause.message : '测试请求失败'; }
  finally { pending.value.delete(id); }
}
function openTest(row:RealtimeConnectionRow,run=false) {
  selectedResult.value=row.wellId;testOpen.value=true;
  if (run) void testOne(row.wellId);
}
async function testBatch(ids:number[]) {
  if (!ids.length || pending.value.size || batch.value && batch.value.done<batch.value.total) return;
  batch.value={total:ids.length,done:0,passed:0,ids};
  let next=0;
  await Promise.all(Array.from({length:Math.min(4,ids.length)},async()=>{
    while (next<ids.length && !requestLife.signal.aborted) {
      const id=ids[next++];
      await testOne(id);
      if (!batch.value || requestLife.signal.aborted) return;
      batch.value.done++;
      if (results.value[id]?.state.status==='receiving') batch.value.passed++;
    }
  }));
}
</script>

<template>
  <section class="data-block realtime-connections" aria-labelledby="connections-title">
    <header class="connection-heading"><div><h2 id="connections-title">录井采集</h2><p class="page-note">显示多井总览已选的监测井。测试最多展示 3 条新收到的有效测点。</p></div>
      <div class="actions"><ElButton :loading="loading && !rows.length" @click="refresh()">刷新状态</ElButton><ElButton v-if="canConfigure" type="primary" :disabled="!checked.size || !!pending.size" @click="testBatch([...checked])">批量测试{{ checked.size ? `（${checked.size} 口井）` : '' }}</ElButton></div></header>
    <div class="connection-toolbar"><ElInput v-model="query" clearable aria-label="搜索井名" placeholder="搜索井名" />
      <ElSelect v-model="stateFilter" aria-label="筛选连接状态" placeholder="全部状态"><ElOption label="全部状态" value=""/><ElOption label="已配置" value="configured"/><ElOption label="收数正常" value="receiving"/><ElOption label="待配置" value="unconfigured"/></ElSelect>
      <span v-if="batch" class="page-note" role="status">已测试 {{ batch.done }} / {{ batch.total }} 口井，收数正常 {{ batch.passed }} 口井</span>
      <ElButton v-if="batch && batch.done===batch.total && failedBatch.length" link type="primary" @click="testBatch(failedBatch)">重试未通过项</ElButton>
    </div>
    <p v-if="notice" role="status" class="page-note connection-message">{{ notice }}</p>
    <p v-if="error" role="alert" class="page-error connection-message">{{ error }}</p>
    <div class="data-sheet connection-sheet"><table aria-label="井连接配置"><thead><tr>
      <th v-if="canConfigure"><input type="checkbox" aria-label="勾选本页已配置井" :checked="pageChecked" :disabled="!pageConfigured.length" @change="setChecked(pageConfigured.map(row=>row.wellId),($event.target as HTMLInputElement).checked)" /></th>
      <th>井名</th><th>协议</th><th>设备地址或监听端口</th><th>网络状态</th><th>收数状态</th><th>最近有效测点 · CST</th><th>最近测试</th><th>操作</th>
    </tr></thead><tbody>
      <tr v-for="row in visible" :key="row.wellId">
        <td v-if="canConfigure"><input type="checkbox" :aria-label="`勾选 ${row.wellName}`" :checked="checked.has(row.wellId)" :disabled="!row.configuration" @change="setChecked([row.wellId],($event.target as HTMLInputElement).checked)" /></td>
        <td><strong>{{ row.wellName }}</strong></td><td>{{ row.configuration?.transport.toUpperCase() || '—' }}</td><td>{{ endpointText(row.configuration) }}</td>
        <td>{{ row.state.receiverRunning ? (row.configuration?.transport==='udp' ? '监听中' : '已连接') : row.configuration?.enabled ? (row.state.status==='starting' ? '接入中' : '未连接') : '—' }}</td>
        <td><span class="connection-state" :data-connection="row.state.status" :title="issueText(row.state)">{{ stateText(row.state) }}</span></td><td>{{ sampleTimeText(row.state.lastSampleTime) }}</td>
        <td><span v-if="pending.has(row.wellId)">测试中</span><span v-else-if="results[row.wellId]" class="connection-state" :data-connection="results[row.wellId].state.status">{{ stateText(results[row.wellId].state) }}</span><span v-else>{{ failures[row.wellId] ? '测试失败' : '—' }}</span></td>
        <td><div class="connection-actions"><ElButton v-if="canConfigure" size="small" link type="primary" @click="openEdit(row)">{{ row.configuration ? '编辑' : '配置' }}</ElButton>
          <ElButton v-if="canConfigure && row.configuration" size="small" link type="primary" :loading="pending.has(row.wellId)" @click="openTest(row,true)">测试</ElButton>
          <ElButton v-if="results[row.wellId] || failures[row.wellId]" size="small" link type="primary" @click="openTest(row)">结果</ElButton></div></td>
      </tr>
    </tbody></table><p v-if="!visible.length && !error" class="page-empty">
      <template v-if="loading">正在读取录井连接</template>
      <template v-else-if="!rows.length">请先到<a href="#overview">多井总览</a>选择监测井。</template>
      <template v-else>没有符合条件的井</template>
    </p></div>
    <ElPagination v-if="filtered.length>pageSize" v-model:current-page="page" :page-size="pageSize" :total="filtered.length" layout="total, prev, pager, next" aria-label="录井连接分页" />
  </section>

  <ElDialog v-model="editOpen" :title="`连接设置 · ${editing?.wellName || ''}`" width="min(500px, 95vw)" :close-on-click-modal="!saveBusy">
    <form class="settings-form" @submit.prevent="save">
      <label>启用采集<ElSwitch v-model="draft.enabled" aria-label="启用采集" /></label>
      <label>接入协议<ElSelect v-model="draft.transport" aria-label="接入协议"><ElOption label="TCP" value="tcp"/><ElOption label="UDP" value="udp"/></ElSelect></label>
      <label v-if="draft.transport==='tcp'">录井设备 IP<ElInput :model-value="draft.host || ''" placeholder="例如 192.168.10.1" aria-label="录井设备 IP" @update:model-value="draft.host=$event" /></label>
      <label>{{ draft.transport==='tcp' ? '设备端口' : '本机监听端口' }}<ElInputNumber v-model="draft.port" :min="1" :max="65535" :precision="0" :aria-label="draft.transport==='tcp' ? '设备端口' : '本机监听端口'" /></label>
      <label v-if="draft.transport==='tcp'">连接超时（秒）<ElInputNumber v-model="draft.connectTimeoutSeconds" :min="1" :max="15" :precision="0" aria-label="连接超时" /></label>
      <label v-else>允许的发送端 IP<ElInput :model-value="draft.senderAddress || ''" placeholder="选填，多个 IP 用逗号分隔" aria-label="允许的发送端 IP" @update:model-value="draft.senderAddress=$event" /></label>
      <p v-if="formError" class="page-error" role="alert">{{ formError }}</p>
      <div class="actions"><ElButton @click="editOpen=false">取消</ElButton><ElButton native-type="submit" type="primary" :loading="saveBusy">保存配置</ElButton></div>
    </form>
  </ElDialog>

  <ElDialog v-model="testOpen" :title="`连接测试 · ${testRow?.wellName || ''}`" width="min(760px, 95vw)">
    <p v-if="testRow && pending.has(testRow.wellId)" role="status">正在等待有效录井数据，最长等待 18 秒。</p>
    <p v-else-if="testRow && failures[testRow.wellId]" class="page-error" role="alert">{{ failures[testRow.wellId] }}</p>
    <template v-else-if="activeResult">
      <p class="connection-test-result"><strong class="connection-state" :data-connection="activeResult.state.status">{{ stateText(activeResult.state) }}</strong>
        <span>{{ activeResult.mode==='live' ? '现有采集连接' : '临时测试连接' }} · {{ (activeResult.elapsedMilliseconds/1000).toFixed(1) }} 秒</span></p>
      <p v-if="issueText(activeResult.state)" class="page-note">{{ issueText(activeResult.state) }}</p>
      <template v-if="activeResult.samples.length">
        <h3>本次测试前 {{ activeResult.samples.length }} 条有效测点</h3>
        <div class="data-sheet connection-sheet"><table aria-label="测试收到的有效录井测点"><thead><tr>
          <th>测点时间 · CST</th><th>立管压力 MPa</th><th>入口流量 L/s</th><th>出口流量 {{ activeResult.outletUnit || '（单位未配置）' }}</th><th>总池体积 m³</th><th>井深 m</th>
        </tr></thead><tbody><tr v-for="sample in activeResult.samples" :key="sample.sampleTime">
          <td>{{ sampleTimeText(sample.sampleTime) }}</td><td>{{ valueText(sample.standpipePressure) }}</td><td>{{ valueText(sample.inletFlow) }}</td><td>{{ valueText(sample.outletFlow) }}</td><td>{{ valueText(sample.pitVolume) }}</td><td>{{ valueText(sample.wellDepth) }}</td>
        </tr></tbody></table></div>
      </template>
      <p v-else class="page-note">本次测试窗口内未收到有效测点。</p>
    </template>
    <template #footer><ElButton @click="testOpen=false">关闭</ElButton><ElButton v-if="testRow" type="primary" :loading="pending.has(testRow.wellId)" @click="testOne(testRow.wellId)">重新测试</ElButton></template>
  </ElDialog>
</template>
