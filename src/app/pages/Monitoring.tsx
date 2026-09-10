import { Clock3, LayoutDashboard, Square } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { MonitoringWellTabs } from '../components/MonitoringWellTabs';
import { VerticalCurveDeck } from '../components/VerticalCurveDeck';
import { MonitoringEventStream } from '../components/MonitoringEventStream';
import { useWellControl } from '../context/WellControlContext';
import { mergeMonitoringEvents, projectAlarmEvents, projectL1ObservationWindows } from '../lib/monitoringEventStream';

const EVENT_PANEL_WIDTH_KEY = 'wcs-monitoring-event-panel-width';

function getInitialEventPanelWidth() {
  const saved = Number(window.localStorage.getItem(EVENT_PANEL_WIDTH_KEY));
  return Number.isFinite(saved) && saved >= 220 && saved <= 420 ? saved : 250;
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
  } = useWellControl();
  const [eventPanelWidth, setEventPanelWidth] = useState(getInitialEventPanelWidth);
  // Span anchors keep L1 observation row identity stable while the lane
  // window slides; they also retain recently closed spans as ended rows.
  const l1SpanAnchorsRef = useRef(new Map());
  const activeWellIds = monitoredWellIds.length > 0
    ? monitoredWellIds
    : realtimeTabWellIds.length > 0
      ? realtimeTabWellIds
      : selectedWellId
        ? [selectedWellId]
        : [];
  const activeWell = wells.find((well) => well.wellId === selectedWellId) || wells.find((well) => well.wellId === activeWellIds[0]) || wellInfo;

  const selectedRuntime = wellRuntimeStates[selectedWellId] || wellRuntimeStates[activeWell?.wellId || ''];
  const viewCurrentData = selectedWellView.currentData;
  const viewBackendDetection = selectedWellView.backendDetection;
  const trackFlowData = selectedWellView.flowHistory;
  const trackPressureData = selectedWellView.pressureHistory;
  const viewHistoryRecords = selectedWellView.historyRecords;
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
  const resizeEventPanel = (delta: number) => {
    setEventPanelWidth((width) => {
      const next = Math.max(220, Math.min(420, width + delta));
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
      const next = Math.max(220, Math.min(420, startWidth + delta));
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
    <div className="monitoring-workspace precision-monitoring-workspace flex h-full min-h-0 flex-col overflow-auto lg:overflow-hidden">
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
          className="monitoring-main-grid precision-monitoring-grid grid min-h-0 flex-1 grid-cols-1 overflow-visible lg:overflow-hidden"
          style={{ '--monitoring-event-width': `${eventPanelWidth}px` } as React.CSSProperties}
        >
          <section className="ops-panel monitoring-primary-panel monitoring-lane-panel flex min-h-0 flex-col overflow-hidden">
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1">
                <VerticalCurveDeck
                flowData={trackFlowData}
                pressureData={trackPressureData}
                thresholds={thresholds}
                wellDepth={Math.max(
                  selectedWellView.latestWellDepth ?? viewCurrentData.wellDepth ?? activeWell.depth ?? 0,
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
              aria-valuemin={220}
              aria-valuemax={420}
              aria-valuenow={eventPanelWidth}
              tabIndex={0}
              title="拖动调整事件列表宽度"
              onPointerDown={handleEventPanelResize}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft') { event.preventDefault(); resizeEventPanel(16); }
                if (event.key === 'ArrowRight') { event.preventDefault(); resizeEventPanel(-16); }
                if (event.key === 'Home') { event.preventDefault(); setEventPanelWidth(220); }
                if (event.key === 'End') { event.preventDefault(); setEventPanelWidth(420); }
              }}
            />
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
