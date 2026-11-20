import { parseSourceDateMs, formatSourceDateTime, formatSourceTime } from '../../../src/app/lib/sourceTime.ts';
import { operatorEventPresentation } from '../../../src/app/lib/operatorEventPresentation.ts';
import { monitoringTimestamp, monitoringPointAt, windowTimeAt } from './monitoringChart.js';

const timeMs = value => parseSourceDateMs(value);
const level = value => Number.isFinite(Number(value)) ? Math.max(0, Math.min(4, Number(value))) : 0;

export function eventLaneNotice(projectionState, hasSession) {
  if (!hasSession) return '尚未建立监测会话';
  if (projectionState?.status === 'error') return '事件记录同步失败';
  if (projectionState?.status === 'loading') return '正在同步事件记录';
  if (projectionState?.status !== 'connected') return '事件记录尚未同步';
  return '当前窗口暂无事件';
}

export function canonicalEventId(alert) {
  const id = String(alert?.eventId || alert?.code || alert?.backendEventId || '').trim();
  const session = String(alert?.sessionCode || '').trim();
  const offset = session ? id.indexOf(`${session}:`) : -1;
  return offset >= 0 ? id.slice(offset) : id;
}

export function sameEvent(left, right) {
  const a = canonicalEventId(left), b = canonicalEventId(right);
  return Boolean(a && b && a === b);
}

export function eventCurrentLevel(alert) {
  return level(alert?.currentLevel ?? alert?.currentBackendLevel ?? alert?.backendLevel);
}

export function eventPeakLevel(alert) {
  return Math.max(level(alert?.highestLevel ?? alert?.peakBackendLevel), eventCurrentLevel(alert));
}

export function eventState(alert) {
  return String(alert?.incidentState || alert?.lifecycleStatus || alert?.eventState || alert?.status || '').toLowerCase().replace(/[_\s-]/g, '');
}

export function eventIsEnded(alert) {
  return Boolean(alert?.endTime || alert?.resolvedAt) || ['resolved', 'ended', 'closed', 'closedunresolved', 'completed'].includes(eventState(alert));
}

export function eventStatusLabel(alert) {
  const state = eventState(alert);
  if (state === 'closedunresolved') return '已关闭 · 待复核';
  if (eventIsEnded(alert)) return '已结束';
  if (state === 'hold') return '事件保持';
  if (['recovery', 'recovering'].includes(state)) return '恢复观察';
  if (['watch', 'observing'].includes(state)) return '异常观察';
  if (['open', 'active', 'tracking'].includes(state)) return '告警中';
  return '状态待更新';
}

export function eventStartTime(alert) {
  return alert?.startTime || (alert?.date && alert?.time ? `${String(alert.date).slice(0, 10)} ${formatSourceTime(alert.time) || alert.time}` : alert?.time) || '';
}

export function eventEndTime(alert) {
  return alert?.endTime || alert?.resolvedAt || '';
}

export function eventDurationLabel(alert) {
  const start = timeMs(eventStartTime(alert));
  const last = eventEndTime(alert) || alert?.lastObservedAt || (alert?.lastDate && alert?.lastTime ? `${String(alert.lastDate).slice(0, 10)} ${formatSourceTime(alert.lastTime) || alert.lastTime}` : alert?.lastTime);
  const end = timeMs(last);
  if (start === null || end === null || end < start) return eventIsEnded(alert) ? '—' : '持续中';
  const seconds = Math.floor((end - start) / 1000);
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 1440) return `${Math.floor(minutes / 1440)} 天 ${Math.floor(minutes % 1440 / 60)} 小时 ${minutes % 60} 分钟`;
  return minutes < 60 ? `${minutes} 分钟` : `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`;
}

export function eventPresentation(alert) {
  return operatorEventPresentation({ ...alert, eventTitle: alert?.eventTitle || alert?.title, physicalDescription: alert?.physicalDescription || alert?.description }, eventPeakLevel(alert));
}

// Canonical identities are supplied by the engine. Time proximity never joins incidents.
export function canonicalEventRows(rows) {
  const seen = new Set();
  return rows.filter(row => {
    const id = canonicalEventId(row[7]);
    if (!id) return true;
    const key = `${row[7]?.wellId || row[1]}:${id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => (timeMs(eventStartTime(b[7])) ?? 0) - (timeMs(eventStartTime(a[7])) ?? 0));
}

// Project server spans onto the chart's source clock. No detection or lifecycle inference.
export function projectEventLane({ events = [], eventSpans = [], lifecycleNodes = [], windowEnd, range = 30, sessionCode = '' } = {}) {
  const end = timeMs(windowEnd);
  if (end === null) return [];
  const duration = Math.max(1, Number(range) || 30) * 60_000;
  const start = end - duration;
  const position = timestamp => Math.max(0, Math.min(100, (timestamp - start) / duration * 100));
  const belongs = alert => !sessionCode || alert?.sessionCode === sessionCode || canonicalEventId(alert).startsWith(`${sessionCode}:`);
  const scoped = events.filter(record => belongs(record[7]));
  const spans = eventSpans.filter(span => belongs(span));
  const records = spans.map(span => {
    const existing = scoped.find(record => sameEvent(record[7], span));
    const alert = { ...(existing?.[7] || {}), ...span, code: span.eventId, backendEventId: span.eventId, sessionCode,
      currentBackendLevel: span.currentLevel, peakBackendLevel: span.highestLevel,
      title: span.eventTitle || existing?.[3], description: span.physicalDescription || existing?.[7]?.description,
    };
    const presentation = eventPresentation(alert);
    return [formatSourceTime(span.startTime), existing?.[1] || '', eventPeakLevel(alert), presentation.title, '', eventStatusLabel(alert), existing?.[6] || (eventPeakLevel(alert) >= 2 ? '未确认' : '无需确认'), alert];
  }).concat(scoped.filter(record => !spans.some(span => sameEvent(record[7], span))));
  return records.map(record => {
    const alert = record[7];
    const opened = timeMs(eventStartTime(alert)), closed = timeMs(eventEndTime(alert));
    const ended = eventIsEnded(alert);
    const last = closed ?? (ended ? timeMs(alert?.lastTime) ?? opened : end);
    if (opened === null || last === null || opened > end || last < start) return null;
    const id = canonicalEventId(alert);
    const transitions = lifecycleNodes.filter(node => sameEvent({ eventId: node.eventId }, { eventId: id }))
      .map(node => ({ timestamp: timeMs(node.timestamp), level: level(node.publicLevel), name: node.eventName,
        state: String(node.eventState || node.eventName || '').toLowerCase().split('_to_').at(-1) }))
      .filter(node => node.timestamp !== null && node.timestamp >= opened && node.timestamp <= Math.min(end, last))
      .sort((a, b) => a.timestamp - b.timestamp);
    const visibleStart = Math.max(start, opened), visibleEnd = Math.min(end, last);
    const ticks = transitions.filter(node => node.timestamp >= visibleStart)
      .map(node => ({ ...node, pos: position(node.timestamp) }));
    // A peak is an event summary, not the level throughout its history. Only
    // server transitions establish a segment's level; uncovered history stays neutral.
    const boundaries = [...new Set([visibleStart, ...transitions.filter(node => node.timestamp > visibleStart && node.timestamp < visibleEnd).map(node => node.timestamp), visibleEnd])];
    const segments = boundaries.slice(0, -1).map((at, index) => {
      const next = boundaries[index + 1];
      const known = transitions.findLast(node => node.timestamp <= at);
      return { top: position(at), bottom: position(next), level: known?.level ?? null, state: known?.state || '',
        startTime: formatSourceDateTime(at), endTime: formatSourceDateTime(next) };
    });
    return { key: id || `event-${opened}`, top: position(opened), bottom: position(last),
      height: Math.max(0, position(last) - position(opened)), ticks, segments, event: record,
      level: eventPeakLevel(alert), currentLevel: eventCurrentLevel(alert), ended,
      state: eventState(alert), status: eventStatusLabel(alert), title: record[3],
      clock: formatSourceTime(eventStartTime(alert)), startsBeforeWindow: opened < start,
      startTime: formatSourceDateTime(eventStartTime(alert)), endTime: closed === null ? '' : formatSourceDateTime(eventEndTime(alert)),
      lastTime: formatSourceDateTime(Math.min(end, last)),
    };
  }).filter(Boolean).sort((a, b) => a.top - b.top || a.key.localeCompare(b.key));
}

export function layoutLaneLabels(items, height, rowHeight = 46) {
  if (!items.length) return [];
  const gap = Math.min(rowHeight, Math.max(18, height / items.length));
  const result = items.map(item => ({ ...item, labelY: Math.max(2, item.top / 100 * height) }));
  for (let i = 1; i < result.length; i++) result[i].labelY = Math.max(result[i].labelY, result[i - 1].labelY + gap);
  if (result.at(-1).labelY > height - gap) {
    result.at(-1).labelY = Math.max(0, height - gap);
    for (let i = result.length - 2; i >= 0; i--) result[i].labelY = Math.min(result[i].labelY, result[i + 1].labelY - gap);
  }
  return result;
}

export function chartClockTicks(rows, range = 30, count = 7, windowEnd = null, window = null) {
  const sorted = rows.map(row => ({ row, at: monitoringTimestamp(row) })).filter(item => item.at !== null).sort((a, b) => a.at - b.at).map(item => ({ ...item, minute: item.at / 60_000 }));
  if (!sorted.length) return [];
  const end = windowEnd ?? sorted.at(-1).at;
  return Array.from({ length: count }, (_, index) => {
    if (window && window.end === window.start && index < count - 1) return { clock: '', row: null };
    const at = window ? windowTimeAt(window, window.axisMin + index / (count - 1) * window.range) : end - range * 60_000 + index / (count - 1) * range * 60_000;
    return { clock: formatSourceTime(at), row: window && at > window.latest ? null : monitoringPointAt(sorted, at / 60_000)?.row ?? null };
  });
}

export function eventTrendPoints(rows, valueOf, { preserveGaps = false } = {}) {
  const timed = rows.map(row => ({ row, at: timeMs(row.sampleTime || row.time) })).filter(item => item.at !== null).sort((a,b) => a.at-b.at);
  if (!timed.length) return [];
  const first = timed[0].at, last = timed.at(-1).at;
  const result = [];
  for (let index = 0; index < timed.length; index++) {
    const { row, at } = timed[index];
    if (preserveGaps && index > 0 && at - timed[index - 1].at > 30_000) {
      const gapAt = (at + timed[index - 1].at) / 2;
      result.push({ value: null, minute: (gapAt-first)/(last-first)*30, time: formatSourceDateTime(gapAt) });
    }
    const raw = valueOf(row);
    const valid = raw !== null && raw !== undefined && Number.isFinite(raw);
    if (preserveGaps || valid) result.push({ value: valid ? raw : null, minute: last === first ? 0 : (at-first)/(last-first)*30, time: row.sampleTime || row.time });
  }
  return result;
}

export function eventRelativeMinute(eventTime, rows) {
  const at = timeMs(eventTime);
  const times = rows.map(row => timeMs(row.sampleTime || row.time || row.timestamp)).filter(value => value !== null);
  if (at === null || times.length < 2) return null;
  const first = Math.min(...times), last = Math.max(...times);
  if (last <= first || at < first || at > last) return null;
  return (at - first) / (last - first) * 30;
}
