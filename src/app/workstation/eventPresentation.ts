import { formatDuration } from '../lib/warningEventView';
import { outletParameterText } from '../lib/telemetryContract';
import { sourceAt, type EventRecord, type EventState, type Frame } from './model';

export const eventStateLabels: Record<EventState, string> = {
  watch: '观察中', active: '报警中', hold: '待复核', recovery: '异常回落',
  ended: '已结束', closed: '已结束，待复核', unknown: '状态未记录',
};

export function eventState(value?: string): EventState {
  switch (value?.trim().toLowerCase().replace(/[_ -]/g, '')) {
    case 'watch': case 'candidate': case 'observing': case 'suspected': return 'watch';
    case 'open': case 'active': case 'tracking': case 'confirmed': return 'active';
    case 'hold': case 'held': return 'hold';
    case 'recovery': case 'recovering': return 'recovery';
    case 'resolved': case 'ended': case 'closed': return 'ended';
    case 'closedunresolved': return 'closed';
    default: return 'unknown';
  }
}

export function isTerminal(state: EventState) {
  return state === 'ended' || state === 'closed';
}

export function recordedLevel(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 4 ? value : null;
}

const parameterLabels:Record<string,string>={
  standpipe_pressure:'立管压力', casing_pressure:'套管压力', outlet_flow:'出口流量',
  inlet_flow:'入口流量', total_pit_volume:'总池体积', operation_pit_anchor:'总池体积',
  operation_pit_window:'总池体积', outlet_density:'出口钻井液密度', total_gas:'全烃',
  wob:'钻压', torque:'扭矩', hook_load:'悬重', post_stop_return:'停泵后返出',
};

export function fieldParameter(value?:string, channel?:string) {
  const text=outletParameterText(value || '').trim();
  return parameterLabels[text.toLowerCase()] || (!text || /^[a-z_]+$/i.test(text) ? parameterLabels[channel || ''] || '监测参数' : text);
}

export function incidentTitle(value?: string) {
  const title=outletParameterText(value || '').replace(/^L[0-4]\s*[：:]\s*/i, '').trim();
  if (!title || !/[\u3400-\u9fff]/.test(title)) return title && parameterLabels[title] ? parameterLabels[title]+'异常' : '监测事件';
  return title.replace(/硬证据|证据链|先兆|候选/g, word=>word==='先兆' ? '早期异常' : word==='候选' ? '待核实' : '报警依据');
}

export function displayedDuration(event: Pick<EventRecord, 'start' | 'resolvedAt' | 'lastObservedAt'>) {
  const end = event.resolvedAt || event.lastObservedAt;
  return end ? formatDuration(event.start, end) : '—';
}

export function eventTarget(event: EventRecord) {
  return event.peakTimeKnown ? event.peakTime : event.lastObservedAt || event.start;
}

export function eventFrame(event: EventRecord, time: string, rows: Frame[]) {
  const at = sourceAt(time);
  const match = rows.find(row => row.at === at && (row.eventId === event.id || !row.eventId));
  if (match) return match;
  let closest: Frame | undefined;
  for (const row of rows) {
    if (row.eventId !== event.id || Math.abs(row.at - at) > 30_000) continue;
    if (!closest || Math.abs(row.at - at) < Math.abs(closest.at - at)) closest = row;
  }
  return closest;
}
