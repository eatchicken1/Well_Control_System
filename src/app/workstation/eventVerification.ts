import type { EvidenceComparison, WarningEventLatestFrame, WarningEventReviewDetail, WarningEventTrendPoint } from '../api/warningsApi';
import { formatSourceDateTime, formatSourceTime, parseSourceDateMs } from '../lib/sourceTime';
import { inletFlowDisplayUnit, outletParameterText } from '../lib/telemetryContract';
import { signals } from './model';
import { eventState, fieldParameter, isTerminal, recordedLevel } from './eventPresentation';

const measurementFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const finite = (reading: number | null | undefined): reading is number => typeof reading === 'number' && Number.isFinite(reading);

export function evidenceChange(item: EvidenceComparison) {
  if (finite(item.change)) return item.change;
  if (finite(item.referenceValue) && finite(item.observedValue)) return item.observedValue - item.referenceValue;
}

export function evidenceReason(item?: EvidenceComparison) {
  if (!item) return '';
  const channelName = fieldParameter(item.channel);
  const parameter = item.quantity === 'standpipe_plus_aligned_casing' ? '立压与套压组合值'
    : item.quantity === 'legacy_pressure_unspecified' ? '压力观测值'
    : item.channel === 'outlet_flow' && item.unit === '%' ? '出口流量信号'
    : /^operation_pit_/.test(item.channel) ? '总池体积'
    : channelName === '监测参数' ? fieldParameter(item.parameter,item.channel) : channelName;
  const at = item.retained ? formatSourceTime(item.observationTime) : '';
  const label = at ? `${at} 观测，${parameter}` : parameter;
  const withUnit = (value: number, unit: string) => `${measurementFormat.format(value)}${unit ? ' '+unit : ''}`;
  const change = evidenceChange(item);
  const readings = [
    finite(item.referenceValue) ? `参考值 ${withUnit(item.referenceValue,item.unit)}` : '',
    finite(item.observedValue) ? `${item.observedStatistic==='median' ? '观测段代表值' : '观测值'} ${withUnit(item.observedValue,item.unit)}` : '',
  ].filter(Boolean);
  if (change === undefined || change === 0) {
    const direction = fieldParameter(item.parameter,item.channel);
    const note = change === 0 ? `${label}与参考值持平` : at ? `${at} 观测，${direction}` : direction;
    return `${note}${readings.length ? `（${readings.join('，')}）` : ''}。`;
  }
  const amount = Math.abs(change);
  const deltaUnit = item.unit==='%' ? '个百分点' : item.unit;
  const delta = amount<0.005 ? `不足 ${withUnit(0.01,deltaUnit)}` : withUnit(amount,deltaUnit);
  return `${label}比参考值${change>0 ? '高' : '低'} ${delta}${readings.length ? `（${readings.join('，')}）` : ''}。`;
}

export function fieldReason(reason: string | undefined, fallback: string) {
  const value = outletParameterText(reason || '').trim();
  if (/数据缺失|通信中断|telemetry gap/i.test(value)) return '关键测量暂时不可用。';
  if (/等待有效测量/i.test(value)) return '系统在等待新的有效测量。';
  if (/恢复观察|恢复正常|回到正常|recovery/i.test(value)) return fallback;
  if (/surface activity|地面作业|倒罐|混配/i.test(value)) return '期间有地面作业，池量或返出变化需要现场核对。';
  if (/^(立压|立管压力|出口|入口|总池量|池体积|套压|套管压力|全烃|悬重|扭矩|钻压)/.test(value)
    && !/[a-z_]{5,}/i.test(value)) return value.replace(/本工况锚点/g,'本段作业参考值').replace(/窗口前段参考/g,'前段参考值').replace(/观测段中位数/g,'观测段代表值').replace(/压力先兆/g,'较早出现的压力变化');
  return fallback;
}

export function eventHistory(detail: WarningEventReviewDetail) {
  const { event } = detail;
  const points = detail.lifecycle.flatMap(log => {
    const at = parseSourceDateMs(log.sampleTime);
    return at === null ? [] : [{ log, at, level:recordedLevel(log.publicLevel), state:eventState(log.eventState) }];
  }).sort((a,b)=>a.at-b.at || a.log.revisionSequence-b.log.revisionSequence);
  const highest = recordedLevel(event.highestLevel);
  const peak = highest ? points.find(point=>point.level===highest) : undefined;
  const firstFormal = points.find(point=>(point.level ?? 0)>=2);
  const ended = points.findLast(point=>isTerminal(point.state));
  const summaryEvidence = detail.evidenceComparisons || [];
  const savedAt = parseSourceDateMs(detail.descriptionSampleTime);
  const comparisonsAt = (at: number | null, point?: typeof points[number]) => {
    const comparisons = point?.log.evidenceComparisons || [];
    return comparisons.length ? comparisons : at!==null && at===savedAt ? summaryEvidence : [];
  };
  const explain = (comparisons: EvidenceComparison[], point: typeof points[number] | undefined, fallback: string) => {
    const quantified = comparisons.map(evidenceReason);
    const other = (point?.log.abnormalParameters || []).map(item=>fieldParameter(item))
      .filter(item=>!['监测参数','已有异常事件待复核'].includes(item) && !comparisons.some(comparison=>comparison.parameter===item));
    if (!quantified.length && !other.length) return [fieldReason(point?.log.reason,fallback)];
    return [...quantified,...new Set(other.map(item=>`${item}，记录未保存数值对照。`))];
  };
  const startAt = parseSourceDateMs(event.startTime);
  const startRevision = points.find(point=>point.at===startAt && (point.level ?? 0)>0);
  const noComparison = '该时刻的记录缺少具体异常参数和值。';
  const firstEvidence = comparisonsAt(startAt,startRevision);
  const opening = {time:event.startTime,label:startRevision?.level ? `发现异常 · L${startRevision.level}` : '发现异常',
    kind:peak?.at===startAt && highest!==null && highest>=2 ? 'peak' : 'start',
    notes:explain(firstEvidence,startRevision,noComparison),comparisons:firstEvidence};
  const rows = [opening];
  const addAlarm = (point: typeof points[number], label: string, kind: string) => {
    const comparisons = comparisonsAt(point.at,point);
    rows.push({time:point.log.sampleTime,label,kind,notes:explain(comparisons,point,noComparison),comparisons});
  };
  if (firstFormal && firstFormal.at!==startAt && firstFormal!==peak)
    addAlarm(firstFormal, `发出报警 · L${firstFormal.level}`, 'alarm');
  if (peak && peak.at!==startAt)
    addAlarm(peak, `最高等级 · L${highest}`, 'peak');

  const initialChannels = new Set((firstFormal ? comparisonsAt(firstFormal.at,firstFormal) : firstEvidence).map(item=>item.channel));
  const repeated = points.filter((point,index)=>firstFormal && point.at>firstFormal.at && point!==peak
    && (point.level ?? 0)>=2 && (points[index-1]?.level ?? 0)<2);
  const nextAlarm = repeated.find(point=>comparisonsAt(point.at,point).some(item=>!initialChannels.has(item.channel)))
    || repeated.find(point=>comparisonsAt(point.at,point).length) || repeated[0];
  if (nextAlarm) addAlarm(nextAlarm, `再次报警 · L${nextAlarm.level}`, 'alarm');

  const afterStart = points.filter(point=>point.at>(startAt ?? -Infinity));
  const interruption = afterStart.find(point=>point.log.holdCause || point.state==='hold');
  if (interruption) {
    const channels = [...new Set((interruption.log.unavailableChannels || []).map(channel=>fieldParameter(channel)))].filter(name=>name!=='监测参数');
    const cause = interruption.log.holdCause;
    const note = cause==='pump_change' ? '泵况变化，系统暂缓根据新读数判断，继续跟踪本次事件。'
      : cause==='surface_activity' ? '地面作业期间，暂缓根据流量和池量变化判断，继续跟踪本次事件。'
      : cause==='telemetry_gap' ? '录井数据有一段未收到，系统等测点恢复后再判断。'
      : channels.length ? `${channels.join('、')}测量暂不可用，系统暂缓判断。`
      : '系统暂缓判断，记录未注明具体原因。';
    rows.push({time:interruption.log.sampleTime,label:cause==='pump_change' ? '泵况变化，暂缓判断' : '暂缓判断',kind:'interruption',comparisons:[],notes:[note]});
  }
  const downgrade = points.findIndex((point,index)=>point.at>(startAt ?? -Infinity) && point.state==='recovery' && point.level!==null
    && points[index-1]?.level!=null && points[index-1].level!>point.level);
  const recovery = points[downgrade];
  if (recovery) {
    const comparisons = comparisonsAt(recovery.at,recovery);
    rows.push({time:recovery.log.sampleTime,label:`报警回落 · L${points[downgrade-1].level} → L${recovery.level}`,kind:'recovery',comparisons,
      notes:explain(comparisons,recovery,'系统继续观察，记录未注明具体参数的回落幅度。')});
  }
  if (ended || event.endTime) {
    const unresolved = ended?.state === 'closed';
    const closingLevel = ended?.level;
    rows.push({time:event.endTime || ended!.log.sampleTime,label:unresolved ? '结束，待复核' : '事件结束',kind:'end',comparisons:[],
      notes:[unresolved ? '系统结束跟踪，现场仍需核对。' : closingLevel!=null ? `系统结束跟踪，结束时的报警等级为 L${closingLevel}。` : '系统结束本次异常跟踪。']});
  }
  const timeline = rows.flatMap(row=>{
    const at = parseSourceDateMs(row.time);
    return at === null ? [] : [{...row,at}];
  }).sort((a,b)=>a.at-b.at);
  return { timeline, opening, peakTime:peak?.log.sampleTime };
}

type Channel = { key: keyof WarningEventTrendPoint; label: string; unit: string; color: string };

export function reviewChannels(frame?: WarningEventLatestFrame | null): Channel[] {
  return [
    { key:'outletFlow', ...signals.outletRaw, unit:frame?.outletUnit && !/^unknown$/i.test(frame.outletUnit) ? frame.outletUnit : '', color:signals.outletRaw.color[0] },
    { key:'inletFlow', ...signals.inletRaw, unit:inletFlowDisplayUnit(frame?.inletUnit), color:signals.inletRaw.color[0] },
    { key:'pitVolume', ...signals.poolRaw, color:signals.poolRaw.color[0] },
    { key:'standpipePressure', ...signals.spp, color:signals.spp.color[0] },
    { key:'casingPressure', ...signals.cp, color:signals.cp.color[0] },
    { key:'outletDensity', label:'出口钻井液密度', unit:'g/cm³', color:'#936133' },
    { key:'inletDensity', label:'入口钻井液密度', unit:'g/cm³', color:'#16746d' },
    { key:'totalGas', ...signals.gas, unit:'%', color:signals.gas.color[0] },
    { key:'pumpStroke1', label:'1 号泵冲', unit:'spm', color:'#16746d' },
    { key:'pumpStroke2', label:'2 号泵冲', unit:'spm', color:'#3268a1' },
    { key:'pumpStroke3', label:'3 号泵冲', unit:'spm', color:'#87536d' },
    { key:'hookLoad', ...signals.hookLoad, color:signals.hookLoad.color[0] },
    { key:'wob', ...signals.wob, color:signals.wob.color[0] },
    { key:'rotaryRpm', ...signals.rotaryRpm, color:signals.rotaryRpm.color[0] },
    { key:'torque', ...signals.torque, color:signals.torque.color[0] },
    { key:'comparedPressureMpa', label:'立压＋套压组合量（检测记录）', unit:'MPa', color:'#68478d' },
  ];
}

export function primaryChannels(evidence: EvidenceComparison | undefined, eventText: string): Channel['key'][] {
  if (evidence?.quantity === 'standpipe_plus_aligned_casing') return ['comparedPressureMpa','standpipePressure','casingPressure'];
  const text = [evidence?.channel,evidence?.quantity,evidence?.parameter,eventText].filter(Boolean).join(' ').toLowerCase();
  if (/post_stop_return|停泵后出口/.test(text)) return ['outletFlow','inletFlow','pumpStroke1','pumpStroke2','pumpStroke3'];
  if (/outlet_density|出口.*密度/.test(text)) return ['outletDensity','inletDensity'];
  if (/inlet_density|入口.*密度/.test(text)) return ['inletDensity','outletDensity'];
  if (/casing_pressure|套[管压]/.test(text)) return ['casingPressure','standpipePressure'];
  if (/standpipe_pressure|立[管压]/.test(text)) return ['standpipePressure','casingPressure'];
  if (/pit|池/.test(text)) return ['pitVolume','outletFlow'];
  if (/gas|全烃|气测/.test(text)) return ['totalGas','outletFlow'];
  if (/inlet_flow|入口流量/.test(text)) return ['inletFlow','outletFlow'];
  if (/outlet|出口/.test(text)) return ['outletFlow','inletFlow'];
  if (/torque|扭矩/.test(text)) return ['torque','rotaryRpm'];
  if (/hook_load|悬重/.test(text)) return ['hookLoad','wob'];
  if (/wob|钻压/.test(text)) return ['wob','hookLoad'];
  if (/rotary|转速/.test(text)) return ['rotaryRpm','torque'];
  return ['outletFlow','inletFlow','pitVolume','standpipePressure'];
}

export function traceTime(value?: string | null) {
  const time = formatSourceDateTime(value);
  const fraction = value?.match(/\d{2}:\d{2}:\d{2}(\.\d+)/)?.[1]?.replace(/0+$/, '');
  return time ? time + (fraction && fraction.length > 1 ? fraction : '') : '—';
}

export function closestSourcePoint(points: WarningEventTrendPoint[], at: number) {
  let closest = -1;
  let distance = Infinity;
  points.forEach((point, index) => {
    const time = parseSourceDateMs(point.sampleTime);
    if (time === null) return;
    const offset = Math.abs(at - time);
    if (offset < distance) { closest = index; distance = offset; }
  });
  return closest;
}
