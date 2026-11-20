import { parseSourceDateMs, formatSourceTime, formatSourceDateTime } from '../../../src/app/lib/sourceTime.ts';
import { selectEventTrendDefinitions } from './eventSelection.js';

const number = value => value === null || value === undefined || String(value).trim() === ''
  ? null : Number.isFinite(Number(value)) ? Number(value) : null;
export const stageClock = value => formatSourceTime(value) || '—';
export const formatValue = (channel, value) => number(value) === null ? '—' : Number(value).toLocaleString('zh-CN', {
  minimumFractionDigits: channel.precision ?? 2, maximumFractionDigits: channel.precision ?? 2, useGrouping: false,
});
export const formatSigned = (channel, value) => number(value) === null ? '—' : `${value > 0 ? '+' : ''}${formatValue(channel, value)}`;

function channelWithUnit(definition, frame = {}) {
  const unit = definition.key === 'outletFlow' ? frame.outletUnit || definition.unit
    : definition.key === 'inletFlow' ? frame.inletUnit || definition.unit : definition.unit;
  return { ...definition, unit, deltaUnit: unit === '%' ? '个百分点' : unit, precision: 2 };
}

/** Select the named primary measurement. Missing measurements never become zero. */
export function readEventMetric(alert, frame = {}) {
  const primary = selectEventTrendDefinitions({ primaryParameter: alert?.primaryParameter });
  const definition = primary[0] || selectEventTrendDefinitions(alert)[0];
  if (!definition) return { label: '事件参数', value: null, unit: '' };
  const channel = channelWithUnit(definition, frame);
  return { label: channel.label, value: number(frame[channel.key]), unit: channel.unit };
}

export function buildEventReferenceLines(comparisons, definition, trend, unit = definition.unit) {
  const times = (Array.isArray(trend) ? trend : []).map(row => parseSourceDateMs(row.sampleTime || row.time)).filter(value => value !== null);
  if (!times.length) return [];
  const first = Math.min(...times), last = Math.max(...times);
  const coordinate = at => last === first ? 0 : (at - first) / (last - first) * 30;
  return (Array.isArray(comparisons) ? comparisons : []).flatMap((item, index) => {
    const value = number(item.referenceValue);
    if (value === null || item.unit !== unit) return [];
    if (!selectEventTrendDefinitions({ primaryParameter: item.parameter }).some(row => row.key === definition.key)) return [];
    const pressureQuantity = { comparedPressureMpa: 'standpipe_plus_aligned_casing', standpipePressure: 'standpipe_pressure', casingPressure: 'casing_pressure' }[definition.key];
    if (pressureQuantity && item.quantity !== pressureQuantity) return [];
    const start = parseSourceDateMs(item.referenceWindowStart || item.observedWindowStart);
    const end = parseSourceDateMs(item.observedWindowEnd || item.observationTime);
    if (start === null || end === null || end < start || start > last || end < first) return [];
    const label = ({ operation_anchor: '工况锚点', median: '参考段中位数', conditional_model: '同工况参考', detection_threshold: '非零判定阈值' })[item.referenceStatistic || (item.basis === 'operation_anchor' ? 'operation_anchor' : '')] || '判定参考值';
    return [{ key: `${item.channel}:${item.observationTime}:${index}`, label, value, unit,
      caption: `${label} ${formatValue({}, value)} ${unit}`, observationClock: formatSourceTime(item.observationTime),
      points: [Math.max(first, start), Math.min(last, end)].map(at => ({ value, minute: coordinate(at), time: formatSourceDateTime(at) })),
    }];
  });
}

/** A decision statistic and an instantaneous measurement are separate observations. */
export function buildEvidenceComparisonRows(comparisons = [], trend = []) {
  const rows = Array.isArray(trend) ? trend : [];
  const windowLabel = (start, end) => start && end
    ? `${formatSourceDateTime(start)} – ${formatSourceTime(end)}` : '统计窗口未记录';
  const statistic = value => ({ median: '中位数', point: '单点值', operation_anchor: '工况锚点', conditional_model: '同工况模型参考', detection_threshold: '非零判定阈值' })[value] || '统计方式未记录';
  return (Array.isArray(comparisons) ? comparisons : []).map((item, index) => {
    const at = parseSourceDateMs(item.observationTime);
    const point = at === null ? null : rows.find(row => parseSourceDateMs(row.sampleTime || row.time) === at);
    const metric = readEventMetric({ primaryParameter: item.parameter }, point || {});
    return { ...item, key: `${item.channel}:${item.observationTime}:${index}`,
      observationClock: formatSourceDateTime(item.observationTime) || '观测时间未记录',
      referenceLabel: statistic(item.referenceStatistic || (item.basis === 'operation_anchor' ? 'operation_anchor' : '')),
      observedLabel: statistic(item.observedStatistic),
      referenceWindow: windowLabel(item.referenceWindowStart, item.referenceWindowEnd),
      observedWindow: windowLabel(item.observedWindowStart, item.observedWindowEnd),
      rawValue: point ? metric.value : null, rawLabel: metric.label,
      deltaUnit: item.unit === '%' ? '个百分点' : item.unit,
    };
  });
}

/** Descriptive measurements only; no event detection, severity, or causal inference. */
export function buildParameterProgression(trend, phaseTimes = [], signalText = '', frame = {}) {
  const rows = (Array.isArray(trend) ? trend : []).filter(Boolean)
    .map(row => ({ row, ms: parseSourceDateMs(row.sampleTime || row.time) }))
    .filter(item => item.ms !== null).sort((a, b) => a.ms - b.ms);
  if (rows.length < 2) return [];
  const result = [];
  for (const definition of selectEventTrendDefinitions({ primaryParameter: signalText }).slice(0, 4)) {
    const channel = channelWithUnit(definition, frame);
    const points = rows.map(({ row, ms }) => ({ ms, clock: stageClock(row.sampleTime || row.time), value: number(row[channel.key]) }))
      .filter(point => point.value !== null);
    if (points.length < 2) continue;
    const first = points[0], last = points.at(-1);
    const boundaries = [...new Set([first.ms, ...phaseTimes.map(parseSourceDateMs)
      .filter(ms => ms !== null && ms > first.ms && ms < last.ms), last.ms])].sort((a, b) => a - b);
    const phases = [];
    // Do not calculate a rate across a telemetry gap. The summary's net
    // change remains an endpoint comparison and is labelled as such.
    for (let index = 0; index < boundaries.length - 1; index++) {
      const slice = points.filter(point => point.ms >= boundaries[index] && point.ms <= boundaries[index + 1]);
      let segment = [];
      const append = () => {
        if (segment.length < 2) return;
        const a = segment[0], b = segment.at(-1), delta = b.value - a.value;
        if (b.ms <= a.ms) return;
        phases.push({ startClock: a.clock, endClock: b.clock, delta, ratePerMin: delta / ((b.ms - a.ms) / 60_000), count: segment.length });
      };
      for (const point of slice) {
        if (segment.length && point.ms - segment.at(-1).ms > 30_000) { append(); segment = []; }
        segment.push(point);
      }
      append();
    }
    result.push({ channel, first, lastPoint: last, baseline: first.value, last: last.value, net: last.value - first.value,
      minimum: points.reduce((value, point) => Math.min(value, point.value), Infinity),
      maximum: points.reduce((value, point) => Math.max(value, point.value), -Infinity),
      gaps: points.filter((point, index) => index > 0 && point.ms - points[index - 1].ms > 30_000).length,
      phases });
  }
  return result;
}

const STATE_LABELS = { normal: '监测恢复正常', watch: '进入异常观察', open: '事件进入告警', active: '事件进入告警',
  hold: '事件保持', recovery: '进入恢复观察', recovering: '进入恢复观察', resolved: '事件结束', ended: '事件结束',
  closed: '事件关闭', closedunresolved: '事件关闭 · 待复核' };

/** One timeline record per server transition; measurements never invent stages. */
export function buildEventStages(lifecycle = []) {
  const seen = new Set();
  return (Array.isArray(lifecycle) ? lifecycle : []).filter(Boolean)
    .map(node => ({ node, time: node.sampleTime || node.timestamp, ms: parseSourceDateMs(node.sampleTime || node.timestamp) }))
    .filter(item => item.ms !== null).sort((a, b) => a.ms - b.ms || (a.node.revisionSequence || 0) - (b.node.revisionSequence || 0))
    .flatMap(({ node, time, ms }) => {
      const level = number(node.publicLevel);
      const rawState = String(node.eventState || node.eventName || '').toLowerCase();
      const state = rawState.split('_to_').at(-1).replace(/[_\s-]/g, '');
      const key = `${node.eventId || ''}:${ms}:${node.eventName}:${state}:${level}:${node.revisionSequence || ''}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ key, ms, time, level, text: ['open_to_open', 'public_level_changed'].includes(node.eventName?.toLowerCase()) ? '告警等级更新' : STATE_LABELS[state] || '事件状态更新',
        kind: state === 'hold' ? 'hold' : /recovery|recovering|resolved|ended|closed/.test(state) ? 'recover' : 'warn' }];
    });
}
