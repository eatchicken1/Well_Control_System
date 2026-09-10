import { Clock3, LayoutDashboard, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { MonitoringWellTabs } from '../components/MonitoringWellTabs';
import { VerticalCurveDeck } from '../components/VerticalCurveDeck';
import { WellboreStatusThumbnail } from '../components/WellboreStatusThumbnail';
import { MonitoringEventStream } from '../components/MonitoringEventStream';
import { useWellControl, type BaselineChannelSnapshot } from '../context/WellControlContext';
import { fetchWellboreProfile } from '../api/wellboreProfileApi';
import { normalizeWellboreStructureSections, type WellboreStructureSection } from '../lib/wellboreSimulation';
import { mergeMonitoringEvents, projectAlarmEvents, projectL1ObservationWindows } from '../lib/monitoringEventStream';

function formatMetric(value: number, digits: number) {
  return Number.isFinite(value) ? value.toFixed(digits) : '--';
}

function formatMetricOrPlaceholder(value: number | null, digits: number, active: boolean) {
  if (!active || value === null) return '--';
  return formatMetric(value, digits);
}

type BaselineMetric = 'outlet_flow' | 'total_pit_volume' | 'standpipe_pressure';

const SIGNAL_MATCHERS: Record<BaselineMetric, RegExp> = {
  outlet_flow: /Outlet(?:Increase|Decrease)Residual|outlet[_\s-]?flow|出口流量/i,
  total_pit_volume: /Pit(?:Increase|Decrease)Residual|total[_\s-]?pit|pit[_\s-]?volume|总池体积|池体积/i,
  standpipe_pressure: /Pressure(?:Drop|Rise)Residual|standpipe|spp|立压|立管压力/i,
};

function baselineChannel(channels: BaselineChannelSnapshot[], channel: BaselineMetric) {
  return channels.find((item) => item.channel.toLowerCase() === channel);
}

function baselineToDisplayValue(channel: BaselineMetric, siValue: number, unit: string) {
  if (channel === 'standpipe_pressure') return siValue / 1_000_000;
  if (channel === 'total_pit_volume') return siValue;
  const normalized = unit.trim().toLowerCase().replace(/³/g, '3').replace(/\^/g, '');
  if (normalized === '%') return siValue;
  if (normalized === 'm3/s') return siValue;
  if (normalized === 'm3/h') return siValue * 3_600;
  return siValue * 1_000;
}

function DiagonalBolt({ rising }: { rising: boolean }) {
  return <svg className={`kpi-diagonal-bolt ${rising ? '' : 'is-falling'}`} viewBox="0 0 16 12" aria-hidden="true"><path d="M1 10 5.2 5.8 3.8 5.8 7.8 1.8 13 1.8" /><path d="m10.4 0 2.8 1.8-2.8 1.8" /></svg>;
}

function BaselineDeviation({ value, unit, digits, channel, baseline, activeSignals }: { value: number | null; unit: string; digits: number; channel: BaselineMetric; baseline?: BaselineChannelSnapshot; activeSignals: string[] }) {
  if (value === null || !Number.isFinite(value)) return null;
  const abnormal = activeSignals.some((signal) => SIGNAL_MATCHERS[channel].test(signal));
  const expected = baseline?.expectedSiValue;
  const deviation = expected != null && Number.isFinite(expected) ? value - baselineToDisplayValue(channel, expected, unit) : null;
  if (!abnormal || deviation === null) return <span className="kpi-normal-wave" aria-label="基线范围内正常波动">∿</span>;
  const rising = deviation >= 0;
  const signed = `${rising ? '+' : '−'}${Math.abs(deviation).toFixed(digits)}`;
  return <span className={`kpi-baseline-deviation ${rising ? 'is-positive' : 'is-negative'}`} aria-label={`相对基线${rising ? '升高' : '降低'} ${Math.abs(deviation).toFixed(digits)} ${unit}`}><DiagonalBolt rising={rising} /><span>{signed}</span><small>{unit}</small></span>;
}

function KpiValue({ value, unit, digits, active, channel, baseline, activeSignals }: { value: number | null; unit: string; digits: number; active: boolean; channel: BaselineMetric; baseline?: BaselineChannelSnapshot; activeSignals: string[] }) {
  return <strong><span>{formatMetricOrPlaceholder(value, digits, active)}</span>{active && value !== null && <><span className="kpi-unit">{unit}</span><BaselineDeviation value={value} unit={unit} digits={digits} channel={channel} baseline={baseline} activeSignals={activeSignals} /></>}</strong>;
}

const EVENT_PANEL_WIDTH_KEY = 'wcs-monitoring-event-panel-width';

function getInitialEventPanelWidth() {
  const saved = Number(window.localStorage.getItem(EVENT_PANEL_WIDTH_KEY));
  return Number.isFinite(saved) && saved >= 280 && saved <= 520 ? saved : 340;
}

export default function Monitoring() {
  const navigate = useNavigate();
  const {
    isRunning,
    alerts,
    thresholds,
    wellInfo,
    monitoredWellIds,
    realtimeTabWellIds,
    selectedWellId,
    stopWellMonitoring,
    wells,
    wellRuntimeStates,
    selectedWellView,
    selectedWellManuallyStopped,
    buildRealtimeApiUrl,
  } = useWellControl();
  const [eventPanelWidth, setEventPanelWidth] = useState(getInitialEventPanelWidth);
  // Span anchors keep L1 observation row identity stable while the lane
  // window slides; they also retain recently closed spans as ended rows.
  const l1SpanAnchorsRef = useRef(new Map());
  const [thumbnailSections, setThumbnailSections] = useState<WellboreStructureSection[]>([]);
  const [thumbnailRegisteredDepth, setThumbnailRegisteredDepth] = useState(0);
  const activeWellIds = monitoredWellIds.length > 0
    ? monitoredWellIds
    : realtimeTabWellIds.length > 0
      ? realtimeTabWellIds
      : selectedWellId
        ? [selectedWellId]
        : [];
  const activeWell = wells.find((well) => well.wellId === selectedWellId) || wells.find((well) => well.wellId === activeWellIds[0]) || wellInfo;

  useEffect(() => {
    if (!activeWell?.wellId) {
      setThumbnailSections([]);
      setThumbnailRegisteredDepth(0);
      return undefined;
    }
    const controller = new AbortController();
    setThumbnailSections([]);
    setThumbnailRegisteredDepth(0);
    fetchWellboreProfile(
      buildRealtimeApiUrl(`/wells/${encodeURIComponent(activeWell.wellId)}/wellbore`),
      controller.signal,
    )
      .then((profile) => {
        if (!controller.signal.aborted) {
          setThumbnailSections(normalizeWellboreStructureSections(profile.sections));
          setThumbnailRegisteredDepth(profile.registeredDepthMax || 0);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setThumbnailSections([]);
      });
    return () => controller.abort();
  }, [activeWell?.wellId, buildRealtimeApiUrl]);
  const selectedRuntime = wellRuntimeStates[selectedWellId] || wellRuntimeStates[activeWell?.wellId || ''];
  const viewCurrentData = selectedWellView.currentData;
  const viewBackendDetection = selectedWellView.backendDetection;
  const baselineChannels = viewBackendDetection.baselineSnapshot.channels;
  const viewCycleInfo = selectedWellView.cycleInfo;
  const trackFlowData = selectedWellView.flowHistory;
  const trackPressureData = selectedWellView.pressureHistory;
  const viewHistoryRecords = selectedWellView.historyRecords;
  const viewCurrentSampleTime = selectedWellView.currentSampleTime;
  const hasSamples = trackFlowData.length > 0 || trackPressureData.length > 0 || viewHistoryRecords.length > 0;
  const canStopMonitoring = Boolean(
    selectedWellId && (
      isRunning
      || selectedRuntime?.isRunning
      || selectedRuntime?.status === 'connected'
      || selectedRuntime?.status === 'connecting'
      || selectedRuntime?.status === 'reconnecting'
      || selectedRuntime?.status === 'catchingUp'
    ),
  );
  const stopButtonText = selectedWellManuallyStopped
    ? '监测已停'
    : canStopMonitoring
      ? '停止监测'
      : '无监测可停';
  const stopButtonTitle = selectedWellManuallyStopped
    ? '当前井已停止监测'
    : canStopMonitoring
      ? '停止当前井监测'
      : '当前没有运行中的监测井';
  const stopButtonAriaLabel = selectedWellManuallyStopped
    ? `${activeWell?.wellName || selectedWellId} 已停止监测`
    : canStopMonitoring
      ? `停止 ${activeWell?.wellName || selectedWellId} 监测`
      : '当前没有运行中的监测井';
  const currentWellAlerts = useMemo(
    () => alerts.filter((alert) => !alert.wellId || alert.wellId === selectedWellId),
    [alerts, selectedWellId],
  );
  const monitoringEvents = useMemo(() => mergeMonitoringEvents(
    projectL1ObservationWindows(trackFlowData, l1SpanAnchorsRef.current, selectedWellId),
    projectAlarmEvents(currentWellAlerts),
  ), [currentWellAlerts, trackFlowData]);
  // "Recovering" is about the transport, not the chart window: a connected
  // stream whose samples fell outside the display window is not recovering.
  const isRecovering = !hasSamples && Boolean(
    !selectedWellManuallyStopped && (
    selectedRuntime?.status === 'connecting'
    || selectedRuntime?.status === 'reconnecting'
    || selectedRuntime?.status === 'catchingUp')
  );

  const resizeEventPanel = (delta: number) => {
    setEventPanelWidth((width) => {
      const next = Math.max(280, Math.min(520, width + delta));
      try { window.localStorage.setItem(EVENT_PANEL_WIDTH_KEY, String(next)); } catch { /* session-only fallback */ }
      return next;
    });
  };

  const handleEventPanelResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = eventPanelWidth;
    const handle = event.currentTarget;
    const move = (moveEvent: PointerEvent) => {
      const delta = startX - moveEvent.clientX;
      const next = Math.max(280, Math.min(520, startWidth + delta));
      setEventPanelWidth(next);
      try { window.localStorage.setItem(EVENT_PANEL_WIDTH_KEY, String(next)); } catch { /* session-only fallback */ }
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop, { once: true });
    handle.addEventListener('pointercancel', stop, { once: true });
  };

  return (
    <div className="monitoring-workspace flex h-full min-h-0 flex-col gap-2 overflow-auto lg:overflow-hidden">
      <MonitoringWellTabs
        className="monitoring-tabbar-compact"
        rightSlot={
          <button
            type="button"
            className="ops-button-secondary monitoring-stop-action px-3 py-2 text-xs"
            disabled={!canStopMonitoring}
            title={stopButtonTitle}
            aria-label={stopButtonAriaLabel}
            onClick={() => selectedWellId && stopWellMonitoring(selectedWellId)}
          >
            <Square className="h-4 w-4" />
            {stopButtonText}
          </button>
        }
      />
      {activeWellIds.length === 0 ? (
        <div className="ops-panel ops-empty-state min-h-[420px] flex-1">
          <div>
            <Clock3 className="mx-auto mb-3 h-8 w-8 text-slate-400" />
            <div className="text-sm text-slate-700 dark:text-slate-200">从总览页选择井后开始监测</div>
            <button type="button" className="ops-button-primary mt-3 px-3 py-1.5 text-xs" onClick={() => navigate('/')}>
              去总览选择井
            </button>
          </div>
        </div>
      ) : (
        <div
          className="monitoring-main-grid grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-visible lg:overflow-hidden"
          style={{ '--monitoring-event-width': `${eventPanelWidth}px` } as React.CSSProperties}
        >
          <section className="ops-panel monitoring-primary-panel monitoring-lane-panel flex min-h-0 flex-col overflow-hidden">
            <div className="realtime-kpi-strip monitoring-kpi-strip">
              <div><span>当前井深</span><strong>{formatMetricOrPlaceholder(selectedWellView.latestWellDepth ?? viewCurrentData.wellDepth ?? null, 0, hasSamples)} m</strong></div>
              <div><span>钻头深度</span><strong>{formatMetricOrPlaceholder(viewCurrentData.bitDepth, 0, hasSamples)} m</strong></div>
              <div><span>工况</span><strong>{viewCurrentData.condition || '--'}</strong></div>
              <div><span>出口流量</span><KpiValue value={viewCurrentData.flowOut} unit={viewCurrentData.outletUnit || ''} digits={1} active={hasSamples} channel="outlet_flow" baseline={baselineChannel(baselineChannels, 'outlet_flow')} activeSignals={viewBackendDetection.activeSignals} /></div>
              <div><span>总池体积</span><KpiValue value={viewCurrentData.pitVolume} unit="m³" digits={2} active={hasSamples} channel="total_pit_volume" baseline={baselineChannel(baselineChannels, 'total_pit_volume')} activeSignals={viewBackendDetection.activeSignals} /></div>
              <div><span>立压</span><KpiValue value={viewCurrentData.spp} unit="MPa" digits={2} active={hasSamples} channel="standpipe_pressure" baseline={baselineChannel(baselineChannels, 'standpipe_pressure')} activeSignals={viewBackendDetection.activeSignals} /></div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col p-1.5">
              <div className="min-h-0 flex-1">
                <VerticalCurveDeck
                flowData={trackFlowData}
                pressureData={trackPressureData}
                thresholds={thresholds}
                wellDepth={Math.max(
                  selectedWellView.latestWellDepth ?? viewCurrentData.wellDepth ?? activeWell.depth ?? 0,
                  thumbnailRegisteredDepth,
                )}
                currentDepth={viewCurrentData.bitDepth}
                outletSemantic={viewCurrentData.outletSemantic}
                outletUnit={viewCurrentData.outletUnit}
                isStopped={selectedWellManuallyStopped}
                compact
                fillViewport
                />
              </div>
            </div>
          </section>

          <aside className="monitoring-side-panel monitoring-side-stack min-h-0 min-w-0 gap-2 overflow-hidden">
            <div
              className="monitoring-event-resize-handle"
              role="separator"
              aria-label="调整事件列表宽度"
              aria-orientation="vertical"
              aria-valuemin={280}
              aria-valuemax={520}
              aria-valuenow={eventPanelWidth}
              tabIndex={0}
              title="拖动调整事件列表宽度"
              onPointerDown={handleEventPanelResize}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft') { event.preventDefault(); resizeEventPanel(16); }
                if (event.key === 'ArrowRight') { event.preventDefault(); resizeEventPanel(-16); }
                if (event.key === 'Home') { event.preventDefault(); setEventPanelWidth(280); }
                if (event.key === 'End') { event.preventDefault(); setEventPanelWidth(520); }
              }}
            />
            <div className="monitoring-thumbnail-slot min-h-0 overflow-hidden">
              <WellboreStatusThumbnail
                wellName={activeWell.wellName}
                wellDepth={selectedWellView.latestWellDepth ?? viewCurrentData.wellDepth ?? activeWell.depth}
                bitDepth={selectedWellView.latestBitDepth ?? viewCurrentData.bitDepth}
                formation={selectedWellView.latestFormation || viewCurrentData.formation || activeWell.targetLayer}
                flowIn={viewCurrentData.flowIn}
                flowOut={viewCurrentData.flowOut}
                spm={viewCurrentData.totalSpm}
                casingPressure={viewCurrentData.casingPressure}
                spp={viewCurrentData.spp}
                pitGain={viewCurrentData.pitGain}
                pitVolume={viewCurrentData.pitVolume}
                totalGas={viewCurrentData.totalGas}
                mudWeight={viewCurrentData.mudWeight}
                backendLevel={viewBackendDetection.advisoryLevel}
                eventTitle={viewBackendDetection.eventTitle}
                physicalDescription={viewBackendDetection.physicalDescription}
                activeSignals={viewBackendDetection.activeSignals}
                pumpState={viewCurrentData.pumpState}
                condition={viewCurrentData.condition}
                wellboreSections={thumbnailSections}
                cycleInfo={viewCycleInfo}
                hasSamples={hasSamples}
                isRecovering={isRecovering}
                isStopped={selectedWellManuallyStopped}
              />
            </div>
            <div className="monitoring-stream-slot min-h-0 overflow-hidden">
              <MonitoringEventStream
                items={monitoringEvents}
                wellName={activeWell.wellName}
                wellKey={activeWell.wellId}
              />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
