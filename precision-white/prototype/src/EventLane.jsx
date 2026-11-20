import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as echarts from 'echarts';
import { ArrowUpRight } from '@phosphor-icons/react';
import { eventLaneNotice } from './eventWorkspace';
import { eventLevelHover } from './eventLevelCurve.js';
import { formatSourceTime } from '../../../src/app/lib/sourceTime.ts';
import { isDark } from './theme.js';
import './event-lane.css';

const fills = ['transparent','#f4edce','#f6dec6','#edcdd0','#ded3e5'];

export function EventLane({ curve, latestSample = undefined, onOpenList, hoverMinute = null, events = [], sessionCode = '', projectionState, hasSession = true, showEvents = true }) {
  const plot = useRef(null);
  const chartRef = useRef(null);
  const openList = useRef(onOpenList);
  const [pointer, setPointer] = useState(null);
  const tooltipId = React.useId();
  openList.current = onOpenList;
  const source = curve || { samples: [], intervals: [], data: [] };
  const observed = hasSession ? (latestSample === undefined ? source.samples.at(-1) : latestSample) : null;
  const hover = pointer && hasSession && showEvents
    ? eventLevelHover(source, hoverMinute ?? source.samples.at(-1)?.minute, events, sessionCode) : null;
  const level = observed?.value;
  const failed = projectionState?.status === 'error';
  const statusNotice = !showEvents ? '事件标记已隐藏' : !hasSession ? eventLaneNotice(projectionState, false)
    : failed ? '事件记录同步失败' : !source.samples.length ? '等待等级数据' : '';
  const dark = isDark();
  const options = useMemo(() => ({
    animation: false,
    grid: { top: 0, bottom: 0, left: 14, right: 14, containLabel: false },
    xAxis: { type: 'value', min: 0, max: 4, interval: 1, axisLabel: { show: false }, axisLine: { show: false },
      axisTick: { show: false }, splitLine: { lineStyle: { color: dark ? '#344151' : '#e6ebf1', width: .6 } } },
    yAxis: { type: 'value', min: 0, max: 100, inverse: true, interval: 100/6, axisLabel: { show: false },
      axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: dark ? '#344151' : '#e6ebf1', width: .6 } } },
    series: [{ type: 'line', data: showEvents && hasSession ? source.data : [], symbol: source.samples.filter(sample => sample.value != null).length === 1 ? 'circle' : 'none', symbolSize: 4, connectNulls: false,
      lineStyle: { color: dark ? '#d5dce5' : '#4c4a50', width: 1.4 }, silent: true,
      markArea: { silent: true, label: { show: false }, data: showEvents && hasSession ? source.intervals.filter(interval => interval.level > 0).map(interval => [
        { xAxis: 0, yAxis: interval.top, itemStyle: { color: fills[interval.level], opacity: dark ? .34 : .66, borderWidth: 0 } },
        { xAxis: interval.level, yAxis: interval.bottom },
      ]) : [] },
    }],
  }), [source, showEvents, hasSession, dark]);
  useEffect(() => {
    const chart = echarts.init(plot.current, null, { renderer: 'svg' });
    chartRef.current = chart;
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(plot.current);
    return () => { resize.disconnect(); chartRef.current = null; chart.dispose(); };
  }, []);
  useEffect(() => {
    try { chartRef.current?.setOption(options, { notMerge: true }); }
    catch (error) { console.error('Event level chart could not be rendered', error); }
  }, [options]);
  return <>
    <div className="channel-head event-level-head">
      <h2>事件等级</h2>
      <div className="event-level-reading"><span>最新</span><strong data-level={level ?? ''}>{level == null ? '—' : `L${level}`}</strong></div>
      <time className="event-level-clock">{observed ? formatSourceTime(observed.time) : '—'}</time>
      <button type="button" className="event-list-link" onClick={onOpenList}>事件列表<ArrowUpRight size={13} aria-hidden="true"/></button>
      <div className="event-level-scale" aria-label="等级量程 L0 至 L4">{[0,1,2,3,4].map(value => <span key={value}>L{value}</span>)}</div>
    </div>
    <div className="event-track-body event-level-body" aria-label="事件等级泳道">
      <div ref={plot} className="event-level-plot" role="button" tabIndex={0} aria-label="事件等级曲线，点击查看事件列表"
        aria-describedby={hover ? tooltipId : undefined}
        onMouseMove={event => setPointer({ x: event.clientX, y: event.clientY })}
        onMouseLeave={() => setPointer(null)}
        onFocus={event => { const box = event.currentTarget.getBoundingClientRect(); setPointer({ x: box.left, y: box.top }); }}
        onBlur={() => setPointer(null)}
        onClick={() => openList.current?.()} onKeyDown={event => {
          if (event.key === 'Escape') setPointer(null);
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openList.current?.(); }
        }}/>
      {statusNotice && <span className={`event-level-notice ${failed ? 'is-error' : ''}`} role={failed ? 'alert' : 'status'}>{statusNotice}</span>}
    </div>
    {hover && createPortal(<div id={tooltipId} className="event-level-tooltip" role="tooltip"
      style={{ left: Math.max(12, Math.min(pointer.x + 14, window.innerWidth - 320 - 12)), top: Math.max(12, Math.min(pointer.y + 14, window.innerHeight - 264)) }}>
      <div className="event-hover-clock"><time>{formatSourceTime(hover.time) || '—'} CST</time><span>{hover.level == null ? '等级缺测' : `测点等级 L${hover.level}`}</span></div>
      {hover.kind === 'event' ? <>
        <strong className="event-hover-title">{hover.title}</strong>
        <p className="event-hover-description">{hover.description || '暂无事件简介'}</p>
        {(hover.startTime || hover.status) && <div className="event-hover-meta">{hover.startTime && <span>开始 {formatSourceTime(hover.startTime)}</span>}{hover.status && <span>{hover.status}</span>}</div>}
      </> : <p className="event-hover-description">{hover.kind === 'missing' ? '该时刻暂无有效等级测点' : hover.kind === 'none' ? '该测点未关联事件' : failed ? '事件记录同步失败，简介暂不可用' : '该测点的事件简介暂不可用'}</p>}
    </div>, document.body)}
  </>;
}
