import type { Alert, SelectedWellViewState } from '../context/WellControlContext';
import type { EvidenceComparison, WarningEventReviewDetail } from '../api/warningsApi';
import type { WellboreProfile } from '../api/wellboreProfileApi';
import { sourceAt, type EventRecord, type Evidence, type Frame, type Signal } from './model';
import type { WellSectionProfile } from './wellProfile';
import { readHydraulicPressureLoss } from '../lib/hydraulicPressureLoss';
import { outletParameterText } from '../lib/telemetryContract';

const number = (value?: number | null) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const status: Record<string, string> = {
  normal:'当前无告警', resolved:'当前无告警', recovery:'恢复观察', watch:'异常观察', open:'告警待复核', hold:'事件待复核',
};
const timeOf = (at: number) => new Date(at).toISOString().slice(0,-1);

function comparisons(items?: EvidenceComparison[]): Evidence[] {
  return (items ?? []).filter((item): item is Evidence =>
    number(item.change) != null && number(item.referenceValue) != null && number(item.observedValue) != null &&
    Number.isFinite(sourceAt(item.observationTime))).map(item=>({...item,parameter:outletParameterText(item.parameter)}));
}

export function streamFrames(view: SelectedWellViewState, detail: WarningEventReviewDetail | null): Frame[] {
  const flow = new Map(view.flowHistory.filter(row => Number.isFinite(row.timestampMs)).map(row => [row.timestampMs!, row]));
  const pressure = new Map(view.pressureHistory.filter(row => Number.isFinite(row.timestampMs)).map(row => [row.timestampMs!, row]));
  const history = new Map(view.historyRecords.map(row => [sourceAt(row.date && row.time.length <= 12 ? row.date+'T'+row.time : row.time),row]));
  const atLatest = sourceAt(view.currentSampleTime);
  const observations = comparisons(detail?.evidenceComparisons);
  return [...new Set([...flow.keys(), ...pressure.keys()])].sort((a,b)=>a-b).map((at,row) => {
    const f = flow.get(at), p = pressure.get(at), h = history.get(at);
    const latest = at === atLatest ? view.currentData : undefined;
    const detection = latest ? view.backendDetection : undefined;
    const channel = p?.standpipeReference ?? detection?.baselineSnapshot.channels.find(item => item.channel === 'standpipe_pressure');
    const eventId = f?.eventId ?? p?.eventId ?? detection?.eventId ?? '';
    const available = f?.advisoryAvailable ?? p?.advisoryAvailable ?? h?.advisoryAvailable ?? detection?.advisoryAvailable;
    const level = available ? f?.backendLevel ?? p?.backendLevel ?? h?.backendLevel ?? detection?.advisoryLevel ?? null : null;
    const label = f?.eventState || detection?.eventState || '';
    const matchesReview = eventId && eventId === detail?.event.eventId;
    const availableEvidence = comparisons(p?.analysisEvidence?.comparisons).filter(item => sourceAt(item.observationTime) <= at);
    return {
      at, row, time: timeOf(at), level, eventId, eventState: label,
      values: {
        spp:number(p?.spp), cp:number(p?.casingPressure), inletRaw:number(f?.flowIn), outletRaw:number(f?.flowOut),
        poolRaw:number(f?.pitVolume), gas:number(f?.totalGas), wob:number(f?.wob), hookLoad:number(f?.hookLoad),
        rotaryRpm:number(f?.rpm), torque:number(f?.torque), bitDepth:number(f?.bitDepth), wellDepth:number(f?.wellDepth),
      },
      operation: {
        detail:f?.operationDetail || latest?.operationDetail || latest?.condition || '',
        categoryLabel:f?.operationCategory || latest?.operationCategory || '',
        recognitionAvailable:(f?.operationRecognitionAvailable ?? latest?.operationRecognitionAvailable) === true,
        recognitionSource:f?.operationRecognitionSource || latest?.operationRecognitionSource || '',
        pumpState:f?.pumpState || latest?.pumpState || h?.pumpState || '', mechanicalTransient:false,
      },
      reference: channel?.ready && channel.quantity === 'standpipe_pressure' && channel.expectedSiValue != null
        ? { ready:true, expectedSiValue:channel.expectedSiValue, comparisonMpa:number(channel.currentSiValue == null ? null : channel.currentSiValue / 1_000_000) } : undefined,
      hydraulicPressureLoss: readHydraulicPressureLoss(p?.hydraulicPressureLoss),
      event: {
        status:level == null ? '风险未知' : status[label.toLowerCase()] || (level === 0 ? '当前无告警' : outletParameterText(f?.eventTitle || p?.eventTitle || '告警待复核')),
        primaryParameter:outletParameterText(detection?.primaryParameter || availableEvidence.find(item=>item.retained)?.parameter || ''),
        suggestedAction:p?.analysisEvidence?.suggestedAction ?? '',
        comparisons:availableEvidence.length ? availableEvidence : matchesReview ? observations.filter(item => sourceAt(item.observationTime) <= at) : [],
      },
      alternatives:[],
    };
  });
}

export function reviewFrames(detail: WarningEventReviewDetail, id: string): Frame[] {
  const latest = detail.latestFrame;
  const marks = comparisons(detail.evidenceComparisons);
  const lifecycle = [...detail.lifecycle].sort((a,b)=>sourceAt(a.sampleTime)-sourceAt(b.sampleTime));
  const trend = detail.trend?.length ? detail.trend : latest ? [latest] : [];
  return trend.flatMap((point,row) => {
    const at = sourceAt(point.sampleTime);
    if (!Number.isFinite(at)) return [];
    const node = lifecycle.findLast(item => sourceAt(item.sampleTime) <= at);
    const inEvent = at >= sourceAt(detail.event.startTime) && (!detail.event.endTime || at <= sourceAt(detail.event.endTime));
    const isLatest = at === sourceAt(latest?.sampleTime);
    const level = isLatest ? latest!.publicLevel : inEvent ? node?.publicLevel ?? null : null;
    const eventState = inEvent ? node?.eventState || (isLatest ? latest?.eventState || '' : '') : '';
    const mechanical = point as import('../api/warningsApi').WarningEventTrendPoint;
    return [{
      at, row, time:timeOf(at), level, eventId:inEvent ? id : '', eventState,
      values:{
        spp:number(point.standpipePressure), cp:number(point.casingPressure), inletRaw:number(point.inletFlow), outletRaw:number(point.outletFlow),
        poolRaw:number(point.pitVolume), gas:number(mechanical.totalGas), wob:number(mechanical.wob), hookLoad:number(mechanical.hookLoad),
        rotaryRpm:number(mechanical.rotaryRpm), torque:number(mechanical.torque), bitDepth:isLatest ? number(latest?.bitDepth) : null,
        wellDepth:isLatest ? number(latest?.wellDepth) : null,
      },
      operation:{detail:'',categoryLabel:'',recognitionAvailable:false,recognitionSource:'',pumpState:'',mechanicalTransient:false},
      hydraulicPressureLoss: readHydraulicPressureLoss(point.hydraulicPressureLoss
        ?? (isLatest && point.frameId === latest?.frameId ? latest?.hydraulicPressureLoss : undefined)),
      event:{
        status:status[eventState.toLowerCase()] || (level == null ? '风险未知' : level === 0 ? '当前无告警' : '告警待复核'),
        primaryParameter:inEvent ? outletParameterText(detail.event.primaryParameter || '') : '', suggestedAction:'',
        comparisons:inEvent ? marks.filter(item => sourceAt(item.observationTime) <= at) : [],
      },
      alternatives:[],
    }];
  }).sort((a,b)=>a.at-b.at);
}

export function monitoringEvents(alerts: Alert[], records: Frame[]): EventRecord[] {
  const items = new Map<string, EventRecord>();
  for (const alert of alerts) {
    const id = alert.backendEventId;
    const start = alert.startTime || (alert.date && alert.time ? alert.date+'T'+alert.time : '');
    if (!id || !Number.isFinite(sourceAt(start))) continue;
    const peakLevel = alert.peakBackendLevel ?? alert.backendLevel;
    const peak = records.find(row => row.eventId === id && row.level === peakLevel);
    items.set(id,{id,start,peakTime:peak?.time || start,peakTimeKnown:!!peak,peakLevel,
      resolvedAt:alert.endTime,name:outletParameterText(alert.title || alert.primaryParameter || '监测事件'),
      acknowledged:alert.acknowledged,reviewId:alert.warningId || ('persisted' in alert && alert.persisted===true) ? id : undefined});
  }
  for (const row of records) {
    if (!row.eventId || row.level == null || row.level === 0) continue;
    const event = items.get(row.eventId);
    if (!event) items.set(row.eventId,{id:row.eventId,start:row.time,peakTime:row.time,peakTimeKnown:true,
      peakLevel:row.level,name:row.event.primaryParameter || row.event.status,acknowledged:false});
    else if (row.level > event.peakLevel) items.set(row.eventId,{...event,peakTime:row.time,peakTimeKnown:true,peakLevel:row.level});
  }
  return [...items.values()].sort((a,b)=>sourceAt(b.start)-sourceAt(a.start));
}

export function sectionProfile(profile: WellboreProfile | null, depth: number | null): WellSectionProfile | undefined {
  if (!profile || depth == null) return undefined;
  const sections = profile.sections.filter(row => row.bottomDepthM != null && row.bottomDepthM > 0)
    .sort((a,b)=>a.bottomDepthM!-b.bottomDepthM!);
  return {
    casings: sections.filter(row => row.casingName && row.bottomDepthM! <= depth)
      .map(row => ({name:row.casingName,shoe:row.bottomDepthM!})),
    openHoleMm: sections.find(row=>row.bottomDepthM! > depth)?.holeSizeMm,
  };
}

export const isSignal = (value: string, signals: Record<Signal, unknown>): value is Signal => Object.hasOwn(signals,value);
