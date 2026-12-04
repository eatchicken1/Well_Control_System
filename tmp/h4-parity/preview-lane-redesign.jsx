// Diagnostic fixture only. Data is exported by the real C# engine and API mapper.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {App} from '../../precision-white/prototype/src/App.jsx';
import '../../precision-white/prototype/src/styles.css';
import {parseSourceDateMs} from '../../src/app/lib/sourceTime.ts';
import {projectHistoryReplayAlerts} from '../../precision-white/prototype/src/eventSelection.js';
const bundle = await (await fetch('./frontend-at-record.json')).json();
const {frames, projection, sessionCode, wellId} = bundle;
const flow = frames.map(f => ({time:f.sampleTime,timestampMs:parseSourceDateMs(f.sampleTime),flowIn:f.inletRaw,
  flowOut:f.outletRaw,pitVolume:f.poolRaw,totalGas:f.gas,totalSpm:f.totalSpm,wellDepth:f.wellDepth,
  bitDepth:f.bitDepth,hookLoad:f.hookLoad,wob:f.wob,rpm:f.rotaryRpm,torque:f.torque,
  backendLevel:f.warning.level,eventId:f.eventId}));
const pressure = frames.map(f => ({time:f.sampleTime,timestampMs:parseSourceDateMs(f.sampleTime),
  spp:f.spp,casingPressure:f.cp,backendLevel:f.warning.level,eventId:f.eventId}));
const tail = frames.at(-1);
const currentData = {...flow.at(-1),...pressure.at(-1),outletUnit:tail.outletUnit,outletSemantic:tail.outletSemantic,totalGasUnit:'原始值',
  operationCategory:tail.operation?.categoryLabel,operationDetail:tail.operation?.detail,condition:tail.operation?.categoryLabel};
const well = {wellId,wellName:wellId,depthMaxM:tail.wellDepth,startTime:frames[0].sampleTime,endTime:tail.sampleTime};
const lifecycleNodes = projection.lifecycleEvents;
const alerts = projectHistoryReplayAlerts({sessionCode,wellId,wellName:wellId,eventSpans:projection.eventSpans,
  lifecycleNodes,observedAt:tail.sampleTime});
const state = {sessionCode,monitoringMode:'historyReplay',backendLevel:tail.warning.level,status:'connected',
  isRunning:false,backendRuntimeStatus:'Paused',pausedSampleTime:tail.sampleTime,selectedReplayStartTime:frames[0].sampleTime,
  startedSampleTime:frames[0].sampleTime,replaySpeed:1};
const view = {currentData,currentSampleTime:tail.sampleTime,flowHistory:flow,pressureHistory:pressure,
  backendDetection:{baselineSnapshot:{channels:[]}},historyRecords:[],cycleInfo:{}};
const runtime = {selectedWellId:wellId,wellInfo:well,wells:[well],currentData,selectedWellView:view,
  flowHistory:flow,pressureHistory:pressure,currentSampleTime:tail.sampleTime,historyRecords:[],
  historyRuntimeStates:{[wellId]:state},wellRuntimeStates:{[wellId]:{...state,monitoringMode:'realtime'}},
  eventSpans:projection.eventSpans,lifecycleNodes,eventProjectionState:{status:'connected'},
  alerts,persistedEventAlerts:alerts,persistedEventState:{status:'connected',hasMore:false,total:2},
  selectedStartTime:frames[0].sampleTime,monitoredWellIds:[wellId],timeBounds:{},
  loadWarningEventDetail:async id => {
    const span = projection.eventSpans.find(s=>s.eventId===id);
    const own = frames.filter(f=>f.eventId===id);
    if(!span) return null;
    return {ok:true,event:{...span,eventId:id,sessionCode,wellKey:wellId,wellName:wellId,
      incidentState:span.status,status:span.endTime?'ended':'active',isAcknowledged:false,activeSignals:span.abnormalParameters},
      latestFrame:{sampleTime:own.at(-1)?.sampleTime,pitVolume:own.at(-1)?.poolRaw,outletFlow:own.at(-1)?.outletRaw,outletUnit:tail.outletUnit,
        wellDepth:own.at(-1)?.wellDepth,bitDepth:own.at(-1)?.bitDepth,standpipePressure:own.at(-1)?.spp,
        casingPressure:own.at(-1)?.cp,outletDensity:own.at(-1)?.outletDensity},
      trend:own.map(f=>({sampleTime:f.sampleTime,pitVolume:f.poolRaw,outletFlow:f.outletRaw,
        standpipePressure:f.spp,casingPressure:f.cp,totalGas:f.gas,inletFlow:f.inletRaw})),
      lifecycle:lifecycleNodes.filter(n=>n.eventId===id).map(n=>({...n,sampleTime:n.timestamp})),acknowledgements:[]};
  },
};
createRoot(document.getElementById('root')).render(<App runtime={runtime} initialPage="history"/>);
