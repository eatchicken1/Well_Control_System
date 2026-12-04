import { formatSourceTime, parseSourceDateMs } from '../lib/sourceTime';
import type { EvidenceComparison } from '../api/warningsApi';
import type { HydraulicPressureLoss } from '../lib/hydraulicPressureLoss';

export type Signal = 'spp' | 'cp' | 'inletRaw' | 'outletRaw' | 'poolRaw' | 'gas' | 'wob' | 'hookLoad' | 'rotaryRpm' | 'torque' | 'bitDepth' | 'wellDepth';
export type Evidence = EvidenceComparison & { referenceValue: number; observedValue: number; change: number };
export interface Frame {
  row: number;
  at: number;
  time: string;
  values: Record<Signal, number | null>;
  operation: { detail: string; categoryLabel: string; recognitionSource: string; recognitionAvailable: boolean; mechanicalTransient: boolean; pumpState: string };
  level: number | null;
  eventId: string;
  eventState: string;
  event: { status: string; primaryParameter: string; suggestedAction: string; comparisons: Evidence[] };
  reference?: { expectedSiValue: number; comparisonMpa: number | null; ready: boolean };
  hydraulicPressureLoss?: HydraulicPressureLoss;
  alternatives: string[];
}
export interface EventRecord {
  id: string;
  start: string;
  peakTime: string;
  peakLevel: number;
  resolvedAt?: string;
  name: string;
  acknowledged: boolean;
  reviewId?: string;
  peakTimeKnown: boolean;
}
export const sourceAt = (value?: string) => parseSourceDateMs(value) ?? NaN;
export type TimeWindow = { start: number; end: number; rows: Frame[] };
export type Bounds = [min: number, max: number];
export type Palette = 'light' | 'dark';
export type TrackProfile = 'key' | 'all' | 'hydraulic' | 'mechanical';

export const signals: Record<Signal, { label: string; unit: string; color: [string, string] }> = {
  spp: { label: '立管压力', unit: 'MPa', color: ['#225e9a', '#84b9f1'] },
  cp: { label: '套管压力', unit: 'MPa', color: ['#466778', '#aac9db'] },
  inletRaw: { label: '入口信号', unit: '—', color: ['#0b7567', '#6bcdb7'] },
  outletRaw: { label: '出口流量', unit: '%', color: ['#68478d', '#cbb2ed'] },
  poolRaw: { label: '总池体积', unit: 'm³', color: ['#a44d24', '#f0b180'] },
  gas: { label: '全烃', unit: '原始值', color: ['#39734e', '#a0cda1'] },
  wob: { label: '钻压', unit: 'kN', color: ['#335c9c', '#9cbcec'] },
  hookLoad: { label: '悬重', unit: 'kN', color: ['#13706b', '#80ccb9'] },
  rotaryRpm: { label: '转速', unit: 'rpm', color: ['#51488d', '#bbb5f1'] },
  torque: { label: '扭矩', unit: 'kN·m', color: ['#8a5a26', '#e9ba81'] },
  bitDepth: { label: '钻头深度', unit: 'm', color: ['#36738c', '#9ed5e9'] },
  wellDepth: { label: '井深', unit: 'm', color: ['#526b79', '#a8bec8'] },
};
export const createSignals = (outletUnit: string, inletUnit: string) => ({
  ...signals, inletRaw: { ...signals.inletRaw, unit: inletUnit || '—' },
  outletRaw: { ...signals.outletRaw, unit: outletUnit || '%' },
});
export const configurable = (Object.keys(signals) as Signal[]).filter(key => key !== 'wellDepth' && key !== 'bitDepth');
const pressureTrack = { name: '压力', keys: ['spp', 'cp'] satisfies Signal[] };
const flowTrack = { name: '流量', keys: ['inletRaw', 'outletRaw'] satisfies Signal[] };
const pitTrack = { name: '池体积', keys: ['poolRaw'] satisfies Signal[] };
const gasTrack = { name: '辅助气测', keys: ['gas'] satisfies Signal[] };
const mechanicalTracks = [
  { name: '载荷', keys: ['hookLoad', 'wob'] satisfies Signal[] },
  { name: '旋转', keys: ['rotaryRpm', 'torque'] satisfies Signal[] },
  { name: '深度', keys: ['wellDepth', 'bitDepth'] satisfies Signal[] },
];
export const profiles: Record<TrackProfile, { name: string; keys: Signal[] }[]> = {
  key: [pressureTrack, flowTrack, pitTrack, gasTrack],
  all: [pressureTrack, flowTrack, pitTrack, ...mechanicalTracks.slice(0, 2), gasTrack],
  hydraulic: [pressureTrack, flowTrack, pitTrack],
  mechanical: mechanicalTracks,
};
export const evidenceChannels: Record<string, Signal> = {
  operation_pit_anchor: 'poolRaw', PitIncreaseResidual: 'poolRaw', pit_volume: 'poolRaw',
  standpipe_pressure: 'spp', casing_pressure: 'cp', post_stop_return: 'outletRaw',
  outlet_flow: 'outletRaw', inlet_flow: 'inletRaw', gas: 'gas', total_gas: 'gas',
};
export const risk: Record<number, string> = { 0: '正常', 1: '观察', 2: '预警', 3: '告警', 4: '高风险' };
export const pumps: Record<string, string> = { Running: '开泵', Stopped: '停泵', Transition: '过渡', Unknown: '未知' };
export const statistics: Record<string, string> = { median: '窗口中位数', operation_anchor: '工况锚点', detection_threshold: '检测阈值' };
const standard = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const extra = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 3 });
export const clock = (at: string | number) => formatSourceTime(at) || '—';
export const format = (number?: number | null) => number == null || !Number.isFinite(number) ? '—'
  : number !== 0 && Math.abs(number) < .01 ? extra.format(number) : standard.format(number);
export const signed = (value?: number | null) => value == null ? '—' : `${value > 0 ? '+' : ''}${format(value)}`;
export const changeText = (item: Evidence) => `${signed(item.change)} ${item.unit === '%' ? '个百分点' : item.unit}`;

export function nearest(at: number, rows: Frame[]) {
  // Source rows are ordered by timestamp. Resolve ties to the earlier sample.
  let start=0;
  let end=rows.length;
  while (start<end) {
    const middle=Math.floor((start+end)/2);
    if (rows[middle].at<at) start=middle+1;
    else end=middle;
  }
  const before=rows[start-1], after=rows[start];
  return before && (!after || at-before.at<=after.at-at) ? before : after;
}
export function baseline(row: Frame) {
  return row.reference?.ready && row.reference.expectedSiValue != null ? row.reference.expectedSiValue / 1_000_000 : null;
}
export function residual(row: Frame) {
  const reference = baseline(row);
  return reference == null || row.reference?.comparisonMpa == null ? null : row.reference.comparisonMpa - reference;
}
export function limit(window: TimeWindow, id: Signal): Bounds {
  const numbers = window.rows.map(row => row.values[id]).filter((v): v is number => v !== null);
  if (!numbers.length) return [0, 1];
  const lower = Math.min(...numbers), upper = Math.max(...numbers);
  const pad = Math.max(.08 * (upper - lower), Math.max(Math.abs(upper), .01) * .005);
  const interval = (upper - lower + 2 * pad) / 4;
  const order = 10 ** Math.floor(Math.log10(interval));
  const step = ([1, 2, 2.5, 5, 10].find(value => value >= interval / order) ?? 10) * order;
  const low = Math.floor((lower - pad) / step) * step;
  const high = Math.ceil((upper + pad) / step) * step;
  return [Number((lower >= 0 ? Math.max(0, low) : low).toPrecision(12)), Number(high.toPrecision(12))];
}
export function duration(frame: Frame, records: Frame[]) {
  let cursor = records.findLastIndex(row => row.at <= frame.at);
  if (cursor < 0 || !frame.operation.detail) return '—';
  while (cursor > 0 && records[cursor - 1].operation.detail === frame.operation.detail) cursor--;
  const seconds = Math.max(0, Math.round((frame.at - records[cursor].at) / 1000));
  return `${cursor === 0 ? '≥ ' : ''}${seconds >= 60 ? `${Math.floor(seconds / 60)} 分 ` : ''}${seconds % 60} 秒`;
}
export function changes(frame: Frame, records: Frame[]) {
  return records.filter((item, index) => item.at <= frame.at && (index === 0 || records[index - 1].operation.detail !== item.operation.detail));
}
export const tone = (op: string) => /钻进/.test(op) ? 'drill' : /起钻|划眼/.test(op) ? 'trip' : /下钻/.test(op) ? 'in' : /循环/.test(op) ? 'circ' : /静止/.test(op) ? 'stop' : 'other';
