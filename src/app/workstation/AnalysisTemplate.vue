<script setup lang="ts">
import { ElButton } from 'element-plus';
defineProps<{ monitorUrl:string; loading:boolean; outletUnit:string; status?:string; archive?:boolean }>();
</script>

<template>
  <main class="engineering-workspace analysis-template" aria-label="井控分析工作区">
    <div class="study-transport"><strong>复核时间</strong><time>—</time><div class="study-seek" aria-hidden="true"></div><ElButton size="small" :href="monitorUrl" tag="a">打开监测</ElButton></div>
    <section class="well-plane engineering-plane">
      <header class="engineering-heading"><h2>井筒工程剖面</h2></header>
      <dl class="depth-readout">
        <div><dt>井深</dt><dd>— <small>m</small></dd></div>
        <div><dt>钻头深度</dt><dd>— <small>m</small></dd></div>
        <div><dt>钻头离底</dt><dd>— <small>m</small></dd></div>
      </dl>
      <div class="analysis-well-outline">
        <svg viewBox="0 0 270 390" role="img" aria-label="井筒示意模板">
          <path d="M37 62h196M102 62v93h18M168 62v93h-18M114 63v185h12M156 63v185h-12M124 249v70l5 10h12l5-10v-70M135 39v244" fill="none" stroke="currentColor" stroke-width="2"/>
          <path d="M55 75v254m0-230h8m-8 40h8m-8 40h8m-8 40h8m-8 40h8m-8 40h8" fill="none" stroke="currentColor"/>
          <path d="M63 139h98m-98 80h91m-91 80h60" fill="none" stroke="currentColor" stroke-dasharray="4 5" opacity=".4"/>
          <text x="37" y="49" fill="currentColor">MD / m</text>
          <text x="170" y="150" fill="currentColor">套管</text>
          <text x="164" y="238" fill="currentColor">环空</text>
          <text x="153" y="326" fill="currentColor">井底</text>
        </svg>
        <span>井筒示意</span>
      </div>
    </section>
    <section class="response-plane engineering-plane" aria-label="水力与体积响应">
      <header class="engineering-heading"><h2>水力与体积响应</h2></header>
      <section class="response-section">
        <header class="signal-heading"><div><h3>立管压力</h3><strong>— <small>MPa</small></strong></div></header>
        <div class="analysis-empty-plot" aria-hidden="true"></div>
      </section>
      <section class="response-section">
        <header class="signal-heading"><div><h3>总池体积</h3><strong>— <small>m³</small></strong></div></header>
        <div class="analysis-empty-plot" aria-hidden="true"></div>
      </section>
    </section>
    <aside class="review-column" aria-label="选点研判">
      <header class="engineering-heading"><h2>选点研判</h2></header>
      <dl class="analysis-empty-readings">
        <div><dt>立管压力</dt><dd>— MPa</dd></div><div><dt>总池体积</dt><dd>— m³</dd></div>
        <div><dt>出口流量</dt><dd>— {{ outletUnit }}</dd></div><div><dt>全烃</dt><dd>—</dd></div>
      </dl>
      <div class="analysis-template-state" role="status">
        <strong>{{ loading ? '正在读取数据…' : status || '等待分析选点' }}</strong>
        <ElButton v-if="!loading && archive" href="#alarms" tag="a">返回事件列表</ElButton>
        <ElButton v-else-if="!loading" :href="monitorUrl" tag="a">在监测页选点</ElButton>
      </div>
    </aside>
  </main>
</template>
