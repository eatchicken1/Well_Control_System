import { sourceAt, evidenceChannels, format, signed, type Evidence, type EventRecord, type Frame } from './model';

export function observationsAt(frame: Frame, event?: EventRecord) {
  if (event && event.id !== frame.eventId) return [];
  return frame.event.comparisons.filter(item => Number.isFinite(sourceAt(item.observationTime)) && sourceAt(item.observationTime) <= frame.at);
}

export function poolRate(frame: Frame, records: Frame[]) {
  const target = frame.at - 60_000;
  if (target < records[0].at) return null;
  const first = records.findLast(item => item.at <= target);
  if (!first || target - first.at > 15_000) return null;
  const window = records.filter(item => item.at >= first.at && item.at <= frame.at);
  if (first.values.poolRaw == null || frame.values.poolRaw == null ||
    window.some((item, index) => item.values.poolRaw == null || (index > 0 && item.at - window[index - 1].at > 30_000))) return null;
  return {
    value: (frame.values.poolRaw - first.values.poolRaw) * 60_000 / (frame.at - first.at),
    seconds: Math.round((frame.at - first.at) / 1000),
    crossedOperations: window.some(item => item.operation.detail !== frame.operation.detail),
  };
}

export function interpretations(frame: Frame, comparisons: Evidence[]) {
  const pit = comparisons.find(item => evidenceChannels[item.channel] === 'poolRaw' && item.change > 0);
  const pressure = comparisons.find(item => item.channel === 'standpipe_pressure' && item.change < 0);
  const pumpTransient = frame.operation.pumpState === 'Transition';
  const movement = frame.operation.mechanicalTransient;
  const sourceAllowsBias = frame.alternatives.some(item => item.includes('偏置'));
  return [
    { id:'influx', name:'地层侵入', level:pit ? '迹象相符' : '证据不足',
      support:pit ? `池量对照 ${signed(pit.change)} ${pit.unit}` : '无可引用的池量增量证据',
      against:'暂无直接反证', missing:'真实返出流量及补液记录' },
    { id:'washout', name:'钻具刺漏', level:pressure ? '待核对' : '证据不足',
      support:pressure ? `立压窗口差 ${signed(pressure.change)} MPa` : '无对应的立压下降证据',
      against:pit ? '池量增加仍需单独解释' : '暂无直接反证', missing:'同泵况复测及钻具检查' },
    { id:'pump', name:'泵效异常', level:pumpTransient ? '待核对' : '证据不足',
      support:pumpTransient ? '源工况标记为泵过渡' : '源帧无泵过渡标记',
      against:'暂无直接反证', missing:'泵冲、理论排量与实测排量对照' },
    { id:'operation', name:'操作扰动', level:movement ? '有工况背景' : '证据不足',
      support:movement ? `${frame.operation.detail} · 机械瞬态` : '源帧无机械瞬态标记',
      against:pit ? '池量增加仍需核对' : '暂无直接反证', missing:'现场操作、补液及池间转移记录' },
    { id:'sensor', name:'测量偏差', level:'待排除',
      support:sourceAllowsBias ? '源系统列出传感器或语义偏差' : '暂无校验异常记录',
      against:'暂无直接反证', missing:'时间对齐、标定和独立计量复核' },
  ];
}

export function pairText(item: Evidence) {
  return `${format(item.referenceValue)} → ${format(item.observedValue)} ${item.unit}`;
}
