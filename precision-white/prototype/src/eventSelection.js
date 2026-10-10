function eventIdentifiers(event) {
  const alert = event?.[7];
  if (!alert) return [];
  return [alert.id, alert.warningId, alert.backendEventId, alert.code]
    .filter((value) => value !== undefined && value !== null && String(value).trim() !== "")
    .map(String);
}

export function eventMatchesSelection(event, selectedEventId) {
  if (!event || selectedEventId === undefined || selectedEventId === null) return false;
  const selected = String(selectedEventId);
  return eventIdentifiers(event).some((candidate) => candidate === selected);
}

/** Formal warning rows retain their highest reached level after recovery. */
export function formalEventLevel(alert) {
  const current = Number(alert?.currentBackendLevel ?? alert?.backendLevel ?? 0);
  const peak = Number(alert?.peakBackendLevel ?? current);
  return Math.max(Number.isFinite(current) ? current : 0, Number.isFinite(peak) ? peak : 0);
}

const TREND_DEFINITIONS = [
  { key: "pitVolume", groupName: "池体积", groupSub: "PIT VOLUME", label: "总池体积", unit: "m³", color: "#07828d", terms: /池体积|池量|pit|volume/i },
  // "出口" alone used to select this channel, so a 出口钻井液密度 event drew a
  // flat outlet-flow line instead of the density channel it actually flagged.
  { key: "outletFlow", groupName: "流量", groupSub: "FLOW", label: "出口流量", unit: "%", color: "#8053b2", dash: true, terms: /出口流量|返出|返流|outlet\s*flow|return\s*flow/i },
  { key: "outletDensity", groupName: "密度", groupSub: "MUD DENSITY", label: "出口钻井液密度", unit: "g/cm³", color: "#b45309", terms: /出口钻井液密度|钻井液密度|出口密度|density/i },
  { key: "inletDensity", groupName: "密度", groupSub: "MUD DENSITY", label: "入口钻井液密度", unit: "g/cm³", color: "#0891b2", dash: true, terms: /入口钻井液密度|入口密度/i },
  { key: "inletFlow", groupName: "流量", groupSub: "FLOW", label: "入口流量", unit: "L/s", color: "#195bd7", terms: /入口流量|泵入|inlet/i },
  { key: "standpipePressure", groupName: "压力", groupSub: "PRESSURE", label: "立管压力", unit: "MPa", color: "#19324f", terms: /立压|立管|standpipe|spp/i },
  { key: "casingPressure", groupName: "压力", groupSub: "PRESSURE", label: "套管压力", unit: "MPa", color: "#8053b2", dash: true, terms: /套压|套管|casing/i },
  { key: "wob", groupName: "钻进载荷", groupSub: "DRILLING LOAD", label: "钻压", unit: "kN", color: "#295c91", terms: /钻压|weight on bit|\bwob\b/i },
  { key: "hookLoad", groupName: "钻进载荷", groupSub: "DRILLING LOAD", label: "悬重", unit: "kN", color: "#8053b2", dash: true, terms: /悬重|大钩|hook load|hook_load/i },
  { key: "rotaryRpm", groupName: "旋转参数", groupSub: "ROTARY", label: "转速", unit: "r/min", color: "#295c91", terms: /转速|rotary|\brpm\b/i },
  { key: "torque", groupName: "旋转参数", groupSub: "ROTARY", label: "扭矩", unit: "kN·m", color: "#8053b2", dash: true, terms: /扭矩|torque/i },
  { key: "totalGas", groupName: "气测", groupSub: "GAS", label: "全烃", unit: "%", color: "#ab6716", terms: /全烃|气测|total gas|gas|\bc1\b/i },
];

export function selectEventTrendDefinitions(alert) {
  const evidence = [
    alert?.primaryParameter,
    alert?.primarySignal,
    ...(Array.isArray(alert?.abnormalParameters) ? alert.abnormalParameters : []),
    ...(Array.isArray(alert?.activeSignals) ? alert.activeSignals : []),
    alert?.title,
    alert?.description,
  ].filter(Boolean).join(" ");
  return TREND_DEFINITIONS.filter((definition) => definition.terms.test(evidence));
}

export function eventStagesInWindow(nodes, eventId, windowStart, windowEnd) {
  const start = Date.parse(String(windowStart || "").replace(" ", "T"));
  const end = Date.parse(String(windowEnd || "").replace(" ", "T"));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  return (nodes || []).filter((node) => {
    const nodeId = String(node?.eventId || "");
    if (eventId && nodeId !== String(eventId)) return false;
    const timestamp = Date.parse(String(node?.timestamp || "").replace(" ", "T"));
    return Number.isFinite(timestamp) && timestamp >= start && timestamp <= end;
  });
}

const TERMINAL_EVENT_STATES = new Set([
  "resolved",
  "ended",
  "closed",
  "closedunresolved",
  "closed_unresolved",
]);

function eventLevel(value) {
  const level = Number(value);
  return Number.isFinite(level) ? Math.max(0, Math.min(4, Math.round(level))) : 0;
}

function firstReasonClause(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.split(/[；;。！!]/).map((item) => item.trim()).find(Boolean) || "";
}

/**
 * Convert the backend's session-scoped replay projection into UI alerts.
 * Event ids are canonical (`<sessionCode>:candidate-<n>`), so the prefix check also
 * prevents a one-render stale projection from leaking in while sessions swap.
 */
export function projectHistoryReplayAlerts({
  sessionCode,
  wellId,
  wellName,
  eventSpans = [],
  lifecycleNodes = [],
} = {}) {
  const session = String(sessionCode || "").trim();
  if (!session) return [];
  const eventPrefix = `${session}:candidate-`;

  return (eventSpans || [])
    .filter((span) => {
      const eventId = String(span?.eventId || "");
      return eventId.startsWith(eventPrefix) && eventLevel(span?.highestLevel) >= 2;
    })
    .map((span) => {
      const eventId = String(span.eventId);
      const nodes = (lifecycleNodes || [])
        .filter((node) => String(node?.eventId || "") === eventId)
        .sort((left, right) => String(left?.timestamp || "").localeCompare(String(right?.timestamp || "")));
      const evidenceNode = [...nodes].reverse().find((node) => eventLevel(node?.publicLevel) >= 2 && node?.reason)
        || [...nodes].reverse().find((node) => node?.reason);
      const currentLevel = eventLevel(span.currentLevel);
      const peakLevel = eventLevel(span.highestLevel);
      const state = String(span.lifecycleStatus || "active");
      const normalizedState = state.trim().toLowerCase();
      const startTime = String(span.startTime || "");
      // A lifecycle node is not an end time. Only the durable span end closes
      // an event; using the last transition here fabricated durations.
      const endTime = String(span.endTime || "");
      const description = String(evidenceNode?.reason || span.resolution || "").trim();
      const parameter = firstReasonClause(description);
      const title = parameter || `L${peakLevel} 异常事件`;

      return {
        id: eventId,
        wellId,
        wellName: wellName || wellId || "当前井",
        sessionCode: session,
        time: startTime,
        date: startTime,
        lastTime: endTime,
        lastDate: endTime,
        level: currentLevel >= 4 ? "critical" : "warning",
        title,
        description: description || String(span.resolution || "后端回放异常事件"),
        primaryParameter: parameter,
        message: title,
        acknowledged: false,
        ackStatus: "history_replay",
        code: eventId,
        backendEventId: eventId,
        currentBackendLevel: currentLevel,
        backendLevel: currentLevel,
        peakBackendLevel: peakLevel,
        formalEvalLevel: peakLevel,
        peakFormalEvalLevel: peakLevel,
        activeSignals: parameter ? [parameter] : [],
        eventState: TERMINAL_EVENT_STATES.has(normalizedState) || Boolean(endTime) ? "ended" : state,
        lifecycleStatus: TERMINAL_EVENT_STATES.has(normalizedState) || Boolean(endTime) ? "ended" : state,
        endTime: endTime || undefined,
        count: Number(span.sampleCount) || 1,
        historyReplay: true,
      };
    })
    .sort((left, right) => String(right.date || "").localeCompare(String(left.date || "")));
}

function eventBelongsToWell(event, selectedWellId, selectedWellName) {
  if (!event || !selectedWellId) return false;
  const alertWellId = event?.[7]?.wellId;
  if (alertWellId != null && String(alertWellId) === String(selectedWellId)) return true;
  return !alertWellId && selectedWellName && event?.[1] === selectedWellName;
}

/**
 * Resolve the record shown in the event workspace without ever changing the
 * identity chosen by the operator. A polling gap may make the live row
 * temporarily disappear; in that case the click-time snapshot is safer than
 * silently replacing it with another well's event.
 */
export function resolveRuntimeEvent(
  events,
  selectedEventId,
  selectedEventSnapshot,
  selectedWellId,
  selectedWellName,
) {
  if (selectedEventId !== undefined && selectedEventId !== null) {
    return events.find((event) => eventMatchesSelection(event, selectedEventId))
      || (eventMatchesSelection(selectedEventSnapshot, selectedEventId) ? selectedEventSnapshot : null);
  }

  return events.find((event) => eventBelongsToWell(event, selectedWellId, selectedWellName)) || null;
}
