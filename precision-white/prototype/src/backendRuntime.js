// 后端实时运行时：为设计原型提供与主应用 runtime 契约一致的真数据。
// 数据全部来自后端 REST / SSE 接口，不再使用 wellData.js 的演示数值。
import { toSourceDateTimeOffset, shiftSourceTimestamp } from '../../../src/app/lib/sourceTime.ts';
const TOKEN_KEY = "wcs-proto-token";
const USER_KEY = "wcs-proto-user";
const SELECTED_KEY = "wcs-proto-selected-well";
const WINDOW_LIMIT = 360;
const STREAM_RATE_MS = 1000;
const SUMMARY_INTERVAL_MS = 45000;
const ALERTS_INTERVAL_MS = 20000;
const PROFILE_INTERVAL_MS = 90000;

export function createModeChannel() {
  return {
    rows: [],
    cursor: { sampleTime: "", sourceRowNo: null },
    controller: null,
    wellId: "",
    sessionCode: "",
    paused: false,
    retry: 0,
    pendingFrames: [],
    flushTimer: null,
    eventSpans: [],
    lifecycleNodes: [],
    status: "idle",
    generation: 0,
  };
}

export function createModeChannels() {
  return {
    realtime: createModeChannel(),
    historyReplay: createModeChannel(),
  };
}

export function applyEventProjection(channel, projection) {
  if (!channel) return { eventSpans: [], lifecycleNodes: [] };
  const eventSpans = Array.isArray(projection?.eventSpans)
    ? projection.eventSpans
    : Array.isArray(projection?.event_spans) ? projection.event_spans : [];
  const lifecycleNodes = Array.isArray(projection?.lifecycleNodes)
    ? projection.lifecycleNodes
    : Array.isArray(projection?.lifecycleEvents)
      ? projection.lifecycleEvents
      : Array.isArray(projection?.lifecycle_events) ? projection.lifecycle_events : [];
  channel.eventSpans = eventSpans;
  channel.lifecycleNodes = lifecycleNodes;
  return { eventSpans, lifecycleNodes };
}

export function appendChannelFrame(channel, frame, limit = WINDOW_LIMIT) {
  if (!channel || !frame?.time) return false;
  channel.cursor.sampleTime = frame.time;
  if (frame.sourceRowNo != null) channel.cursor.sourceRowNo = frame.sourceRowNo;
  channel.rows.push(frame);
  if (channel.rows.length > limit) channel.rows.splice(0, channel.rows.length - limit);
  return true;
}

const MEASUREMENT_FIELDS = [
  "flowIn", "flowOut", "pitVolume", "pitGain", "spp", "casingPressure",
  "wob", "hookLoad", "rpm", "torque", "totalGas", "wellDepth", "bitDepth",
];

export function carryForwardMeasurements(previous, frame) {
  if (!previous || !frame) return frame;
  const stable = { ...frame };
  for (const key of MEASUREMENT_FIELDS) {
    const current = stable[key];
    if ((current == null || current === "" || !Number.isFinite(Number(current))) && Number.isFinite(Number(previous[key]))) {
      stable[key] = Number(previous[key]);
    }
  }
  return stable;
}

export function channelAcceptsFrames(channel, mode) {
  return mode !== "historyReplay" || channel?.status === "running";
}

export function mapWarningEvent(event) {
  const currentLevel = numberOf(event?.currentLevel) ?? 0;
  const highestLevel = numberOf(event?.highestLevel) ?? currentLevel;
  const wellId = textOf(event?.wellKey) || textOf(event?.wellId);
  const wellName = textOf(event?.wellName) || wellId;
  const reviewStatus = textOf(event?.status);
  const incidentState = textOf(event?.incidentState);
  const lifecycleStatus =
    reviewStatus.toLowerCase() === "ended" || Boolean(textOf(event?.endTime))
      ? "ended"
      : incidentState || reviewStatus;
  return {
    id: textOf(event?.eventId) || event?.warningId,
    warningId: event?.warningId,
    time: textOf(event?.startTime) || textOf(event?.createdAt),
    startTime: textOf(event?.startTime) || textOf(event?.createdAt),
    lastTime: textOf(event?.endTime) || textOf(event?.updatedAt) || textOf(event?.startTime),
    endTime: textOf(event?.endTime),
    date: textOf(event?.startTime).slice(0, 10),
    wellId,
    wellName,
    currentBackendLevel: currentLevel,
    backendLevel: currentLevel,
    peakBackendLevel: highestLevel,
    title: textOf(event?.eventTitle) || "监测事件",
    description: textOf(event?.physicalDescription) || textOf(event?.reason),
    message: textOf(event?.eventTitle),
    primaryParameter: textOf(event?.primaryParameter),
    activeSignals: Array.isArray(event?.abnormalParameters)
      ? event.abnormalParameters
      : Array.isArray(event?.activeSignals) ? event.activeSignals : [],
    acknowledged: !!event?.isAcknowledged,
    backendEventId: textOf(event?.eventId),
    code: textOf(event?.eventId) || textOf(event?.warningCode),
    sessionCode: textOf(event?.sessionCode),
    reviewStatus,
    lifecycleStatus,
    eventState: lifecycleStatus,
  };
}

function readLocal(key) {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}
function writeLocal(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* 私有模式等场景忽略 */
  }
}

async function api(token, path, { method = "GET", body, timeoutMs = 30000, signal } = {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`/api${path}`, {
      method,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 401) {
      const error = new Error("登录已失效，请重新登录");
      error.code = 401;
      throw error;
    }
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const data = await response.json();
        message = data.error || data.title || message;
      } catch {
        /* 保留默认消息 */
      }
      const error = new Error(message);
      error.code = response.status;
      throw error;
    }
    return response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

function numberOf(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function textOf(value) {
  const s = String(value ?? "").trim();
  return s && s !== "null" ? s : "";
}

export function mergeRuntimeAlerts(previous, refreshed) {
  const refreshedIds = new Set(refreshed.map((alert) => alert.backendEventId));
  const retained = previous.filter((alert) => {
    const level = Math.max(Number(alert.backendLevel) || 0, Number(alert.peakBackendLevel) || 0);
    return level >= 2 && !refreshedIds.has(alert.backendEventId);
  });
  return [...refreshed, ...retained].slice(0, 200);
}

export function filterAlertsByMonitoredWells(alerts, monitoredWellIds) {
  const identity = (value) => String(value || "").trim().toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const monitored = new Set((monitoredWellIds || []).map(identity).filter(Boolean));
  return (alerts || []).filter((alert) => {
    const wellId = identity(alert?.wellId);
    return wellId && monitored.has(wellId);
  });
}
function pick(frame, ...keys) {
  for (const key of keys) {
    if (frame[key] !== undefined && frame[key] !== null) return frame[key];
  }
  return undefined;
}
function frameNumber(frame, ...keys) {
  return numberOf(pick(frame, ...keys));
}
function frameText(frame, ...keys) {
  return textOf(pick(frame, ...keys));
}
function frameObject(frame, ...keys) {
  const value = pick(frame, ...keys);
  return value && typeof value === "object" ? value : null;
}

function outletSemanticOf(signalType, unit, calibrated) {
  const type = textOf(signalType).toUpperCase();
  const normalized = textOf(unit).toLowerCase().replace("³", "3");
  if (type === "FLOW_PADDLE_OPENING" && normalized === "%") return "ValveOpeningProxy";
  if (type === "TRUE_FLOW_RATE" && calibrated && (normalized === "l/s" || normalized === "l/sec")) return "TrueVolumetricFlow";
  return "UnknownProxy";
}

// 后端帧字段为 PascalCase（兼容 camelCase），统一映射为界面使用的结构。
function mapFrame(frame) {
  const operation = frameObject(frame, "operation", "Operation") || {};
  const warning = frameObject(frame, "warning", "Warning") || {};
  const presentation = frameObject(warning, "presentation", "Presentation") || {};
  return {
    time: frameText(frame, "sampleTime", "SampleTime", "time", "Time"),
    sourceRowNo: frameNumber(frame, "sourceRowNo", "SourceRowNo"),
    publicLevel: frameNumber(frame, "publicLevel", "PublicLevel") ?? 0,
    flowIn: frameNumber(frame, "flowIn", "inletRaw", "InletRaw"),
    flowOut: frameNumber(frame, "flowOut", "outletRaw", "OutletRaw"),
    pitVolume: frameNumber(frame, "pitVolume", "poolRaw", "PoolRaw"),
    pitGain: frameNumber(frame, "pitGain", "PitGain"),
    spp: frameNumber(frame, "spp", "Spp"),
    casingPressure: frameNumber(frame, "casingPressure", "cp", "Cp"),
    wob: frameNumber(frame, "wob", "Wob"),
    hookLoad: frameNumber(frame, "hookLoad", "HookLoad"),
    rpm: frameNumber(frame, "rpm", "rotaryRpm", "RotaryRpm"),
    torque: frameNumber(frame, "torque", "Torque"),
    totalGas: frameNumber(frame, "totalGas", "gas", "Gas"),
    wellDepth: frameNumber(frame, "wellDepth", "WellDepth"),
    bitDepth: frameNumber(frame, "bitDepth", "BitDepth"),
    outletUnit: frameText(frame, "outletUnit", "OutletUnit") || "%",
    outletSemantic: frameText(frame, "outletSemantic", "OutletSemantic"),
    pumpState: frameText(frame, "pumpState", "PumpState"),
    operationCategory: textOf(operation.categoryLabel ?? operation.category),
    operationDetail: textOf(operation.detail),
    condition: textOf(operation.detail),
    warningTitle: textOf(presentation.title ?? warning.title),
    warningDescription: textOf(presentation.description ?? warning.reason),
    baseline: frameObject(frame, "baseline", "Baseline"),
  };
}

// 基线通道为 SI 单位（Pa、m³/s），换算为界面口径后交给图表/表格直接展示。
function normalizeBaseline(baseline, outletUnit) {
  if (!baseline || typeof baseline !== "object") return null;
  const channels = (baseline.Channels || baseline.channels || []).map((channel) => {
    const key = textOf(channel.Channel ?? channel.channel);
    const toDisplay = (value) => {
      const n = numberOf(value);
      if (n == null) return null;
      if (key === "outlet_flow" && outletUnit !== "%") return n * 1000; // m³/s → L/s
      return n;
    };
    return {
      channel: key,
      quantity: textOf(channel.Quantity ?? channel.quantity),
      label: textOf(channel.Label ?? channel.label) || key,
      state: textOf(channel.State ?? channel.state),
      ready: !!(channel.Ready ?? channel.ready),
      frozen: !!(channel.Frozen ?? channel.frozen),
      supportingSampleCount: numberOf(channel.SupportingSampleCount ?? channel.supportingSampleCount) ?? 0,
      activeSampleCount: numberOf(channel.ActiveSampleCount ?? channel.activeSampleCount) ?? 0,
      candidateSampleCount: numberOf(channel.CandidateSampleCount ?? channel.candidateSampleCount) ?? 0,
      currentSiValue: toDisplay(channel.CurrentSiValue ?? channel.currentSiValue),
      expectedSiValue: toDisplay(channel.ExpectedSiValue ?? channel.expectedSiValue),
    };
  });
  return {
    ready: !!(baseline.Ready ?? baseline.ready),
    warmup: !!(baseline.Warmup ?? baseline.warmup),
    readyChannelCount: numberOf(baseline.ReadyChannelCount ?? baseline.readyChannelCount) ?? 0,
    channelCount: numberOf(baseline.ChannelCount ?? baseline.channelCount) ?? 0,
    frozenChannelCount: numberOf(baseline.FrozenChannelCount ?? baseline.frozenChannelCount) ?? 0,
    minimumReferenceSamples: numberOf(baseline.MinimumReferenceSamples ?? baseline.minimumReferenceSamples) ?? 60,
    minimumReferenceExposureSeconds: numberOf(baseline.MinimumReferenceExposureSeconds ?? baseline.minimumReferenceExposureSeconds) ?? 120,
    source: textOf(baseline.Source ?? baseline.source) || "conditional-reference-bank",
    lastUpdatedAt: textOf(baseline.LastUpdatedAt ?? baseline.lastUpdatedAt),
    channels,
  };
}

function toOffsetIso(civilTime) {
  return toSourceDateTimeOffset(textOf(civilTime)) || '';
}

function shiftCivilMinutes(civilTime, minutes) {
  return shiftSourceTimestamp(textOf(civilTime), -minutes * 60_000);
}

export function createBackendRuntime() {
  const state = {
    version: 0,
    token: readLocal(TOKEN_KEY),
    user: null,
    wells: [],
    wellRuntimeStates: {},
    historyRuntimeStates: {},
    wellMonitoringSnapshots: {},
    monitoredWellIds: [],
    selectedWellId: "",
    wellInfo: null,
    selectedWellView: null,
    realtimeWellView: null,
    historyWellView: null,
    wellboreProfile: null,
    wellboreProfileStatus: "idle",
    eventSpans: [],
    realtimeEventSpans: [],
    historyEventSpans: [],
    lifecycleNodes: [],
    realtimeLifecycleNodes: [],
    historyLifecycleNodes: [],
    alerts: [],
    dataSourceState: { status: "connecting", message: "正在连接实时数据服务" },
    realtimeEndpoint: "/api/realtime",
    currentSampleTime: "",
    currentData: {},
  };
  const listeners = new Set();
  const channels = createModeChannels();
  let activeViewMode = "realtime";
  let emitTimer = null;
  let timers = [];
  let destroyed = false;
  let startPromise = null;
  let monitoringMode = "realtime";
  function channelFor(mode) {
    return channels[mode === "historyReplay" ? "historyReplay" : "realtime"];
  }
  function clearChannel(channel, { keepWell = false } = {}) {
    if (!channel) return;
    channel.controller?.abort();
    channel.controller = null;
    if (channel.flushTimer) clearTimeout(channel.flushTimer);
    channel.flushTimer = null;
    channel.pendingFrames.length = 0;
    channel.rows = [];
    channel.cursor = { sampleTime: "", sourceRowNo: null };
    channel.sessionCode = "";
    channel.eventSpans = [];
    channel.lifecycleNodes = [];
    channel.generation += 1;
    if (!keepWell) channel.wellId = "";
  }
  function stopHistorySession(channel) {
    const sessionCode = channel?.sessionCode;
    if (!sessionCode) return;
    api(state.token, `/monitoring/sessions/by-code/${encodeURIComponent(sessionCode)}/stop`, {
      method: "POST",
      timeoutMs: 60000,
    }).catch(() => undefined);
  }
  function runtimeStatesFor(mode) {
    return mode === "historyReplay" ? state.historyRuntimeStates : state.wellRuntimeStates;
  }
  function setRuntimeState(mode, wellId, value) {
    if (mode === "historyReplay") {
      state.historyRuntimeStates = { ...state.historyRuntimeStates, [wellId]: value };
    } else {
      state.wellRuntimeStates = { ...state.wellRuntimeStates, [wellId]: value };
    }
  }
  const stopPending = new Set();
  async function confirmStop(wellId, action = 'stop') {
    if (!wellId) return { ok: false, message: '未选择井' };
    const mode = modeForWell(wellId);
    const key = `${wellId}:${mode}`;
    if (stopPending.has(key)) return { ok: false, message: '正在等待后端确认停止' };
    const previous = runtimeStatesFor(mode)[wellId] || {};
    const channel = channelFor(mode);
    const sessionCode = previous.sessionCode || (channel.wellId === wellId ? channel.sessionCode : '');
    if (mode === 'historyReplay' && !sessionCode) return { ok: false, message: '缺少回放会话编号，无法确认停止' };
    stopPending.add(key);
    const path = sessionCode ? `/monitoring/sessions/by-code/${encodeURIComponent(sessionCode)}/stop`
      : `/monitoring/sessions/${encodeURIComponent(wellId)}/stop`;
    setRuntimeState(mode, wellId, { ...previous, backendRuntimeStatus: 'Stopping', message: '正在等待后端确认停止' });
    emit();
    try {
      const result = await api(state.token, path, { method: 'POST', timeoutMs: 15000 });
      if (result?.ok !== true || !(result.stopped === true || result.sessionStopped === true || ['stopped', 'not_running', 'completed'].includes(String(result.status).toLowerCase())))
        throw new Error('后端尚未确认停止');
      if (destroyed || runtimeStatesFor(mode)[wellId]?.sessionCode !== previous.sessionCode) return { ok: false, message: '会话已变化' };
      const message = mode === 'historyReplay' ? action === 'pause' ? '历史回放已暂停' : '历史回放已停止' : '监测已停止';
      setRuntimeState(mode, wellId, { ...runtimeStatesFor(mode)[wellId], status: 'paused', connectionStatus: 'paused',
        isRunning: false, isBackendRunning: false, shouldAutoRestore: false, backendRuntimeStatus: 'Stopped',
        pausedSampleTime: channel.cursor.sampleTime || previous.lastRecordAt || null,
        runtimeStopReason: action === 'pause' ? undefined : 'ManualBackendStop', message });
      if (channel.wellId === wellId) { channel.paused = true; channel.status = 'paused'; channel.controller?.abort(); }
      emit();
      return { ok: true, message };
    } catch (error) {
      const message = `停止未获确认：${error.message || '请求失败'}。请核对会话状态后重试。`;
      if (!destroyed && runtimeStatesFor(mode)[wellId]?.sessionCode === previous.sessionCode) {
        setRuntimeState(mode, wellId, { ...runtimeStatesFor(mode)[wellId], backendRuntimeStatus: undefined, runtimeStopReason: 'BackendStopFailed', message });
        emit();
      }
      return { ok: false, message };
    } finally { stopPending.delete(key); }
  }
  function modeForWell(wellId) {
    if (wellId === state.selectedWellId) return activeViewMode;
    return state.wellRuntimeStates[wellId]?.monitoringMode || "realtime";
  }
  // 高速回放时帧以批量到达：每种模式使用独立队列与窗口，避免历史帧覆盖实时页。
  function queueFrame(data, mode) {
    const channel = channelFor(mode);
    if (!channelAcceptsFrames(channel, mode)) return;
    // 泳道数据井号隔离：不属于当前选中井的帧一律丢弃，杜绝别井数据串渲染。
    const frameWell = textOf(pick(data, "WellId", "wellId"));
    if (frameWell && state.selectedWellId && frameWell !== state.selectedWellId) return;
    channel.pendingFrames.push(data);
    if (!channel.flushTimer) {
      channel.flushTimer = setTimeout(() => {
        channel.flushTimer = null;
        if (!channelAcceptsFrames(channel, mode)) {
          channel.pendingFrames.length = 0;
          return;
        }
        if (channel.wellId && channel.wellId !== state.selectedWellId) {
          channel.pendingFrames.length = 0;
          return;
        }
        const batch = channel.pendingFrames.splice(0, channel.pendingFrames.length);
        let changed = false;
        for (const frame of batch) {
          const mapped = carryForwardMeasurements(channel.rows[channel.rows.length - 1], mapFrame(frame));
          if (!mapped.time) continue;
          changed = appendChannelFrame(channel, mapped) || changed;
        }
        if (changed) {
          rebuildSelectedView(mode);
          if (mode === "realtime" && channel.cursor.sampleTime) {
            writeLocal(`wcs-proto-cursor-${state.selectedWellId}`, channel.cursor.sampleTime);
          }
          scheduleEmit();
        }
      }, 3000);
    }
  }

  function emit() {
    state.version += 1;
    listeners.forEach((listener) => listener());
  }
  function scheduleEmit() {
    if (emitTimer) return;
    emitTimer = setTimeout(() => {
      emitTimer = null;
      emit();
    }, 800);
  }
  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function selectedWell() {
    return state.wells.find((well) => well.wellId === state.selectedWellId) || null;
  }

  function setSourceStatus(status, message) {
    state.dataSourceState = { status, message };
    scheduleEmit();
  }

  function buildView(rows) {
    const last = rows[rows.length - 1] || null;
    const outletUnit = selectedWell()?.outletUnit || last?.outletUnit || "%";
    const baselineSnapshot = normalizeBaseline(last?.baseline, outletUnit);
    return {
      currentData: last || {},
      currentSampleTime: last?.time || "",
      flowHistory: rows,
      pressureHistory: rows,
      backendDetection: {
        baselineSnapshot,
        publicLevel: last?.publicLevel ?? 0,
      },
      cycleInfo: {
        shortLabel: last?.operationDetail || last?.operationCategory || "",
        stateLabel: last?.operationCategory || "",
      },
      latestWellDepth: last?.wellDepth ?? null,
      latestBitDepth: last?.bitDepth ?? null,
    };
  }

  function publishActiveView() {
    const selected = activeViewMode === "historyReplay" ? state.historyWellView : state.realtimeWellView;
    state.selectedWellView = selected;
    state.currentData = selected?.currentData || {};
    state.currentSampleTime = selected?.currentSampleTime || "";
    state.eventSpans = activeViewMode === "historyReplay"
      ? state.historyEventSpans
      : state.realtimeEventSpans;
    state.lifecycleNodes = activeViewMode === "historyReplay"
      ? state.historyLifecycleNodes
      : state.realtimeLifecycleNodes;
  }

  function rebuildSelectedView(mode = activeViewMode) {
    const channel = channelFor(mode);
    const rows = channel.rows;
    const view = buildView(rows);
    if (mode === "historyReplay") state.historyWellView = view;
    else state.realtimeWellView = view;
    if (mode === activeViewMode) publishActiveView();
    const last = rows[rows.length - 1] || null;
    if (mode === "historyReplay") return;
    if (state.selectedWellId) {
      state.wellMonitoringSnapshots = {
        ...state.wellMonitoringSnapshots,
        [state.selectedWellId]: {
          currentData: last || {},
          currentSampleTime: last?.time || "",
        },
      };
      const wellState = state.wellRuntimeStates[state.selectedWellId] || {};
      state.wellRuntimeStates = {
        ...state.wellRuntimeStates,
        [state.selectedWellId]: {
          ...wellState,
          backendLevel: last?.publicLevel ?? wellState.backendLevel ?? 0,
          latestWellDepth: last?.wellDepth ?? wellState.latestWellDepth ?? null,
          latestBitDepth: last?.bitDepth ?? wellState.latestBitDepth ?? null,
          lastRecordAt: last?.time || wellState.lastRecordAt || null,
          isRunning: true,
        },
      };
    }
  }

  async function openStream(well, afterTime, modeOverride) {
    const mode = modeOverride || modeForWell(well.wellId);
    const channel = channelFor(mode);
    if (mode === "historyReplay" && channel.status !== "running") return;
    channel.controller?.abort();
    channel.controller = new AbortController();
    channel.wellId = well.wellId;
    const controller = channel.controller;
    const url = new URL(`/api/realtime/wells/${encodeURIComponent(well.wellId)}/stream`, window.location.origin);
    url.searchParams.set("monitoringMode", mode === "historyReplay" ? "history_replay" : "realtime");
    url.searchParams.set("rateMs", String(STREAM_RATE_MS));
    if (channel.sessionCode) url.searchParams.set("sessionCode", channel.sessionCode);
    // A normal history replay is a read-only projection.  Persisting its
    // detector frames into the live warning store makes replay incidents show
    // up as new realtime events.  The explicit backend projection endpoint is
    // the only path allowed to request persisted replay events.
    if (afterTime) url.searchParams.set("afterSampleTime", afterTime);
    setSourceStatus("connecting", `正在建立 ${well.wellName} 检测流`);
    let buffer = "";
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: "text/event-stream", Authorization: `Bearer ${state.token}` },
      });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let blockCount = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          let eventName = "message";
          const dataLines = [];
          block.split("\n").forEach((line) => {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
          });
          if (!dataLines.length) continue;
          let data;
          try {
            data = JSON.parse(dataLines.join("\n"));
          } catch {
            continue;
          }
          if (eventName === "start" || eventName === "resume" || eventName === "session.started") {
            channel.retry = 0;
            setSourceStatus("connected", `检测流推送中 · ${well.wellName}`);
          } else if (eventName === "frame" || eventName === "frame.updated" || eventName === "catchup_frame" || eventName === "message") {
            queueFrame(data, mode);
          } else if (eventName === "session.status") {
            const status = String(data.status || "").toLowerCase();
            if (status === "completed" || status === "complete") {
              setSourceStatus("connected", "数据集回放已到末尾，保留最新窗口");
              channel.paused = true;
              if (mode === "historyReplay") channel.status = "completed";
              const runtimeState = runtimeStatesFor(mode)[well.wellId] || {};
              setRuntimeState(mode, well.wellId, {
                  ...runtimeState,
                  status: "completed",
                  connectionStatus: "completed",
                  isRunning: false,
                  isBackendRunning: false,
                  shouldAutoRestore: false,
                  backendRuntimeStatus: "Completed",
                  message: "回放已结束",
                });
              // Replay completion only updates the replay projection. Never
              // refresh the live warning queue from a historical session.
              refreshProjection(mode, channel.sessionCode);
              controller.abort();
              return;
            }
          } else if (eventName === "session.error") {
            setSourceStatus("error", textOf(data.error || data.message) || "后端没有正在运行的监测会话");
          } else if (eventName === "error") {
            throw new Error(textOf(data.error) || "后端检测流错误");
          }
          // 高速回放会让读取循环长期占据主线程：定期让出，保证界面与定时器喘息。
          blockCount += 1;
          if (blockCount % 24 === 0) {
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
      }
      if (!destroyed && !channel.paused && channelAcceptsFrames(channel, mode) && channel.wellId === well.wellId && channel.retry < 5) {
        channel.retry += 1;
        setTimeout(() => {
          if (!destroyed && channel.wellId === well.wellId) openStream(well, channel.cursor.sampleTime, mode);
        }, Math.min(8000, 1500 * channel.retry));
      }
    } catch (error) {
      if (controller.signal.aborted || destroyed) return;
      setSourceStatus("reconnecting", `检测流连接中断：${error instanceof Error ? error.message : "未知错误"}`);
      if (!channel.paused && channelAcceptsFrames(channel, mode) && channel.wellId === well.wellId && channel.retry < 5) {
        channel.retry += 1;
        setTimeout(() => {
          if (!destroyed && channel.wellId === well.wellId) openStream(well, channel.cursor.sampleTime, mode);
        }, Math.min(8000, 1500 * channel.retry));
      }
    }
  }

  async function ensureSessionAndAttach(well, action = "start", modeOverride = "") {
    const mode = modeOverride || modeForWell(well.wellId);
    const channel = channelFor(mode);
    const generation = channel.generation;
    setSourceStatus("connecting", `正在启动 ${well.wellName} 监测会话`);
    try {
      // 立即启动历史回放（数据集头部开始）。指定尾部等深位置启动会让后端
      // 重放处理整段数据（分钟级阻塞），而头部启动秒级返回、随回放推进。
      // 客户端只保留最新 WINDOW_LIMIT 帧，窗口随回放逐步逼近数据尾部。
      const selectedRuntime = runtimeStatesFor(mode)[well.wellId] || {};
      const replayStart = textOf(selectedRuntime.selectedReplayStartTime || selectedRuntime.startedSampleTime);
      const response = await api(state.token, "/monitoring/sessions", {
        method: "POST",
        body: {
          wellId: well.wellId,
          rateMs: STREAM_RATE_MS,
          mode: mode === "historyReplay" ? "history_replay" : "realtime",
          startTime: mode === "historyReplay" ? replayStart || undefined : undefined,
          afterSampleTime: mode === "realtime" ? well.lastRealtimeSampleTime || undefined : undefined,
          followTail: mode !== "historyReplay",
          action,
          sessionCode: action === "continue"
            ? channel.sessionCode || selectedRuntime.sessionCode || undefined
            : undefined,
        },
        timeoutMs: 90000,
      });
      if (channel.generation !== generation || (mode === "historyReplay" && channel.status !== "running")) return;
      channel.sessionCode = textOf(response?.sessionCode || response?.session_code);
      setRuntimeState(mode, well.wellId, {
          ...selectedRuntime,
          monitoringMode: mode,
          sessionCode: channel.sessionCode || selectedRuntime.sessionCode,
          backendRuntimeStatus: "Running",
          isBackendRunning: true,
          isRunning: true,
          shouldAutoRestore: true,
        });
    } catch (error) {
      if (error.code === 401) {
        handleUnauthorized();
        return;
      }
      // 会话启动失败（数据未就绪等）时仍尝试附着：后端可能已有运行中的会话。
    }
    if (channel.generation !== generation || (mode === "historyReplay" && channel.status !== "running")) return;
    // 刷新/重开后：持久化游标优先，实现“续接”而不是从头重放。
    const persisted = mode === "realtime" ? readLocal(`wcs-proto-cursor-${well.wellId}`) : "";
    const resumeTime = channel.cursor.sampleTime || persisted;
    openStream(well, resumeTime, mode);
  }

  async function refreshWells() {
    try {
      const data = await api(state.token, "/realtime/wells", { timeoutMs: 45000 });
      const rows = data.wells || [];
      if (!rows.length) return;
      const previous = state.wells;
      state.wells = rows.map((row) => {
        const prior = previous.find((well) => well.wellId === textOf(row.key));
        const outletSemantic = outletSemanticOf(row.outletSignalType, row.outletSignalUnit, row.outletCalibrated === true);
        return {
          // 会话/流/告警等接口都以井号 key 为标识，统一使用 key 作为 wellId。
          wellId: textOf(row.key) || textOf(row.wellId),
          wellName: textOf(row.key) || textOf(row.wellId),
          blockName: textOf(row.blockName),
          targetLayer: textOf(row.targetLayer),
          depthMaxM: numberOf(row.registeredDepthMax),
          depth: numberOf(row.registeredDepthMax),
          realtimeTableName: textOf(row.tableName),
          startTime: textOf(row.startTime),
          endTime: textOf(row.sampleEndTime) || textOf(row.endTime),
          lastRealtimeSampleTime: textOf(row.lastRealtimeSampleTime),
          outletSignalType: textOf(row.outletSignalType),
          outletSignalUnit: textOf(row.outletSignalUnit),
          outletCalibrated: row.outletCalibrated === true,
          outletSemantic,
          outletUnit:
            outletSemantic === "ValveOpeningProxy"
              ? "%"
              : textOf(row.outletSignalUnit).toUpperCase().includes("L/S")
                ? "L/s"
                : textOf(row.outletSignalUnit) || "%",
          sessionStartTime: shiftCivilMinutes(
            textOf(row.sampleEndTime) || textOf(row.endTime) || textOf(row.lastRealtimeSampleTime),
            40,
          ),
          ...(prior ? { backendLevel: prior.backendLevel, monitoringStatus: prior.monitoringStatus, latestSampleTime: prior.latestSampleTime } : {}),
        };
      });
      if (!state.selectedWellId && state.wells.length) {
        const stored = readLocal(SELECTED_KEY);
        const initial =
          state.wells.find((well) => well.wellId === stored) ||
          state.wells.find((well) => state.monitoredWellIds.includes(well.wellId)) ||
          state.wells[0];
        state.selectedWellId = initial.wellId;
      }
      state.wellInfo = selectedWell() || state.wells[0];
      emit();
    } catch (error) {
      if (error.code === 401) handleUnauthorized();
    }
  }

  // 汇总接口较重（逐井解析源表尾部），低频次后台刷新级别与状态，不阻塞首屏。
  async function refreshLevels() {
    try {
      const data = await api(state.token, "/realtime/wells/summary", { timeoutMs: 90000 });
      const rows = data.wells || [];
      const levels = {};
      rows.forEach((row) => {
        const key = textOf(row.wellId) || textOf(row.wellName);
        const well = state.wells.find((item) => item.wellId === key);
        const previous = state.wellRuntimeStates[key] || {};
        levels[key] = {
          ...previous,
          wellId: key,
          backendLevel: numberOf(row.backendLevel) ?? 0,
          latestWellDepth: numberOf(row.wellDepth) ?? previous.latestWellDepth ?? null,
          // Summary polling must never change the selected transport mode.
          // History replay and realtime share the same runtime map, so a
          // hard-coded realtime value here silently converted replay back into
          // the live tail on the next refresh tick.
          monitoringMode: "realtime",
          isRunning: textOf(row.monitoringStatus).toLowerCase() === "running",
          lastRecordAt: textOf(row.latestSampleTime) || previous.lastRecordAt || null,
          message: textOf(row.monitoringStatus),
        };
        if (well) {
          well.latestSampleTime = textOf(row.latestSampleTime) || well.latestSampleTime;
          if (!well.sessionStartTime && well.latestSampleTime) {
            well.sessionStartTime = shiftCivilMinutes(well.latestSampleTime, 40);
          }
        }
      });
      state.wellRuntimeStates = { ...state.wellRuntimeStates, ...levels };
      emit();
    } catch (error) {
      if (error.code === 401) handleUnauthorized();
    }
  }

  async function refreshAlerts(mode = activeViewMode) {
    try {
      const selectedWellId = state.selectedWellId;
      const activeChannel = channelFor(mode);
      const runtime = mode === "historyReplay"
        ? state.historyRuntimeStates[selectedWellId]
        : state.wellRuntimeStates[selectedWellId];
      const liveScope = mode === "realtime"
        && state.monitoredWellIds.includes(selectedWellId)
        && runtime?.monitoringMode === "realtime"
        && runtime?.sessionCode
        && (runtime?.isRunning || ["connected", "connecting", "reconnecting"].includes(runtime?.status))
        && runtime?.isBackendRunning !== false;
      if (!liveScope) {
        state.alerts = state.alerts.filter((alert) => alert.wellId !== selectedWellId);
        emit();
        return;
      }
      const sessionQuery = activeChannel.sessionCode
        ? `&sessionCode=${encodeURIComponent(activeChannel.sessionCode)}`
        : "";
      const data = await api(state.token, `/warnings/events?includeAcknowledged=true&pageSize=200${sessionQuery}`);
      const refreshed = filterAlertsByMonitoredWells(
        (Array.isArray(data.events) ? data.events : []).map(mapWarningEvent),
        state.monitoredWellIds,
      ).filter((alert) => !alert.sessionCode || alert.sessionCode === runtime.sessionCode);
      // Review polling can briefly return an incomplete page while the
      // backend projection is being rebuilt. Keep active high-level events
      // visible through that gap instead of making the list flash away.
      state.alerts = filterAlertsByMonitoredWells(
        refreshed,
        state.monitoredWellIds,
      );
      emit();
    } catch (error) {
      if (error.code === 401) handleUnauthorized();
    }
  }

  async function refreshProfile() {
    const well = selectedWell();
    if (!well) return;
    state.wellboreProfileStatus = "loading";
    emit();
    try {
      const profile = await api(state.token, `/realtime/wells/${encodeURIComponent(well.wellId)}/wellbore`, { timeoutMs: 60000 });
      if (selectedWell()?.wellId !== well.wellId) return;
      state.wellboreProfile = profile && typeof profile === "object" ? profile : null;
      state.wellboreProfileStatus = "ready";
      emit();
    } catch {
      if (selectedWell()?.wellId !== well.wellId) return;
      state.wellboreProfile = null;
      state.wellboreProfileStatus = "error";
      emit();
    }
  }

  async function refreshProjection(mode = activeViewMode, explicitSessionCode = "") {
    const well = selectedWell();
    if (!well) return;
    try {
      const channel = channelFor(mode);
      const projectionSession = explicitSessionCode || channel.sessionCode;
      const query = projectionSession ? `?sessionCode=${encodeURIComponent(projectionSession)}` : "";
      const projection = await api(state.token, `/realtime/wells/${encodeURIComponent(well.wellId)}/event-projection${query}`, { timeoutMs: 90000 });
      const { eventSpans, lifecycleNodes } = applyEventProjection(channel, projection);
      if (mode === "historyReplay") {
        state.historyEventSpans = eventSpans;
        state.historyLifecycleNodes = lifecycleNodes;
      } else {
        state.realtimeEventSpans = eventSpans;
        state.realtimeLifecycleNodes = lifecycleNodes;
      }
      if (mode === activeViewMode) publishActiveView();
      emit();
    } catch {
      /* 事件投影不可用时保留当前值 */
    }
  }

  async function attachSelected(force = false) {
    const well = selectedWell();
    if (!well) return;
    const mode = modeForWell(well.wellId);
    const channel = channelFor(mode);
    if (!force && channel.wellId === well.wellId && channel.controller) return;
    clearChannel(channel);
    if (mode === "historyReplay") state.historyWellView = null;
    else state.realtimeWellView = null;
    publishActiveView();
    state.wellboreProfile = null;
    state.wellboreProfileStatus = "loading";
    channel.eventSpans = [];
    channel.lifecycleNodes = [];
    if (mode === "historyReplay") {
      state.historyEventSpans = [];
      state.historyLifecycleNodes = [];
    } else {
      state.realtimeEventSpans = [];
      state.realtimeLifecycleNodes = [];
    }
    emit();
    if (mode === "historyReplay") {
      channel.wellId = well.wellId;
      channel.status = runtimeStatesFor(mode)[well.wellId]?.selectedReplayStartTime ? "ready" : "idle";
      channel.paused = true;
      refreshProfile();
      return;
    }
    const liveRuntime = state.wellRuntimeStates[well.wellId];
    const hasDurableLiveSession = Boolean(liveRuntime?.sessionCode || (liveRuntime?.isRunning && liveRuntime?.backendRuntimeStatus === "Running"))
      && liveRuntime?.shouldAutoRestore !== false;
    channel.status = hasDurableLiveSession ? "running" : "paused";
    channel.paused = !hasDurableLiveSession;
    if (hasDurableLiveSession) await ensureSessionAndAttach(well);
    refreshProfile();
    refreshProjection(mode);
  }

  // 最小化/切后台后回到页面：SSE 可能已被浏览器或代理中断，从游标续接。
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    const well = selectedWell();
    if (!well) return;
    const mode = activeViewMode;
    const channel = channelFor(mode);
    if (channel.wellId !== well.wellId) return;
    if (!channel.controller || channel.controller.signal.aborted) {
      if (mode === "historyReplay" && channel.status !== "running") return;
      channel.retry = 0;
      const resume = channel.cursor.sampleTime || (mode === "realtime" ? readLocal(`wcs-proto-cursor-${well.wellId}`) : "");
      openStream(well, resume, mode);
    }
  });

  function startTimers() {
    timers.push(setInterval(refreshLevels, SUMMARY_INTERVAL_MS));
    timers.push(setInterval(() => {
      // Poll warnings only for the realtime view. History replay has its own
      // event projection and must never overwrite or refetch live incidents.
      if (activeViewMode === "realtime") refreshAlerts("realtime");
    }, ALERTS_INTERVAL_MS));
    timers.push(setInterval(refreshWells, 60000));
    timers.push(
      setInterval(() => {
        refreshProfile();
        refreshProjection(activeViewMode);
      }, PROFILE_INTERVAL_MS),
    );
  }

  async function start() {
    await refreshWells();
    if (activeViewMode === "realtime") refreshAlerts("realtime");
    await attachSelected(true);
    refreshLevels();
    startTimers();
  }

  function handleUnauthorized() {
    writeLocal(TOKEN_KEY, "");
    writeLocal(USER_KEY, "");
    state.token = "";
    state.user = null;
    destroy();
    emit();
    window.location.reload();
  }

  const runtime = {
    get version() {
      return state.version;
    },
    subscribe,
    get user() {
      return state.user;
    },
    get wells() {
      return state.wells;
    },
    get wellRuntimeStates() {
      return state.wellRuntimeStates;
    },
    get historyRuntimeStates() {
      return state.historyRuntimeStates;
    },
    get wellMonitoringSnapshots() {
      return state.wellMonitoringSnapshots;
    },
    get monitoredWellIds() {
      return state.monitoredWellIds;
    },
    get selectedWellId() {
      return state.selectedWellId;
    },
    get wellInfo() {
      return state.wellInfo;
    },
    get selectedWellView() {
      return state.selectedWellView;
    },
    get realtimeWellView() {
      return state.realtimeWellView;
    },
    get historyWellView() {
      return state.historyWellView;
    },
    get wellboreProfile() {
      return state.wellboreProfile;
    },
    get wellboreProfileStatus() { return state.wellboreProfileStatus; },
    retryWellboreProfile: refreshProfile,
    get eventSpans() {
      return state.eventSpans;
    },
    get realtimeEventSpans() {
      return state.realtimeEventSpans;
    },
    get historyEventSpans() {
      return state.historyEventSpans;
    },
    get lifecycleNodes() {
      return state.lifecycleNodes;
    },
    get realtimeLifecycleNodes() {
      return state.realtimeLifecycleNodes;
    },
    get historyLifecycleNodes() {
      return state.historyLifecycleNodes;
    },
    get alerts() {
      return state.alerts;
    },
    get dataSourceState() {
      return state.dataSourceState;
    },
    get realtimeEndpoint() {
      return state.realtimeEndpoint;
    },
    get currentSampleTime() {
      return state.currentSampleTime;
    },
    get currentData() {
      return state.currentData;
    },
    selectWell(wellId) {
      if (!wellId || wellId === state.selectedWellId) return;
      state.selectedWellId = wellId;
      state.wellInfo = selectedWell();
      writeLocal(SELECTED_KEY, wellId);
      emit();
      attachSelected(true);
    },
    activateViewMode(mode) {
      activeViewMode = mode === "historyReplay" ? "historyReplay" : "realtime";
      const activeChannel = channelFor(activeViewMode);
      if (activeViewMode === "historyReplay" && ["idle", "ready"].includes(activeChannel.status)) {
        state.historyWellView = null;
        state.historyEventSpans = [];
        state.historyLifecycleNodes = [];
      }
      publishActiveView();
      emit();
      const well = selectedWell();
      const channel = channelFor(activeViewMode);
      const liveRuntime = well ? state.wellRuntimeStates[well.wellId] : null;
      const hasDurableLiveSession = Boolean(liveRuntime?.sessionCode || (liveRuntime?.isRunning && liveRuntime?.backendRuntimeStatus === "Running"))
        && liveRuntime?.shouldAutoRestore !== false;
      if (well && activeViewMode === "realtime" && hasDurableLiveSession && (!channel.controller || channel.controller.signal.aborted)) {
        channel.paused = false;
        channel.status = "running";
        ensureSessionAndAttach(well, "start", "realtime");
      }
      refreshProjection(activeViewMode);
    },
    updateWellMonitoringMode(wellId, mode) {
      if (!wellId) return;
      const nextMode = mode === "historyReplay" ? "historyReplay" : "realtime";
      monitoringMode = nextMode;
      activeViewMode = nextMode;
      const channel = channelFor(nextMode);
      channel.paused = false;
      const previous = runtimeStatesFor(nextMode)[wellId] || {};
      publishActiveView();
      setRuntimeState(nextMode, wellId, {
          ...previous,
          monitoringMode,
          isRunning: false,
          shouldAutoRestore: false,
          runtimeStopReason: undefined,
          backendRuntimeStatus: undefined,
          message: monitoringMode === "historyReplay" ? "已切换为历史回放，可选择历史时间" : "已切换为实时监测，将从最新点接入",
        });
      emit();
    },
    updateWellReplayStartTime(wellId, value) {
      if (!wellId) return;
      monitoringMode = "historyReplay";
      activeViewMode = "historyReplay";
      const channel = channelFor("historyReplay");
      stopHistorySession(channel);
      clearChannel(channel, { keepWell: true });
      channel.status = value ? "ready" : "idle";
      channel.paused = true;
      state.historyWellView = null;
      state.historyEventSpans = [];
      state.historyLifecycleNodes = [];
      publishActiveView();
      const previous = state.historyRuntimeStates[wellId] || {};
      setRuntimeState("historyReplay", wellId, {
        ...previous,
        monitoringMode,
        selectedReplayStartTime: value,
        startedSampleTime: value,
        pausedSampleTime: null,
        sessionCode: undefined,
        runtimeId: undefined,
        isRunning: false,
        isBackendRunning: false,
        shouldAutoRestore: false,
        backendRuntimeStatus: value ? "Ready" : undefined,
        runtimeStopReason: undefined,
      });
      emit();
    },
    // 基线参考窗口数据源：拉真实历史帧（已是显示口径），供曲线展示原始波动。
    async loadReferenceWindow(wellId, frames = 240) {
      const data = await api(
        state.token,
        `/realtime/wells/${encodeURIComponent(wellId)}/history?pageSize=${frames}`,
        { timeoutMs: 90000 },
      );
      return Array.isArray(data?.records) ? data.records : [];
    },
    startWellMonitoring(wellId) {
      if (!wellId) return;
      const mode = modeForWell(wellId);
      const channel = channelFor(mode);
      channel.paused = false;
      channel.status = "running";
      const previous = runtimeStatesFor(mode)[wellId] || {};
      setRuntimeState(mode, wellId, { ...previous, monitoringMode: mode, isRunning: true, shouldAutoRestore: true, runtimeStopReason: undefined, message: mode === "historyReplay" ? "历史回放中" : "实时监测中" });
      emit();
      if (wellId === state.selectedWellId) {
        const well = selectedWell();
        if (well) ensureSessionAndAttach(well, "start", mode);
      }
    },
    pauseWellMonitoring(wellId) { return confirmStop(wellId, 'pause'); },
    resumeWellMonitoring(wellId) {
      if (!wellId) return;
      const mode = modeForWell(wellId);
      const previous = runtimeStatesFor(mode)[wellId] || {};
      const channel = channelFor(mode);
      channel.paused = false;
      channel.status = "running";
      setRuntimeState(mode, wellId, {
        ...previous,
        status: "running",
        connectionStatus: "connecting",
        isRunning: true,
        shouldAutoRestore: true,
        message: mode === "historyReplay" ? "历史回放中" : "监测中",
      });
      emit();
      if (wellId === state.selectedWellId) {
        const well = selectedWell();
        // 恢复时重启监测会话（旧会话可能已被停止），再附着续流。
        if (well) ensureSessionAndAttach(well, "continue", mode);
      }
    },
    stopWellMonitoring(wellId) { return confirmStop(wellId); },
    restartHistoryReplay(wellId) {
      monitoringMode = "historyReplay";
      const channel = channelFor("historyReplay");
      stopHistorySession(channel);
      clearChannel(channel, { keepWell: true });
      channel.status = "running";
      channel.paused = false;
      state.historyWellView = null;
      state.historyEventSpans = [];
      state.historyLifecycleNodes = [];
      publishActiveView();
      this.startWellMonitoring(wellId);
    },
    toggleMonitoredWell(wellId) {
      if (!wellId) return;
      const removing = state.monitoredWellIds.includes(wellId);
      const liveRuntime = state.wellRuntimeStates[wellId] || {};
      const replayRuntime = state.historyRuntimeStates[wellId] || {};
      const active = (value) => value?.isRunning
        || value?.isBackendRunning
        || ["connected", "connecting", "reconnecting", "catchingUp"].includes(value?.status)
        || ["Running", "Recovering", "Stopping"].includes(value?.backendRuntimeStatus);
      if (removing && (active(liveRuntime) || active(replayRuntime))) return false;
      const monitored = removing
        ? state.monitoredWellIds.filter((item) => item !== wellId)
        : [...state.monitoredWellIds, wellId];
      state.monitoredWellIds = monitored;
      state.alerts = filterAlertsByMonitoredWells(state.alerts, monitored);
      emit();
      api(state.token, "/auth/selected-wells", { method: "PUT", body: { selectedWellIds: monitored } })
        .catch(() => undefined);
      return true;
    },
    async acknowledgeWarningEvent(warningId, comment, action = "acknowledge") {
      const result = await api(state.token, `/warnings/events/${encodeURIComponent(String(warningId))}/acknowledge`, {
        method: "POST",
        body: { action: action || "acknowledge", comment: comment || "" },
      });
      await refreshAlerts();
      return result;
    },
    async loadWarningEventDetail(eventId, before, signal) {
      if (!eventId) return null;
      return api(
        state.token,
        `/warnings/events/${encodeURIComponent(String(eventId))}/detail${before ? `?${new URLSearchParams({ beforeSampleTime: before.sampleTime, beforeFrameId: String(before.frameId) })}` : ''}`,
        { timeoutMs: 60000, signal },
      );
    },
    async loadWarningEventTrend(eventId, before, signal) {
      if (!eventId) return null;
      return api(state.token,
        `/warnings/events/${encodeURIComponent(String(eventId))}/trend${before ? `?${new URLSearchParams({ beforeSampleTime: before.sampleTime, beforeFrameId: String(before.frameId) })}` : ''}`,
        { timeoutMs: 60000, signal });
    },
    async stopReplaySession(sessionCode) {
      if (!sessionCode) return;
      return api(state.token, `/monitoring/sessions/by-code/${encodeURIComponent(sessionCode)}/stop`, {
        method: "POST",
        timeoutMs: 60000,
      });
    },
    async resetReferenceBaseline() {
      const well = selectedWell();
      if (!well) return;
      await api(state.token, `/realtime/wells/${encodeURIComponent(well.wellId)}/baseline/reset`, { method: "POST", timeoutMs: 60000 });
      const channel = channelFor(activeViewMode);
      channel.rows = [];
      rebuildSelectedView(activeViewMode);
      emit();
    },
    async saveOutletSignalSemantic(value) {
      await api(state.token, "/system/settings/outlet_signal_semantic", {
        method: "PUT",
        body: { key: "outlet_signal_semantic", value },
      });
    },
    async loadOutletSignalSemantic() {
      const payload = await api(state.token, "/system/settings");
      const row = (payload.settings || []).find(item => item.key === 'outlet_signal_semantic');
      return row?.value || null;
    },
    async changePassword(oldPassword, newPassword, confirmPassword) {
      const result = await api(state.token, "/auth/change-password", {
        method: "POST",
        body: { oldPassword, newPassword, confirmPassword },
      });
      writeLocal(TOKEN_KEY, '');
      writeLocal(USER_KEY, '');
      destroy();
      window.location.reload();
      return result;
    },
    async logout() {
      try {
        await api(state.token, "/auth/logout", { method: "POST" });
      } catch {
        /* 会话注销失败也继续本地清理 */
      }
      writeLocal(TOKEN_KEY, "");
      writeLocal(USER_KEY, "");
      destroy();
    },
    destroy,
  };

  function destroy() {
    destroyed = true;
    Object.values(channels).forEach((channel) => {
      channel.controller?.abort();
      if (channel.flushTimer) clearTimeout(channel.flushTimer);
      channel.flushTimer = null;
    });
    timers.forEach(clearInterval);
    timers = [];
  }

  return {
    runtime,
    async init() {
      if (startPromise) return startPromise;
      if (!state.token) return false;
      startPromise = (async () => {
        try {
          const me = await api(state.token, "/auth/me");
          state.user = me.user;
          writeLocal(USER_KEY, JSON.stringify(me.user || null));
          state.monitoredWellIds = [...(me.user?.selectedWellIds || [])];
          emit();
        } catch (error) {
          if (error.code === 401) {
            writeLocal(TOKEN_KEY, "");
            state.token = "";
            return false;
          }
          // 后端暂不可达：不进入演示数据，直接报告连接失败。
          startPromise = null;
          throw error;
        }
        await start();
        return true;
      })();
      return startPromise;
    },
    async login(username, password) {
      const data = await api(null, "/auth/login", { method: "POST", body: { username, password } });
      state.token = data.accessToken;
      state.user = data.user;
      writeLocal(TOKEN_KEY, data.accessToken);
      writeLocal(USER_KEY, JSON.stringify(data.user || null));
      state.monitoredWellIds = [...(data.user?.selectedWellIds || [])];
      emit();
      await start();
      return runtime;
    },
    subscribe,
  };
}
