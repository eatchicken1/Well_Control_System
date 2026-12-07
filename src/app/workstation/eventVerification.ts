import type { EvidenceComparison, WarningEventLatestFrame, WarningEventTrendPoint } from '../api/warningsApi';
import { formatSourceDateTime, parseSourceDateMs } from '../lib/sourceTime';
import { inletFlowDisplayUnit } from '../lib/telemetryContract';
import { signals } from './model';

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
