import { mergeAlertSources, persistedEventAlert } from "../../../src/app/lib/persistedEventAlerts";
import { parseSourceDateMs, formatSourceTime, formatSourceDateTime } from "../../../src/app/lib/sourceTime";
import LoginPage from "./LoginPage";
import { themeColor, themeChart } from "./theme";
import { stableNiceExtent } from "./chartAxis.js";
import "./theme.css";
import React, { useState, useEffect, useMemo, useRef } from "react";
import "./runtime.css";
import * as echarts from "echarts";
import HydraulicOverview from "./HydraulicOverview";
import EngineeringDrawing, { casingRows, bhaRows } from "./EngineeringDrawing";
import { engineeringDataChecks } from "./engineeringDataChecks.js";
import { EventLane } from "./EventLane";
import { projectWarningLevelCurve, latestWarningSample } from "./eventLevelCurve.js";
import { monitoringRows, monitoringWindowEnd, monitoringPoints, monitoringPointAt, createMonitoringWindow, freezeMonitoringWindow, windowTimeAt } from "./monitoringChart.js";
import { canonicalEventId, canonicalEventRows, chartClockTicks, eventTrendPoints, eventRelativeMinute, eventStatusLabel, eventCurrentLevel, eventPresentation, eventStartTime, eventEndTime, eventDurationLabel, eventIsEnded as isEventEnded } from "./eventWorkspace";
import { EventRail, EventChronology } from "./EventTimeline";
import { EventDetailHeader } from "./EventDetailHeader";
import { ReviewDialog } from "./ReviewDialog";
import { ConnectionSettings, PasswordSettings, SoundSettings } from "./SettingsPanels";
import AnnotationWorkspace from "./AnnotationWorkspace";
import { removeWellRanges } from "./displayRanges.js";
import { buildParameterProgression, buildEventStages, ParameterProgressionCards, EventStagesList, EvidenceComparisonCards, stageClock } from "./EventProcess";
import { readEventMetric, buildEventReferenceLines } from "./eventMeasurements.js";
import { referenceComparisonValue, referenceExpectedValue, referenceSiToDisplay, referenceSessionIdentity, appendReferenceSample } from "./referenceMeasurements.js";
import { eventMatchesSelection, detailMatchesSelection, formalEventLevel, projectHistoryReplayAlerts, resolveRuntimeEvent, selectEventTrendDefinitions } from "./eventSelection";
import { liveWells, wellChartGroups } from "./wellData";
import { toPng } from "html-to-image";
import {
  Moon,
  Sun,
  CaretDown,
  ArrowRight,
  ArrowLeft,
  Warning,
  CheckCircle,
  Clock,
  MagnifyingGlass,
  SlidersHorizontal,
  ArrowsOut,
  X,
  Play,
  Pause,
  Stop,
  DownloadSimple,
  Plus,
  GearSix,
  SpeakerHigh,
  Broadcast,
  CaretRight,
  ArrowCounterClockwise,
  Check,
  PencilSimple,
  Funnel,
  SignOut,
} from "@phosphor-icons/react";

const blue = "#195bd7",
  ink = "#19324f";
const designGroups = [
  {
    name: "流量",
    sub: "FLOW",
    series: [
      {
        name: "入口流量",
        unit: "L/s",
        v: 52.2,
        range: [0, 80],
        color: blue,
        base: 51.6,
      },
      {
        name: "出口流量",
        unit: "%",
        v: 42.5,
        range: [0, 100],
        color: "#8053b2",
        base: 38.1,
        dash: true,
      },
    ],
  },
  {
    name: "池体积",
    sub: "PIT VOLUME",
    series: [
      {
        name: "总池体积",
        unit: "m³",
        v: 102.1,
        range: [96, 106],
        color: "#07828d",
        base: 98,
      },
    ],
  },
  {
    name: "压力",
    sub: "PRESSURE",
    series: [
      {
        name: "立管压力",
        unit: "MPa",
        v: 22.2,
        range: [0, 35],
        color: ink,
        base: 21.7,
      },
      {
        name: "套管压力",
        unit: "MPa",
        v: 0,
        range: [0, 10],
        color: "#8053b2",
        base: 0,
        dash: true,
      },
    ],
  },
  {
    name: "钻进载荷",
    sub: "DRILLING LOAD",
    series: [
      {
        name: "钻压",
        unit: "kN",
        v: 229,
        range: [0, 400],
        color: "#295c91",
        base: 207,
      },
      {
        name: "悬重",
        unit: "kN",
        v: 1161,
        range: [800, 1600],
        color: "#b96d28",
        base: 1170,
        dash: true,
      },
    ],
  },
  {
    name: "旋转参数",
    sub: "ROTARY",
    series: [
      {
        name: "转速",
        unit: "rpm",
        v: 165,
        range: [0, 250],
        color: "#8053b2",
        base: 155,
      },
      {
        name: "扭矩",
        unit: "kN·m",
        v: 6.1,
        range: [0, 15],
        color: "#b96d28",
        base: 5.9,
        dash: true,
      },
    ],
  },
  {
    name: "气测",
    sub: "GAS",
    series: [
      {
        name: "全烃",
        unit: "%",
        v: 3.4,
        range: [0, 10],
        color: "#2c865c",
        base: 2.7,
      },
    ],
  },
];
const tLabel = (t) => {
  const n = 46 + Math.floor(t);
  return `${n >= 60 ? "01" : "00"}:${String(n % 60).padStart(2, "0")}`;
};
const staticAxisTime = (minutes) => {
  const totalSeconds = Math.round((46 + minutes) * 60);
  const hours = Math.floor(totalSeconds / 3600) % 24;
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};
function samples(s, seed = 0) {
  return Array.from({ length: 121 }, (_, i) => {
    let p = i / 120;
    let growth = s.name === "总池体积" ? Math.max(0, (p - 0.38) / 0.62) : p;
    let amplitude =
      s.name === "套管压力"
        ? 0
        : s.name === "总池体积"
          ? 0.055
          : (s.range[1] - s.range[0]) * 0.03;
    let v =
      s.base +
      (s.v - s.base) * growth +
      Math.sin(i * 0.31 + seed) * amplitude * Math.sin(Math.PI * p) +
      Math.sin(i * 1.1 + seed) * amplitude * 0.22 * Math.sin(Math.PI * p);
    return [v, i / 4];
  });
}
const finite = (value, fallback = 0) =>
  value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback;
const lastFinite = (rows, key, fallback = 0) => {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i]?.[key] != null && rows[i]?.[key] !== '' && Number.isFinite(Number(rows[i][key]))) return Number(rows[i][key]);
  }
  return fallback;
};
// 泳道数据点的 x 坐标用"真实相对分钟"（相对窗口最后一帧），而不是索引
// 均匀分布：事件线/事件轨道/时间轴都用真实时间线性映射，索引分布会让
// tooltip 时间与事件时间错位（采样不均匀时漂移更大）。
const selectedRuntimeWell = (runtime) =>
  runtime?.wells?.find((item) => item.wellId === runtime.selectedWellId) ||
  runtime?.wellInfo ||
  runtime?.wells?.[0] ||
  null;
const runtimeOperation = (runtime) => {
  const current = runtime?.selectedWellView?.currentData || runtime?.currentData;
  return (
    current?.condition ||
    current?.operationDetail ||
    current?.operationCategory ||
    runtime?.selectedWellView?.cycleInfo?.shortLabel ||
    "工况待识别"
  );
};
const sourceTimeMs = (value) => parseSourceDateMs(value) ?? Number.NaN;
const displayTime = (value, includeSeconds = true) => {
  if (!value) return "--:--:--";
  if (value instanceof Date) {
    const clock = formatSourceTime(value);
    return includeSeconds ? clock : clock.slice(0, 5);
  }
  // 后端时间字符串一律原样取字面时间（显示多少就是多少，绝不做时区换算）；
  // 解析失败的值原样返回，不做任何猜测。
  const text = String(value);
  const match = text.match(/(\d{2}:\d{2})(:\d{2})?/);
  if (match) return includeSeconds ? match[1] + (match[2] || ":00") : match[1];
  return text;
};
const LIFECYCLE_STATE_LABELS = {
  open: "首次识别", opened: "首次识别", tracking: "持续跟踪", observing: "观察",
  watch: "观察", hold: "保持观察", recovery: "恢复观察", recovering: "恢复观察",
  resolved: "恢复结束", closed: "事件关闭", closedunresolved: "关闭未解除",
};
const LIFECYCLE_TRANSITION_LABELS = {
  open: "预警中", opened: "预警中", tracking: "持续跟踪", observing: "观察",
  watch: "观察", hold: "保持观察", recovery: "恢复观察", recovering: "恢复观察",
  resolved: "恢复正常", closed: "事件关闭", closedunresolved: "关闭未解除",
};
const lifecycleStageLabel = (eventName) => {
  const raw = String(eventName || "").trim();
  if (!raw) return "生命周期变化";
  const key = raw.toLowerCase().replace(/[\s_-]/g, "");
  if (LIFECYCLE_STATE_LABELS[key]) return LIFECYCLE_STATE_LABELS[key];
  // Transition records are named `from_to_to` (`watch_to_open`). Detector enums
  // must never reach the operator, so translate both ends.
  const parts = raw
    .toLowerCase()
    .split(/_?to_?/)
    .map((part) => part.replace(/[\s_-]/g, ""))
    .filter(Boolean);
  if (
    parts.length === 2 &&
    LIFECYCLE_TRANSITION_LABELS[parts[0]] &&
    LIFECYCLE_TRANSITION_LABELS[parts[1]]
  ) {
    return `${LIFECYCLE_TRANSITION_LABELS[parts[0]]} → ${
      LIFECYCLE_TRANSITION_LABELS[parts[1]]
    }`;
  }
  return "生命周期变化";
};
const eventParameterLabel = (alert) => {
  if (!alert) return "参数异常";
  const primary = String(alert.primaryParameter || "").trim();
  if (primary) return primary;
  const signal = Array.isArray(alert.activeSignals) ? alert.activeSignals.find(Boolean) : "";
  if (signal) return String(signal).replace(/_/g, " ");
  return String(alert.title || alert.message || "参数异常").replace(/[。！]$/, "");
};
const trendValue = (row, key) => {
  if (!row || !key) return Number.NaN;
  const aliases = {
    inletFlow: ["inletFlow", "inlet_flow", "flowIn", "flow_in"],
    outletFlow: ["outletFlow", "outlet_flow", "flowOut", "flow_out"],
    pitVolume: ["pitVolume", "pit_volume", "totalPitVolume", "total_pit_volume_m3"],
    standpipePressure: ["standpipePressure", "standpipe_pressure", "standpipePressureMpa", "standpipe_pressure_mpa", "spp"],
    casingPressure: ["casingPressure", "casing_pressure", "casingPressureMpa", "casing_pressure_mpa"],
    outletDensity: ["outletDensity", "outlet_density", "mudDensityOut", "mud_density_out"],
    inletDensity: ["inletDensity", "inlet_density", "mudDensityIn", "mud_density_in"],
    wob: ["wob", "weightOnBit", "weight_on_bit"],
    hookLoad: ["hookLoad", "hook_load"],
    rotaryRpm: ["rotaryRpm", "rotary_rpm", "rpm"],
    torque: ["torque"],
    totalGas: ["totalGas", "total_gas", "gas"],
  }[key] || [key];
  for (const alias of aliases) {
    const raw = row[alias];
    const value = raw === null || raw === undefined || raw === "" ? NaN : Number(raw);
    if (Number.isFinite(value)) return value;
  }
  return Number.NaN;
};
const evidenceMetric = readEventMetric;
const toDatetimeLocalInput = (value) => {
  if (!value) return "";
  const text = String(value).replace("T", " ");
  const match = text.match(/^(\d{4}-\d{2}-\d{2})[ ](\d{2}:\d{2})(?::\d{2})?/);
  return match ? `${match[1]}T${match[2]}` : String(value).slice(0, 16);
};
const isLiveIncident = (alert) => {
  if (!alert || isEventEnded(alert)) return false;
  const state = String(alert.lifecycleStatus || alert.eventState || "").trim().toLowerCase();
  const current = finite(alert.currentBackendLevel ?? alert.backendLevel, 0);
  const peak = finite(alert.peakBackendLevel, current);
  return current >= 2 || (peak >= 2 && ["open", "hold", "recovery", "recovering", "watch", "active"].includes(state));
};
const eventIdsEquivalent = (left, right) => {
  const a = String(left || "").trim();
  const b = String(right || "").trim();
  if (!a || !b) return false;
  if (a === b) return true;
  // Lifecycle projection IDs are session-scoped; alert queue IDs may carry
  // the well key as a client merge prefix. Compare the canonical suffix too.
  return a.endsWith(`:${b}`) || b.endsWith(`:${a}`);
};
const eventDisplayLevel = (alert) => {
  return formalEventLevel(alert);
};
export const detailGroups = (detail, fallbackGroups, alert, fallbackTrend = []) => {
  const detailTrend = Array.isArray(detail?.trend) ? detail.trend : [];
  const trend = detailTrend.length ? detailTrend : (Array.isArray(fallbackTrend) ? fallbackTrend : []);
  if (!trend.length) return [];
  const frame = detail?.latestFrame || {};
  // Colour/identity stay aligned with the monitoring lanes when a matching lane
  // exists, but the points always come from the persisted event window: the
  // live chart groups carry no history whenever no realtime session is running.
  const designSeries = new Map();
  (fallbackGroups || []).forEach((group) =>
    (group.series || []).forEach((series) => {
      if (series?.name) designSeries.set(series.name, series);
    }),
  );
  const groupsByName = new Map();
  selectEventTrendDefinitions(alert).forEach((definition) => {
    // A valve-opening proxy is a relative return indicator, not a flow rate;
    // label and unit must follow the persisted frame contract.
    const label = definition.label;
    const unit =
      definition.key === "outletFlow"
        ? frame.outletUnit || definition.unit
        : definition.key === "inletFlow"
          ? frame.inletUnit || definition.unit
          : definition.unit;
    const design =
      designSeries.get(definition.label) || designSeries.get(label);
    const points = eventTrendPoints(trend, row => trendValue(row, definition.key), { preserveGaps: true });
    const measurements = points.filter(point => point.value !== null && Number.isFinite(point.value));
    if (!measurements.length) return;
    const series = {
      name: label,
      unit,
      color: design?.color || definition.color,
      dash: definition.dash ?? design?.dash,
      references: buildEventReferenceLines(detail?.evidenceComparisons, definition, trend, unit),
      v: measurements.at(-1).value,
      points,
    };
    const existing = groupsByName.get(definition.groupName);
    if (existing) {
      existing.series.push(series);
      return;
    }
    groupsByName.set(definition.groupName, {
      name: definition.groupName,
      sub: definition.groupSub,
      series: [series],
    });
  });
  return [...groupsByName.values()];
};
const eventWindowTrend = (alert, rows) => {
  const source = Array.isArray(rows) ? rows : [];
  if (!source.length) return [];
  const start = sourceTimeMs(alert?.startTime || alert?.time);
  const end = sourceTimeMs(alert?.endTime || alert?.lastTime);
  if (!Number.isFinite(start)) return source;
  return source.filter((row) => {
    const time = sourceTimeMs(row?.sampleTime || row?.time || row?.timestamp);
    if (!Number.isFinite(time) || time < start) return false;
    return !Number.isFinite(end) || time <= end;
  });
};
const baselineValue = (channel, value, outletUnit = "%", outletSemantic = "ValveOpeningProxy") => {
  const numeric = referenceSiToDisplay(channel, value, outletUnit, outletSemantic);
  if (numeric == null) return "—";
  switch (channel) {
    case "standpipe_pressure":
    case "casing_pressure":
      return `${numeric.toFixed(2)} MPa`;
    case "outlet_flow":
      // 后端参考库中的出口通道数值已是现场显示口径（% 或 L/s），不再做 m³/s 换算。
      return `${numeric.toFixed(2)} ${outletUnit}`;
    case "outlet_density":
      return `${numeric.toFixed(2)} g/cm³`;
    case "total_pit_volume":
      return `${numeric.toFixed(2)} m³`;
    default:
      return numeric.toFixed(2);
  }
};
const baselineState = (channel) => {
  if (channel.frozen || channel.state === "Quarantine") return "隔离 · 质量异常";
  if (channel.ready) return "有效";
  return channel.state === "Candidate" ? "候选积累" : channel.state || "暂无参考";
};
function runtimeGroups(runtime, window, frozen = null) {
  const view = runtime?.selectedWellView;
  const current = view?.currentData || runtime?.currentData || {};
  const rangeCurrent = frozen?.currentData ?? current;
  const flow = frozen?.flow ?? monitoringRows(runtime);
  const pressure = frozen?.pressure ?? monitoringRows(runtime, "pressureHistory");
  const points = (rows, key) => monitoringPoints(rows, key, window);
  const outletUnit = current.outletUnit || "—";
  const groups = [
    {
      name: "流量",
      sub: "FLOW",
      series: [
        {
          name: "入口流量",
          unit: "L/s",
          v: finite(current.flowIn, null),
          range: [0, 80],
          color: blue,
          base: lastFinite(flow, "flowIn", 0),
          points: points(flow, "flowIn"),
        },
        {
          name:
            current.outletSemantic === "ValveOpeningProxy"
              ? "出口流量"
              : "出口流量",
          unit: outletUnit,
          v: finite(current.flowOut, null),
          range: outletUnit === "%" ? [0, 100] : [0, 80],
          color: "#8053b2",
          base: lastFinite(flow, "flowOut", 0),
          dash: true,
          points: points(flow, "flowOut"),
        },
      ],
    },
    {
      name: "池体积",
      sub: "PIT VOLUME",
      series: [
        {
          name: "总池体积",
          unit: "m³",
          v: finite(current.pitVolume, null),
          range: [
            Math.max(0, Math.floor(finite(rangeCurrent.pitVolume, 100) - 6)),
            Math.ceil(finite(rangeCurrent.pitVolume, 100) + 4),
          ],
          color: "#07828d",
          base: lastFinite(flow, "pitVolume", 0),
          points: points(flow, "pitVolume"),
        },
      ],
    },
    {
      name: "压力",
      sub: "PRESSURE",
      series: [
        {
          name: "立管压力",
          unit: "MPa",
          v: finite(current.spp, null),
          range: [0, 35],
          color: ink,
          base: lastFinite(pressure, "spp", 0),
          points: points(pressure, "spp"),
        },
        {
          name: "套管压力",
          unit: "MPa",
          v: finite(current.casingPressure, null),
          range: [0, 10],
          color: "#8053b2",
          base: lastFinite(pressure, "casingPressure", 0),
          dash: true,
          points: points(pressure, "casingPressure"),
        },
      ],
    },
    {
      name: "钻进载荷",
      sub: "DRILLING LOAD",
      series: [
        {
          name: "钻压",
          unit: "kN",
          v: finite(current.wob, null),
          range: [0, 400],
          color: "#295c91",
          base: lastFinite(flow, "wob", 0),
          points: points(flow, "wob"),
        },
        {
          name: "悬重",
          unit: "kN",
          v: finite(current.hookLoad, null),
          range: [0, 1600],
          color: "#b96d28",
          base: lastFinite(flow, "hookLoad", 0),
          dash: true,
          points: points(flow, "hookLoad"),
        },
      ],
    },
    {
      name: "旋转参数",
      sub: "ROTARY",
      series: [
        {
          name: "转速",
          unit: "rpm",
          v: finite(current.rpm, null),
          range: [0, 250],
          color: "#8053b2",
          base: lastFinite(flow, "rpm", 0),
          points: points(flow, "rpm"),
        },
        {
          name: "扭矩",
          unit: "kN·m",
          v: finite(current.torque, null),
          range: [0, 15],
          color: "#b96d28",
          base: lastFinite(flow, "torque", 0),
          dash: true,
          points: points(flow, "torque"),
        },
      ],
    },
    {
      name: "气测",
      sub: "GAS",
      series: [
        {
          name: "全烃",
          unit: current.totalGasUnit || "原始值",
          v: finite(current.totalGas, null),
          range: [0, 10],
          color: "#2c865c",
          base: lastFinite(flow, "totalGas", 0),
          points: points(flow, "totalGas"),
        },
      ],
    },
  ];
  // 完全没有数据（回放未开始 / 等待接入）时，数值与参考线一律置空：
  // 泳道留白、读数显示 “—”，绝不回落演示曲线或伪造 0.0。
  if (!flow.length && !pressure.length && !frozen) {
    return groups.map((group) => ({
      ...group,
      series: group.series.map((s) => ({ ...s, v: null, base: null })),
    }));
  }
  return frozen ? groups.map((group) => ({ ...group, series: group.series.map((series) => ({ ...series, freezeScale: true })) })) : groups;
}
function seriesValueAt(s, seed, pos) {
  if (s.points?.length) {
    // 兼容对象式点（监测泳道）与数组式点（演示/事件页）。
    const minuteAt = (index) => (Array.isArray(s.points[index]) ? (index / (s.points.length - 1)) * 30 : s.points[index]?.minute);
    const valueAt = (index) => (Array.isArray(s.points[index]) ? s.points[index][0] : s.points[index]?.value);
    let index = 0;
    let bestGap = Number.POSITIVE_INFINITY;
    for (let i = 0; i < s.points.length; i += 1) {
      const gap = Math.abs((minuteAt(i) ?? Number.NaN) - pos);
      if (Number.isFinite(gap) && gap < bestGap) {
        bestGap = gap;
        index = i;
      }
    }
    return valueAt(index);
  }
  return samples(s, seed)[Math.min(120, Math.round(pos * 4))][0];
}
/**
 * A value axis must receive a finite, strictly increasing extent. An empty or
 * inverted pair (single sample, all-equal window, missing configured range)
 * makes ECharts throw inside `setOption`, and a throw during render unmounts
 * the whole monitoring page — so every computed pair passes through this guard.
 */
function safeExtent(low, high, fallback = 0) {
  let min = Number(low);
  let max = Number(high);
  if (!Number.isFinite(min)) min = fallback;
  if (!Number.isFinite(max)) max = fallback + 1;
  if (!(max > min)) {
    const half = Math.max(Math.abs(max) * 0.12, Math.abs(min) * 0.12, 1);
    min -= half;
    max += half;
  }
  return [min, max];
}
/** Axis ticks and readouts never carry more than two decimals. */
function formatTick(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "";
  return String(Number(numeric.toFixed(2)));
}
/** Depths read at metre resolution everywhere, matching the design sheets. */
function formatDepth(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric).toLocaleString("zh-CN") : "—";
}
function extentProps(low, high, fallback = 0) {
  const [min, max] = safeExtent(low, high, fallback);
  return { min, max };
}
function intervalOf(low, high, split = 4) {
  const [min, max] = safeExtent(low, high);
  const next = (max - min) / Math.max(1, split);
  return Number.isFinite(next) && next > 0 ? next : 1;
}
function alertTimestamp(date, time) {
  const day = String(date || "").slice(0, 10);
  const clock = String(time || "").match(/\d{2}:\d{2}(:\d{2})?/);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !clock) return Number.NaN;
  return sourceTimeMs(`${day} ${clock[0].length === 5 ? clock[0] + ":00" : clock[0]}`);
}
/** Elapsed time of an alert; an open event has no fabricated duration. */
function alertDurationText(alert) {
  const start = alertTimestamp(alert?.date, alert?.time);
  const end = alertTimestamp(alert?.lastDate || alert?.date, alert?.lastTime || alert?.time);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return "";
  const minutes = Math.max(1, Math.round((end - start) / 60000));
  if (minutes < 60) return minutes + " 分钟";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? hours + " 小时 " + rest + " 分钟" : hours + " 小时";
}
function clampText(value, limit = 34) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > limit ? text.slice(0, limit) + "…" : text;
}
/** List rows carry a short measured digest; the full narrative belongs to the detail view. */
function alertDigest(alert) {
  return ["历时 " + eventDurationLabel(alert), "当前 L" + eventCurrentLevel(alert)].join(" · ");
}
// 点形态兼容：监测泳道 {value, minute, time} 对象 / 事件页与演示 [value, minute] 数组。
const pointValueOf = (point) => {
  const raw = Array.isArray(point) ? point?.[0] : point?.value;
  return raw === null || raw === undefined || raw === "" ? Number.NaN : Number(raw);
};
function adaptiveSeriesRange(series) {
  const configured = safeExtent(series?.range?.[0], series?.range?.[1]);
  if (series?.fixedRange) return configured;
  const values = [
    ...(series?.points || []).map(pointValueOf),
    !series?.freezeScale && series?.v != null ? Number(series.v) : Number.NaN,
  ].filter(Number.isFinite);
  if (!values.length) return configured;
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (Math.abs(max - min) < 1e-9) {
    const [configuredLow, configuredHigh] = configured;
    if (configuredLow <= min && min <= configuredHigh && configuredHigh - configuredLow > 1e-9) {
      return configured;
    }
    const half = Math.max(Math.abs(max) * 0.12, 1);
    return safeExtent(Math.floor((max - half) * 10) / 10, Math.ceil((max + half) * 10) / 10, max);
  }
  // Headroom is derived from the wider of the data span and a slice of the
  // configured engineering span. The previous 6% only just cleared the data, so
  // a noisy signal filled its whole lane and its trend was unreadable.
  const dataSpan = max - min;
  const configuredSpan = configured[1] - configured[0];
  const pad = Math.max(
    dataSpan * 0.18,
    Number.isFinite(configuredSpan) && configuredSpan > 0 ? configuredSpan * 0.015 : 0,
  );
  min -= pad;
  max += pad;
  const step = Math.pow(10, Math.floor(Math.log10((max - min) / 4)));
  const factor = [1, 2, 2.5, 5, 10].find((candidate) => (max - min) / (step * candidate) <= 6) || 10;
  const niceStep = step * factor;
  if (!Number.isFinite(niceStep) || niceStep <= 0) return safeExtent(min, max);
  const [snappedMin, snappedMax] = stableNiceExtent(min, max, niceStep);
  return safeExtent(snappedMin, snappedMax);
}
function hasSeriesData(series) {
  return Boolean(
    (series?.points || []).some((point) => Number.isFinite(pointValueOf(point))) ||
      (series?.v != null && Number.isFinite(Number(series.v))),
  );
}
const MonitoringPointerContext = React.createContext(null);
function MonitoringGrid({ children, style, range }) {
  const [hover, setHover] = useState(null);
  const pointer = useRef(null);
  return (
    <MonitoringPointerContext.Provider value={pointer}>
    <div
      className="monitor-grid"
      style={{ ...style, "--cursor-y": hover ? `${hover.y}px` : undefined }}
      data-cursor={hover ? "on" : "off"}
      onMouseMoveCapture={(event) => {
        const grid = event.currentTarget;
        const plot = grid.querySelector(".channel .plot");
        if (!plot) return;
        const bounds = plot.getBoundingClientRect();
        const fraction = (event.clientY - bounds.top) / bounds.height;
        if (fraction < 0 || fraction > 1) { pointer.current = null; setHover(null); return; }
        pointer.current = 30 - range + fraction * range;
        setHover({ fraction, y: event.clientY - grid.getBoundingClientRect().top + grid.scrollTop });
      }}
      onMouseLeave={() => { pointer.current = null; setHover(null); }}
    >
      {children(hover ? 30 - range + hover.fraction * range : null)}
    </div>
    </MonitoringPointerContext.Provider>
  );
}
function Plot({
  series = designGroups[0].series,
  vertical = false,
  event = true,
  range = 30,
  compact = false,
  reference = false,
  cursor = null,
  fineGrid = true,
  eventAt = 24,
  timeLabels = null,
  referencePoints = null,
  monitoringWindow = null,
}) {
  const chartTheme = document.documentElement.dataset.theme;
  const ref = useRef(null);
  const [plotHeight, setPlotHeight] = useState(0);
  const monitoringPointer = React.useContext(MonitoringPointerContext);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const chart = echarts.getInstanceByDom(element) || echarts.init(element, null, { renderer: "svg" });
    const ro = new ResizeObserver((entries) => {
      chart.resize();
      const height = Math.round(entries[0]?.contentRect.height || 0);
      setPlotHeight(previous => previous === height ? previous : height);
    });
    ro.observe(element);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, []);
  useEffect(() => {
    const chart = echarts.getInstanceByDom(ref.current) || echarts.init(ref.current, null, { renderer: "svg" });
    // One extent per series per render: an invalid pair must never reach the axis.
    const axisRanges = series.map((source) => {
      const s = source.references?.length ? { ...source, points: [...(source.points || []), ...source.references.flatMap(item => item.points)] } : source;
      return adaptiveSeriesRange(reference
      ? { ...s, points: [...(s.points || []), ...(referencePoints || []), ...(s.base == null ? [] : [[s.base, 0]])] }
      : s);
    });
    // 原始点集（tooltip 回查该点的真实采样时间用）：
    // 监测泳道是 {value, minute, time} 对象，事件页/演示是 [value, minute] 数组。
    const rawSeries = series.map((s, i) => (Array.isArray(s.points) ? s.points : samples(s, i)));
    const sourceTimes = (rawSeries[0] || []).map(point => sourceTimeMs(point?.time)).filter(Number.isFinite);
    const axisShowsSeconds = !vertical && sourceTimes.length > 1 && Math.max(...sourceTimes) - Math.min(...sourceTimes) < 300_000;
    const valueOf = (p) => (Array.isArray(p) ? p[0] : p.value);
    const minuteOf = (p) => (Array.isArray(p) ? p[1] : p.minute);
    // 轴刻度/tooltip 时间统一按"真实分钟 → 该分钟最近的采样点时间"对齐:
    // 此前 tLabel 是演示假时钟(00:46 起算)、索引插值在采样不均匀时漂移,
    // 与事件轨道的真实时间对不上。对象式点自带真实时间;数组式点用传入的
    // timeLabels 按序配对。（必须定义在 rawSeries 之后、且与 echarts 调用
    // 同处一个作用域。）
    const labelPairs = (() => {
      const base = rawSeries[0] || [];
      const pairs = [];
      for (let i = 0; i < base.length; i += 1) {
        const point = base[i];
        const minute = Array.isArray(point) ? point[1] : point?.minute;
        const text = Array.isArray(point)
          ? String(timeLabels?.[i] || "")
          : (formatSourceTime(point?.time) || '').slice(0, axisShowsSeconds ? 8 : 5);
        if (Number.isFinite(minute) && text) pairs.push({ minute, text });
      }
      return pairs;
    })();
    const fmtTime = (minute) => {
      if (!labelPairs.length) return tLabel(minute);
      let best = labelPairs[0];
      let bestGap = Number.POSITIVE_INFINITY;
      for (const pair of labelPairs) {
        const gap = Math.abs(pair.minute - minute);
        if (gap < bestGap) {
          bestGap = gap;
          best = pair;
        }
      }
      return best.text;
    };
    const windowRange = Number.isFinite(Number(range)) && Number(range) > 0 ? Number(range) : 30;
    const windowAxis = extentProps(30 - windowRange, 30);
    const windowInterval = intervalOf(30 - windowRange, 30, 6);
    // 同一泳道里的多个相关信号各占一条子轨道：叠画时两条曲线的坐标框完全重合，
    // 必然互相穿插，谁也读不出趋势。泳道仍然是「一个类别一条」，只是类别内部按
    // 信号分轨，标题行里的每个信号刻度也就对应到自己那条轨道。
    const bandCount = Math.max(1, series.length);
    const bandGap = bandCount > 1
      ? vertical ? 1.5 : Math.min(100 / (bandCount * 1.5), 4800 / Math.max(plotHeight || ref.current?.clientHeight || 1, 1))
      : 0;
    const bandSpan = (100 - bandGap * (bandCount - 1)) / bandCount;
    const bandOffset = (index) => index * (bandSpan + bandGap);
    const grids = Array.from({ length: bandCount }, (_, index) => (vertical
      ? { left: `${bandOffset(index)}%`, width: `${bandSpan}%`, top: 0, bottom: 0 }
      : { top: `${bandOffset(index)}%`, height: `${bandSpan}%`, left: 48, right: series.length > 1 ? 50 : 20 }));
    let options = {
      animation: false,
      textStyle: {
        fontFamily: "Segoe UI, Microsoft YaHei, sans-serif",
        fontSize: 10,
        color: "#728196",
      },
      grid: grids,
      // GitHub/Grafana 式悬浮读数：axis 触发，悬停在泳道任意位置即可读数；
      // 不画竖向指示线（与曲线交点视觉混乱），只在每条曲线上显示悬浮圆点。
      tooltip: {
        trigger: "axis",
        hideDelay: 0,
        axisPointer: { type: "none", axis: vertical ? "y" : "x", snap: false },
        confine: true,
        backgroundColor: "#fff",
        borderColor: "#d9dfe6",
        padding: [6, 10],
        textStyle: { fontSize: 12, color: ink },
        formatter: (ps) => {
          // 垂直泳道的每条信号绑定独立值轴，axis 触发会按轴重复命中同一系列，
          // 按系列名去重后每个信号只保留一个提示项。
          const rows = Array.isArray(ps) ? ps : [ps];
          if (!rows.length) return "";
          if (vertical && rawSeries.some(points => points.some(point => !Array.isArray(point) && point?.time))) {
            const minute = monitoringPointer?.current ?? Number(rows[0].axisValue ?? rows[0].value?.[1]);
            const hovered = rawSeries.map(points => monitoringPointAt(points, minute));
            const sample = hovered.find(point => point?.time);
            const last = rawSeries.flat().findLast(point => point?.time);
            const clock = sample?.time || (monitoringWindow ? formatSourceDateTime(windowTimeAt(monitoringWindow, minute)) : last ? formatSourceDateTime(sourceTimeMs(last.time) + (minute - last.minute) * 60_000) : "");
            return `<b>${echarts.format.encodeHTML(formatSourceTime(clock))} CST</b><br/>` + series.map((s, index) => {
              const value = hovered[index]?.value;
              const reading = value == null || !Number.isFinite(Number(value)) ? "—" : fmtNum(value);
              const marker = rows.find(row => row.seriesIndex === index)?.marker || "";
              return `${marker}${echarts.format.encodeHTML(s.name)} &nbsp; ${reading} ${echarts.format.encodeHTML(s.unit || "")}`;
            }).join("<br/>");
          }
          const seen = new Set();
          const items = rows.filter((p) => {
            if (seen.has(p.seriesName)) return false;
            seen.add(p.seriesName);
            return true;
          });
          // 时间优先取悬浮数据点的真实采样时间（源时钟原样展示），
          // 演示数据无时间字段时退回坐标轴插值。
          const first = items[0];
          const source = rawSeries[first.seriesIndex]?.[first.dataIndex];
          const pointTime = !Array.isArray(source) && source?.time
            ? String(source.time).replace("T", " ").slice(11, 19) || String(source.time)
            : "";
          const header = pointTime
            || fmtTime(vertical ? first.value[1] : first.value[0]);
          return (
            `<b>${header} CST</b><br/>` +
            items
              .map(
                (p) =>
                  `${p.marker}${p.seriesName} &nbsp; ${fmtNum(vertical ? p.value[0] : p.value[1])} ${series[p.seriesIndex]?.unit || ""}`,
              )
              .join("<br/>")
          );
        },
      },
      xAxis: vertical
        ? series.map((s, i) => ({
            gridIndex: i,
            type: "value",
            ...extentProps(axisRanges[i][0], axisRanges[i][1]),
            show: true,
            axisLabel: { show: false },
            axisTick: { show: false },
            axisLine: { show: false },
            splitNumber: 4,
            splitLine: {
              show: true,
              lineStyle: { color: "#e8edf2", width: 0.8 },
            },
            minorTick: { show: false, splitNumber: 5 },
            minorSplitLine: {
              show: fineGrid,
              lineStyle: { color: "#f3f5f7", width: 0.5 },
            },
          }))
        : series.map((s, i) => ({
            gridIndex: i,
            type: "value",
            ...windowAxis,
            interval: windowInterval,
            axisLabel: {
              show: i === series.length - 1,
              color: "#667e96",
              formatter: fmtTime,
            },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { show: false },
          })),
      yAxis: vertical
        ? series.map((s, i) => ({
            gridIndex: i,
            type: "value",
            ...windowAxis,
            inverse: true,
            interval: windowInterval,
            axisLabel: { show: false },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: {
              show: true,
              lineStyle: { color: "#dee5ec", width: 0.8 },
            },
            minorTick: { show: false, splitNumber: 5 },
            minorSplitLine: {
              show: fineGrid,
              lineStyle: { color: "#f3f5f7", width: 0.5 },
            },
          }))
        : series.map((s, i) => ({
            gridIndex: i,
            type: "value",
            ...extentProps(axisRanges[i][0], axisRanges[i][1]),
            show: true,
            position: "left",
            interval: intervalOf(axisRanges[i][0], axisRanges[i][1], 4),
            name: s.unit,
            nameTextStyle: { fontSize: 10, color: s.color },
            axisLabel: { fontSize: 10, color: s.color, formatter: formatTick, hideOverlap: true },
            splitNumber: 4,
            splitLine: { show: true, lineStyle: { color: "#e9edf2" } },
            axisLine: { show: false },
          })),
      series: [
        ...series.map((s, i) => ({
        name: s.name,
        type: "line",
        sampling: !vertical && rawSeries[i].length > 800 ? "lttb" : undefined,
        connectNulls: false,
        data: rawSeries[i].map((p) =>
          vertical ? [valueOf(p), minuteOf(p)] : [minuteOf(p), valueOf(p)],
        ),
        xAxisIndex: i,
        yAxisIndex: i,
        showSymbol: rawSeries[i].length === 1,
        symbolSize: 5,
        symbol: "circle",
        lineStyle: {
          color: s.color,
          width: compact ? 1.6 : 1.9,
          type: s.dash ? "dashed" : "solid",
        },
        itemStyle: { color: s.color },
        emphasis: {
          focus: "none",
          scale: true,
          itemStyle: { borderColor: "#fff", borderWidth: 1.5 },
        },
        clip: true,
        markLine:
          event || (reference && !referencePoints?.length) || s.references?.length
            ? {
                silent: true,
                symbol: "none",
                label: { show: false },
                lineStyle: { color: "#b87a22", type: "dashed", width: 1 },
                data: [ ...(event || reference ? [
                      reference
                        ? { yAxis: s.base != null && Number.isFinite(Number(s.base)) ? Number(s.base) : null }
                        : vertical
                          ? { yAxis: eventAt }
                          : { xAxis: eventAt },
                    ].filter((item) => item.yAxis != null || !reference) : []),
                    ...(s.references || []).map(item => [
                      { coord: [item.points[0].minute, item.value],
                        label: { show: true, position: 'insideEndTop', formatter: `${item.caption} · ${item.observationClock}`, color: '#9a6a24', fontSize: 10 },
                        lineStyle: { color: '#b87a22', type: 'dashed', width: 1.2 } },
                      { coord: [item.points.at(-1).minute, item.value] },
                    ]),
                ],
              }
            : undefined,
        })),
        // 随时间演化的参考中心：按帧取历史基线值画阶梯线，未积累/失效段自然断开。
        ...(referencePoints?.length
          ? [
              {
                name: "参考中心",
                type: "line",
                step: "end",
                data: referencePoints.map((p) => [p[1], p[0]]),
                showSymbol: false,
                connectNulls: false,
                silent: true,
                z: 3,
                lineStyle: { color: "#b87a22", type: "dashed", width: 1.2 },
                itemStyle: { color: "#b87a22" },
              },
            ]
          : []),
      ],
    };
    try {
      chart.setOption(themeChart(options), { notMerge: !vertical, lazyUpdate: true });
    } catch (error) {
      // One malformed channel must never unmount the monitoring page.
      console.error("图表渲染失败，已跳过该通道：", error);
      try {
        chart.clear();
      } catch {
        /* the chart is already unusable; keep the page alive */
      }
    }
  }, [vertical, range, series, compact, event, reference, cursor, fineGrid, eventAt, series[0]?.points?.[0]?.time ? null : timeLabels, referencePoints, monitoringPointer, monitoringWindow, chartTheme, plotHeight]);
  return <div className="plot" ref={ref} />;
}
function Trajectory({ items }) {
  const chartTheme = document.documentElement.dataset.theme;
  const ref = useRef(null);
  useEffect(() => {
    const source =
      items === undefined
        ? [
            { measuredDepthM: 2600, inclinationDeg: 18.6, azimuthDeg: 112.4 },
            { measuredDepthM: 2650, inclinationDeg: 19.2, azimuthDeg: 113.1 },
            { measuredDepthM: 2700, inclinationDeg: 20.1, azimuthDeg: 113.8 },
            { measuredDepthM: 2750, inclinationDeg: 20.6, azimuthDeg: 114.2 },
            { measuredDepthM: 2814, inclinationDeg: 21, azimuthDeg: 114.7 },
          ]
        : items;
    const depths = source.length
      ? source.map((row) => finite(row.measuredDepthM))
      : [0];
    const inclinations = source.length
      ? source.map((row) => finite(row.inclinationDeg))
      : [0];
    const azimuths = source.length
      ? source.map((row) => finite(row.azimuthDeg))
      : [0];
    const c = echarts.init(ref.current, null, { renderer: "svg" });
    const trajectoryOption = themeChart({
        animation: false,
        textStyle: { fontFamily: "Segoe UI, Microsoft YaHei" },
        grid: { left: 65, right: 65, top: 65, bottom: 20 },
        legend: {
          top: 8,
          data: ["井斜", "方位"],
          textStyle: { color: "#667e96", fontSize: 11 },
        },
        xAxis: [
          {
            type: "value",
            min: 0,
            max: Math.max(
              30,
              ...inclinations.map((value) => Math.ceil(value / 5) * 5),
            ),
            name: "井斜 / °",
            nameTextStyle: { color: "#667e96" },
            nameLocation: "middle",
            nameGap: 25,
            position: "top",
            axisLabel: { color: "#195bd7", fontSize: 10, formatter: formatTick },
            splitLine: { lineStyle: { color: "#e5ebf1" } },
            axisLine: { show: false },
          },
          {
            type: "value",
            ...extentProps(
              Math.floor(Math.min(...azimuths, 0) / 10) * 10,
              Math.max(10, Math.ceil(Math.max(...azimuths) / 10) * 10),
            ),
            name: "方位 / °",
            nameTextStyle: { color: "#667e96" },
            nameLocation: "middle",
            nameGap: 25,
            axisLabel: { color: "#8053b2", fontSize: 10, formatter: formatTick },
            splitLine: { show: false },
            axisLine: { show: false },
          },
        ],
        yAxis: {
          type: "value",
          ...extentProps(Math.min(...depths), Math.max(...depths)),
          inverse: true,
          name: "MD / m",
          nameTextStyle: { color: "#667e96" },
          axisLabel: { fontSize: 10, color: "#71879c", formatter: formatDepth },
          splitLine: { lineStyle: { color: "#e5ebf1" } },
        },
        series: [
          {
            name: "井斜",
            type: "line",
            xAxisIndex: 0,
            data: source.map((row) => [
              finite(row.inclinationDeg),
              finite(row.measuredDepthM),
            ]),
            symbolSize: 5,
            lineStyle: { color: "#195bd7", width: 2 },
            itemStyle: { color: "#195bd7" },
          },
          {
            name: "方位",
            type: "line",
            xAxisIndex: 1,
            data: source.map((row) => [
              finite(row.azimuthDeg),
              finite(row.measuredDepthM),
            ]),
            symbolSize: 5,
            lineStyle: { color: "#8053b2", type: "dashed", width: 2 },
            itemStyle: { color: "#8053b2" },
          },
        ],
      });
    try {
      c.setOption(trajectoryOption);
    } catch (error) {
      console.error("测斜图渲染失败：", error);
    }
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      c.dispose();
    };
  }, [items, chartTheme]);
  return <div ref={ref} style={{ height: 390, width: "100%" }} />;
}
const pageNames = {
  overview: "总览",
  monitoring: "监测",
  alarms: "事件",
  event: "事件详情",
  history: "回放",
  baseline: "基线",
  wells: "井档案",
  engineering: "工程资料",
  wellbore: "井筒状态",
  display: "显示设置",
  settings: "系统设置",
  research: "离线标注",
  login: "登录",
};
function Badge({ level = 2, children }) {
  return (
    <span className={`badge l${level}`}>
      {children ||
        ["L0 无告警", "L1 观察", "L2 预警", "L3 告警", "L4 高风险"][level]}
    </span>
  );
}
function Button({
  children,
  onClick,
  primary = false,
  small = false,
  ...rest
}) {
  return (
    <button
      className={`${primary ? "primary" : ""} ${small ? "small" : ""}`}
      onClick={onClick}
      {...rest}
    >
      {children}
    </button>
  );
}
function Tabs({ items, value, onChange, panelId }) {
  const id = React.useId();
  return (
    <div className="tabs" role="tablist" aria-label="页面内容">
      {items.map((x, index) => (
        <button
          key={x}
          id={panelId ? `${panelId}-tab-${index}` : `${id}-${index}`}
          role="tab"
          aria-selected={value === x}
          aria-controls={panelId}
          tabIndex={value === x ? 0 : -1}
          className={value === x ? "active" : ""}
          onClick={() => onChange(x)}
          onKeyDown={event => {
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
              : event.key === 'ArrowRight' ? (index + 1) % items.length
              : event.key === 'ArrowLeft' ? (index + items.length - 1) % items.length : null;
            if (next === null) return;
            event.preventDefault();
            onChange(items[next]);
            event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus();
          }}
        >
          {x}
        </button>
      ))}
    </div>
  );
}
function Heading({ eyebrow, title, children, desc }) {
  return (
    <div className="heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}
function Stats({ items }) {
  return (
    <div className="stats">
      {items.map(([l, v, u]) => (
        <div key={l}>
          <span>{l}</span>
          <strong>
            {v}
            <small>{u}</small>
          </strong>
        </div>
      ))}
    </div>
  );
}
// 数值显示统一最多两位小数，去除尾零，避免长小数串。
function fmtNum(value) {
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  // Readings below 10 (density, torque, gas) need their second decimal to stay
  // meaningful; larger values stay compact. Never more than two decimals.
  if (Math.abs(n) < 10) return n.toFixed(2);
  return String(Number(n.toFixed(2)));
}
function MiniLegend({ series }) {
  return (
    <div className="legend">
      {series.map((s) => (
        <span key={s.name} style={{ color: themeColor(s.color) }}>
          <i style={{ borderTopStyle: s.dash ? "dashed" : "solid" }} />
          {s.name}
          <b>{fmtNum(s.v)}</b>
          <small>{s.unit}</small>
        </span>
      ))}
      {series.flatMap(s => (s.references || []).map(item => <span key={`${s.name}:${item.key}`} style={{ color: themeColor('#b87a22') }} title={`对应观测 ${item.observationClock}；只绘制已记录的比较窗口`}>
        <i style={{ borderTopStyle: 'dashed' }}/>{item.caption}<small>{item.observationClock}</small>
      </span>))}
    </div>
  );
}
function FormRow({ title, desc, children }) {
  return (
    <div className="form-row">
      <div>
        <b>{title}</b>
        {desc && <p>{desc}</p>}
      </div>
      <div className="field">{children}</div>
    </div>
  );
}
function WellMeasurementSummary({ runtime, selectedWell }) {
  const profile = runtime?.managedProfiles?.find(item => item.wellId === selectedWell?.databaseId);
  if (!profile) return <p className="inline-note">{runtime?.managedState?.status === 'loading' ? '正在读取当前井测量契约…' : '当前井测量契约暂不可用。'}</p>;
  const fields = [
    ['出口类型', profile.outletSignalType], ['出口单位', profile.outletSignalUnit], ['出口标定', profile.outletCalibrated ? '已标定' : '未标定'], ['出口版本', profile.outletProfileVersion],
    ['入口类型', profile.inletSignalType], ['入口单位', profile.inletSignalUnit], ['入口标定', profile.inletCalibrated ? '已标定' : '未标定'], ['入口版本', profile.inletProfileVersion], ['池体积标定标识', profile.pitCalibrationIdentity],
  ];
  return <section className="section"><h3>当前井测量契约 · {profile.wellName}</h3><p className="muted">现场检测采用井档案中的通道契约；通用系统设置不改变其物理语义。</p><dl>{fields.map(([label,value]) => <React.Fragment key={label}><dt>{label}</dt><dd>{value || '—'}</dd></React.Fragment>)}</dl><Button disabled={!runtime.openEditWell} onClick={() => runtime.openEditWell?.(profile.wellId)}>编辑井档案</Button></section>;
}
function Toggle({ initial = true, onChange, label = "切换设置" }) {
  const [yes, set] = useState(initial);
  return (
    <button
      role="switch"
      aria-checked={yes}
      aria-label={label}
      className={`toggle ${yes ? "on" : ""}`}
      onClick={() => {
        set(!yes);
        onChange?.(!yes);
      }}
    >
      <span />
    </button>
  );
}
export function App({
  runtime = null,
  initialPage = null,
  initialEventId = null,
  initialTab = null,
  initialDialog = null,
}) {
  const [signedOut, setSignedOut] = useState(
    () => !runtime && sessionStorage.getItem("wcs-signed-out") === "1",
  );
  const [monitorEnabled, setMonitorEnabled] = useState(() =>
    Object.fromEntries(liveWells.map((w) => [w.id, true])),
  );
  function logout() {
    if (runtime) {
      Promise.resolve(runtime.logout?.()).then(() => window.location.reload());
      return;
    }
    sessionStorage.setItem("wcs-signed-out", "1");
    setSignedOut(true);
    go("login");
  }
  function login() {
    sessionStorage.removeItem("wcs-signed-out");
    setSignedOut(false);
    go("overview");
  }
  const [theme, setTheme] = useState(() => {
    const t = localStorage.getItem("wcs-theme") || "light";
    document.documentElement.dataset.theme = t;
    document.documentElement.classList.toggle("dark", t === "dark");
    return t;
  });
  function toggleTheme() {
    const t = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = t;
    document.documentElement.classList.toggle("dark", t === "dark");
    localStorage.setItem("wcs-theme", t);
    setTheme(t);
  }
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [page, setPage] = useState(
    initialPage || location.hash.slice(1) || "monitoring",
  );
  const [range, setRange] = useState(() => [15, 30, 60, 90].includes(runtime?.monitoringWindowMinutes) ? runtime.monitoringWindowMinutes : 30);
  const [follow, setFollow] = useState(true);
  const [frozenMonitoring, setFrozenMonitoring] = useState(null);
  const sessionForWindow = page === "history" ? runtime?.historyRuntimeStates?.[runtime?.selectedWellId] : runtime?.wellRuntimeStates?.[runtime?.selectedWellId];
  const monitoringIdentity = `${runtime?.selectedWellId || ""}:${page}:${sessionForWindow?.sessionCode || ""}`;
  const frozen = !follow && frozenMonitoring?.identity === monitoringIdentity ? frozenMonitoring : null;
  useEffect(() => { setFollow(true); setFrozenMonitoring(null); }, [monitoringIdentity]);
  const monitorWindow = useMemo(() => runtime ? createMonitoringWindow({
    rows: frozen ? [...frozen.flow, ...frozen.pressure] : [...monitoringRows(runtime), ...monitoringRows(runtime, "pressureHistory")],
    anchor: frozen ? frozen.anchor : runtime.selectedWellView?.firstSampleTime,
    range,
  }) : null, [runtime?.selectedWellView, runtime?.flowHistory, runtime?.pressureHistory, range, frozen]);
  const groups = useMemo(
    () => (runtime ? runtimeGroups(runtime, page === "monitoring" || page === "history" ? monitorWindow : monitoringWindowEnd(runtime), frozen) : designGroups),
    [runtime?.selectedWellView, runtime?.currentData, runtime?.flowHistory, runtime?.pressureHistory, monitorWindow, frozen, page],
  );
  const availableGroups = groups.length ? groups : designGroups;
  const [tools, setTools] = useState(false);
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState(initialDialog);
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const modalSavingRef = useRef(false);
  useEffect(() => { setModalError(''); }, [modal]);
  const [ack, setAck] = useState(false);
  const [acknowledgedEventIds, setAcknowledgedEventIds] = useState(
    () => new Set(),
  );
  const [alarmFilter, setAlarmFilter] = useState("全部事件");
  const [alarmPage, setAlarmPage] = useState(1);
  const [selectedEvent, setSelectedEvent] = useState("01:10:00");
  const [selectedEventId, setSelectedEventId] = useState(initialEventId);
  // Keep the clicked event stable while the backend warning projection polls.
  // A transient empty/partial response must never fall back to another well's
  // first event (or to the current L0 state) on the detail page.
  const [selectedEventSnapshot, setSelectedEventSnapshot] = useState(null);
  const [eventDetailSnapshot, setEventDetailSnapshot] = useState(null);
  const [eventTrendBefore, setEventTrendBefore] = useState(null);
  // Tracks whether the persisted event-window curves are loading, ready, or
  // unavailable, so the evidence panel can explain an empty chart instead of
  // silently rendering blank axes.
  const [eventDetailState, setEventDetailState] = useState({ status: "idle", message: "" });
  const [eventDetailRetry, setEventDetailRetry] = useState(0);
  const [displayOrigin, setDisplayOrigin] = useState("monitoring");
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [showEvents, setShowEvents] = useState(true);
  const [fineGrid, setFineGrid] = useState(true);
  const [tab, setTab] = useState(initialTab || "概览");
  const [paramTab, setParamTab] = useState("井身结构参数");
  const [refChannel, setRefChannel] = useState("standpipe_pressure");
  const [refHistory, setRefHistory] = useState(null);
  const refHistoryWellRef = useRef("");
  // 参考窗口实时演化序列：每帧记录当时的测量值与当时的基线期望值，
  // 基线在哪一帧更新/消失，阶梯参考线就在哪个时间点变化/断开。
  const [refLive, setRefLive] = useState(null);
  const canOperate = !runtime?.user || ['admin', 'administrator', 'operator', 'engineer'].includes(runtime.user.role);
  const referenceIdentity = referenceSessionIdentity(runtime);
  const refLiveRef = useRef({ identity: '', wellId: "", lastTime: "", rows: [] });
  useEffect(() => {
    if (!runtime) return;
    const view = runtime.selectedWellView;
    const time = runtime.currentSampleTime;
    const live = refLiveRef.current;
    if (live.identity !== referenceIdentity) {
      refLiveRef.current = { identity: referenceIdentity, wellId: runtime.selectedWellId, lastTime: '', rows: [] };
      setRefLive(refLiveRef.current);
    }
    if (!view || !time || refLiveRef.current.lastTime === time) return;
    const expected = {};
    const channels =
      view.backendDetection?.baselineSnapshot?.channels || [];
    channels.forEach((channel) => {
      expected[channel.channel] = channel.expectedSiValue ?? null;
    });
    const next = appendReferenceSample(refLiveRef.current, referenceIdentity, runtime.selectedWellId, {
      time,
      expected,
      channels: channels.map(channel => ({ ...channel })),
      measured: view.currentData || {},
    });
    refLiveRef.current = next;
    setRefLive(next);
  });
  useEffect(() => {
    const wellId = runtime?.selectedWellId;
    // 仅在基线页可见时拉取（该接口需引擎预热，避免无谓负载）。
    if (page !== "baseline") return;
    if (!wellId || !runtime?.loadReferenceWindow) return;
    if (refHistoryWellRef.current === wellId) return;
    refHistoryWellRef.current = wellId;
    setRefHistory((prev) =>
      prev?.wellId === wellId ? prev : { wellId, records: null, loading: true },
    );
    // 结果按井号写入（消费侧只取匹配井的数据），StrictMode 双执行下也总能落定。
    runtime
      .loadReferenceWindow(wellId, 120)
      .then((records) => {
        setRefHistory({ wellId, records, loading: false });
      })
      .catch(() => {
        setRefHistory({ wellId, records: null, loading: false });
      });
  }, [page, runtime?.selectedWellId, runtime]);
  const [query, setQuery] = useState("");
  const [well, setWell] = useState(runtime?.selectedWellId || "J001");
  const [note, setNote] = useState("");
  const [notes, setNotes] = useState([]);
  const [play, setPlay] = useState(false);
  const [selection, setSelection] = useState(
    availableGroups.map((g) => g.name),
  );
  const [replayPos, setReplayPos] = useState(24);
  const [chartGroups, setChartGroups] = useState(availableGroups);
  const [displayRanges, setDisplayRanges] = useState(() => {
    try { return JSON.parse(localStorage.getItem('wcs-display-ranges-v1') || '{}'); } catch { return {}; }
  });
  const [displayDraft, setDisplayDraft] = useState({});
  const [displayAuto, setDisplayAuto] = useState([]);
  const [displaySelection, setDisplaySelection] = useState(selection);
  const [displayErrors, setDisplayErrors] = useState({});
  const [displayDirty, setDisplayDirty] = useState(false);
  const displayWellKey = runtime?.selectedWellId || well;
  const rangeKey = (s) => JSON.stringify([displayWellKey, s.name, s.unit]);
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setToast("当前窗口不支持全屏，请使用浏览器全屏功能");
    }
  }
  useEffect(() => {
    if (!runtime && signedOut && page !== "login") go("login");
  }, [runtime, signedOut, page]);
  function openEvent(event, eventTab = null) {
    if (!event) return;
    const eventId = event?.[7]?.code || event?.[7]?.backendEventId || event?.[7]?.warningId || event?.[7]?.id || null;
    if (runtime && eventId != null) {
      setSelectedEventId(eventId);
      setSelectedEventSnapshot(event);
      setEventDetailSnapshot(null);
    }
    if (runtime) {
      const eventWellId = event?.[7]?.wellId;
      if (eventWellId && eventWellId !== runtime?.selectedWellId) {
        runtime?.selectWell?.(eventWellId);
        setWell(eventWellId);
      }
    } else {
      setSelectedEvent(event?.[0] || "01:10:00");
      setWell(event?.[1] || "J001");
    }
    if (runtime && eventId != null) window.history.pushState(null, '', `/alerts/${encodeURIComponent(eventId)}#event`);
    else location.hash = "event";
    setPage("event");
    setTools(false);
    setTab(eventTab || "概览");
    setQuery("");
  }
  function go(p, eventKey = null) {
    if (p === "display")
      setDisplayOrigin(page === "history" ? "history" : "monitoring");
    if (p === "event" && eventKey) {
      if (runtime) {
        const record = eventList.find((e) => e[0] === eventKey);
        if (record)
          setSelectedEventId(record?.[7]?.id ?? record?.[7]?.warningId ?? null);
      } else {
        setSelectedEvent(eventKey);
        setWell(eventList.find((e) => e[0] === eventKey)?.[1] || "J001");
      }
    }
    location.hash = p;
    setPage(p);
    setTools(false);
    setTab(
      p === "engineering"
        ? "井身结构与 BHA"
        : p === "settings"
          ? "数据连接"
          : "概览",
    );
    setQuery("");
  }
  useEffect(() => {
    const h = () => {
      setPage(location.hash.slice(1) || "monitoring");
      const eventPath = location.pathname.match(/^\/alerts\/([^/]+)$/);
      if (location.hash === '#event' && eventPath) setSelectedEventId(decodeURIComponent(eventPath[1]));
      setTools(false);
    };
    window.addEventListener("hashchange", h);
    window.addEventListener("popstate", h);
    return () => { window.removeEventListener("hashchange", h); window.removeEventListener("popstate", h); };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    setToast("");
    setTab(
      page === initialPage && initialTab ? initialTab : page === "engineering"
        ? "井身结构与 BHA"
        : page === "settings"
          ? "数据连接"
          : "概览",
    );
  }, [page]);
  useEffect(() => {
    if (!runtime?.activateViewMode) return;
    if (page === "history") runtime.activateViewMode("historyReplay");
    else if (page === "monitoring") runtime.activateViewMode("realtime");
  }, [page, runtime]);
  useEffect(() => {
    if (runtime) return undefined;
    const capture = async (e) => {
      if (e.altKey && e.shiftKey && e.code === "KeyS") {
        e.preventDefault();
        setToast("正在导出画面");
        await document.fonts.ready;
        const element = document.querySelector(".app");
        element.querySelectorAll("select").forEach((select) => {
          const value = select.value;
          [...select.options].forEach((option) =>
            option.toggleAttribute("selected", option.value === value),
          );
        });
        const png = await toPng(element, {
          pixelRatio: 2,
          backgroundColor: theme === "dark" ? "#151d27" : "#ffffff",
          cacheBust: false,
          filter: (n) => !n.classList?.contains("toast"),
        });
        const name =
          (theme === "dark" ? "dark-" : "") +
          page +
          "-" +
          (page === "engineering" || page === "settings" || page === "event"
            ? [
                "概览",
                "证据与参数",
                "处置记录",
                "井身结构与 BHA",
                "测斜轨迹",
                "BHA 组合",
                "数据关联",
                "数据连接",
                "报警提示",
                "账户安全",
                "事件时间线",
              ].indexOf(tab)
            : "main");
        const response = await fetch("/__design-export", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, png }),
        });
        setToast(response.ok ? "清晰版画面已保存" : "画面导出失败");
      }
    };
    window.addEventListener("keydown", capture);
    return () => window.removeEventListener("keydown", capture);
  }, [page, tab, theme]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 2800);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    // 生产运行时由后端历史回放会话推进；本地计时器仅用于无后端的静态原型预览。
    if (runtime || !play || page !== "history") return;
    const id = setInterval(
      () =>
        setReplayPos((p) => {
          const next = Math.min(30, p + replaySpeed / 120);
          if (next === 30) setPlay(false);
          return next;
        }),
      500,
    );
    return () => clearInterval(id);
  }, [runtime, play, page, replaySpeed]);
  useEffect(() => {
    setReplayPos((p) => Math.max(30 - range, p));
  }, [range]);
  useEffect(() => {
    const close = (e) => {
      if (e.key === "Escape") {
        setTools(false);
        if (!modalSavingRef.current) setModal(null);
      }
    };
    const outside = (e) => {
      if (!e.target.closest(".tools-menu")) setTools(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);
  function downloadCsv(name, rows) {
    const content = rows
      .map((row) =>
        row
          .map((value) => '"' + String(value).replaceAll('"', '""') + '"')
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + content], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast(runtime ? "已导出当前数据" : "已导出演示数据");
  }
  function exportData() {
    if (runtime) {
      const rows =
        runtime?.selectedWellView?.flowHistory || runtime?.flowHistory || [];
      const selected = selectedRuntimeWell(runtime);
      const content = [
        "时间,井号,入口流量_L/s,出口通道,总池体积_m3,算法级别",
        ...rows.map((row) =>
          [
            row.time || "",
            selected?.wellName || selected?.wellId || "",
            row.flowIn ?? "",
            row.flowOut ?? "",
            row.pitVolume ?? "",
            `L${row.backendLevel ?? 0}`,
          ].join(","),
        ),
      ].join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(["\ufeff" + content], { type: "text/csv;charset=utf-8" }),
      );
      a.download = `${selected?.wellName || selected?.wellId || "监测井"}-监测窗口.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
      setToast(rows.length ? "已导出当前监测窗口" : "当前窗口暂无可导出数据");
      return;
    }
    const signals = chartGroups.flatMap((g) =>
      g.series.map((s, i) => ({ ...s, points: samples(s, i) })),
    );
    const rows = Array.from({ length: range * 4 + 1 }, (_, i) => {
      const index = (30 - range) * 4 + i,
        minute = index / 4;
      return [
        `2026-09-10 ${tLabel(minute)}:${String((index % 4) * 15).padStart(2, "0")}`,
        well,
        ...signals.map((s) => s.points[index][0].toFixed(2)),
      ];
    });
    downloadCsv(`${well}-监测窗口-演示.csv`, [
      ["时间 CST", "井号", ...signals.map((s) => `${s.name} (${s.unit})`)],
      ...rows,
    ]);
  }
  const selectedWell = selectedRuntimeWell(runtime);
  const runtimeCurrent =
    runtime?.selectedWellView?.currentData || runtime?.currentData || {};
  const currentDepth = finite(
    runtimeCurrent.wellDepth ??
      runtime?.selectedWellView?.latestWellDepth ??
      selectedWell?.depthMaxM ??
      selectedWell?.depth,
    0,
  );
  const currentBitDepth = finite(
    runtimeCurrent.bitDepth ?? runtime?.selectedWellView?.latestBitDepth,
    0,
  );
  const currentTime =
    runtime?.selectedWellView?.currentSampleTime ||
    runtime?.currentSampleTime ||
    "";
  const selectedRuntimeState =
    page === "history"
      ? runtime?.historyRuntimeStates?.[runtime?.selectedWellId]
      : runtime?.wellRuntimeStates?.[runtime?.selectedWellId];
  const selectedLevelKnown = !runtime || (Boolean(currentTime) && selectedRuntimeState?.advisoryAvailable !== false && runtime?.selectedWellView?.backendDetection?.advisoryAvailable !== false);
  const currentWell = runtime
    ? {
        id: selectedWell?.wellName || selectedWell?.wellId || "当前井",
        region: "",
        depth: currentDepth,
        bit: currentBitDepth,
        operation: runtimeOperation(runtime),
        level: finite(selectedRuntimeState?.backendLevel, 0),
        pit: finite(runtimeCurrent.pitVolume, 0),
        inlet: finite(runtimeCurrent.flowIn, 0),
        outlet: finite(runtimeCurrent.flowOut, 0),
        pressure: finite(runtimeCurrent.spp, 0),
        casing: finite(runtimeCurrent.casingPressure, 0),
        gas: finite(runtimeCurrent.totalGas, 0),
        updated: currentTime ? displayTime(currentTime) : "等待数据",
        reason: "",
      }
    : liveWells.find((w) => w.id === well) || liveWells[0];
  useEffect(() => {
    if (runtime?.selectedWellId) setWell(runtime.selectedWellId);
  }, [runtime?.selectedWellId]);
  useEffect(() => {
    setPlay(false);
  }, [runtime?.selectedWellId]);
  const wellGroups = useMemo(() => runtime ? groups : wellChartGroups(groups, currentWell), [runtime, groups, currentWell]);
  useEffect(() => {
    setChartGroups(
      wellGroups.filter((group) => selection.includes(group.name)).map(group => ({ ...group,
        series: group.series.map(s => ({ ...s, range: displayRanges[rangeKey(s)] || s.range, fixedRange: Boolean(displayRanges[rangeKey(s)]) })) })),
    );
  }, [wellGroups, selection, displayRanges, displayWellKey]);
  useEffect(() => {
    if (page !== 'display') return;
    setDisplayDraft(Object.fromEntries(wellGroups.flatMap(g => g.series.map(s => [rangeKey(s), (displayRanges[rangeKey(s)] || s.range).map(String)]))));
    setDisplayAuto(wellGroups.flatMap(g => g.series.map(rangeKey)).filter(key => !displayRanges[key]));
    setDisplaySelection(selection);
    setDisplayErrors({}); setDisplayDirty(false);
  }, [page, displayWellKey]);
  const isMonitor = page === "monitoring" || page === "history";
  const navActive = page === "event" ? "alarms" : page;
  const currentHistoryRuntime = runtime?.historyRuntimeStates?.[runtime?.selectedWellId];
  const historyAlerts = runtime && page === "history"
    ? projectHistoryReplayAlerts({
        sessionCode: currentHistoryRuntime?.sessionCode,
        wellId: runtime.selectedWellId,
        wellName: selectedWell?.wellName || selectedWell?.wellId,
        eventSpans: runtime.eventSpans,
        lifecycleNodes: runtime.lifecycleNodes,
        alerts: runtime.persistedEventAlerts || [],
        observedAt: formatSourceDateTime(monitoringWindowEnd(runtime)),
      })
    : [];
  // The live queue only exists while a realtime session is streaming. The
  // durable warning-review table keeps every formal event, so 报警与事件 and the
  // `#event` page show real backend history instead of an empty workspace when
  // no session is running. Live rows win on identity collisions.
  const persistedEventState = runtime?.persistedEventState || null;
  const normalizeWell = value => String(value || '').toLowerCase().replace(/[\s_-]/g, '');
  const detailWell = eventDetailSnapshot?.event && runtime?.wells?.find(item =>
    [eventDetailSnapshot.event.wellKey, eventDetailSnapshot.event.wellName].filter(Boolean)
      .some(value => normalizeWell(value) === normalizeWell(item.wellId) || normalizeWell(value) === normalizeWell(item.wellName)));
  const detailAlert = eventDetailSnapshot?.event
    ? persistedEventAlert(eventDetailSnapshot.event, { wellId: detailWell?.wellId || eventDetailSnapshot.event.wellKey || runtime?.selectedWellId, wellName: detailWell?.wellName || selectedWell?.wellName }) : null;
  if (detailAlert && eventDetailSnapshot.latestFrame?.sampleTime) detailAlert.lastObservedAt = eventDetailSnapshot.latestFrame.sampleTime;
  const persistedAlerts = detailAlert && detailAlert.wellId === runtime?.selectedWellId
    ? mergeAlertSources([detailAlert], runtime?.persistedEventAlerts || []) : runtime?.persistedEventAlerts || [];
  const workspaceAlerts = runtime ? mergeAlertSources(runtime.alerts || [], persistedAlerts) : [];
  const eventList = runtime
    ? canonicalEventRows((page === "history" ? historyAlerts : workspaceAlerts).map((alert) => [
        displayTime(alert.time),
        alert.wellName || alert.wellId || "当前井",
        eventDisplayLevel(alert),
        eventPresentation(alert).title,
        alertDigest(alert),
        eventStatusLabel(alert),
        alert.acknowledged ||
        acknowledgedEventIds.has(alert.warningId ?? alert.id)
          ? "已确认"
          : finite(alert.backendLevel, 0) >= 2
            || eventDisplayLevel(alert) >= 2 || alert.needsManualReview ? "未确认"
            : "无需确认",
        alert,
      ]))
    : [
        [
          "01:10:00",
          "J001",
          2,
          "池体积持续增加",
          "+4.1 m³ · 6 min",
          "活动中",
          ack ? "已确认" : "未确认",
        ],
        [
          "00:32:14",
          "丰深1",
          1,
          "压力短时偏离",
          "立压 −0.8 MPa",
          "观察中",
          "无需确认",
        ],
        [
          "昨日 23:41",
          "呼东1",
          3,
          "返出响应异常",
          "池体积 / 出口流量",
          "已结束",
          "已确认",
        ],
        [
          "昨日 22:18",
          "J001",
          2,
          "出口流量持续升高",
          "+3.2 百分点",
          "已结束",
          "已确认",
        ],
      ];
  const wells = runtime
    ? (runtime.wells || []).map((item) => {
        const state = runtime.wellRuntimeStates?.[item.wellId];
        const snapshot = runtime.wellMonitoringSnapshots?.[item.wellId];
        const snapshotData = snapshot?.currentData || {};
        const hasSample = Boolean(snapshot?.currentSampleTime || state?.lastRecordAt);
        const level = !hasSample || state?.advisoryAvailable === false || snapshot?.backendDetection?.advisoryAvailable === false || state?.backendLevel == null || !Number.isFinite(Number(state.backendLevel)) ? null : Number(state.backendLevel);
        return [
          item.wellName || item.wellId,
          [item.blockName || item.block, item.targetLayer]
            .filter(Boolean)
            .join(" · ") || "工程资料待补充",
          state?.latestWellDepth ?? item.depthMaxM ?? (item.depthAvailable === false ? null : item.depth ?? null),
          state?.monitoringMode === "historyReplay"
            ? "历史回放"
            : state?.isRunning
              ? snapshotData.operationDetail ||
                snapshotData.operationCategory ||
                snapshotData.condition ||
                "监测中"
              : "待启动",
          level,
          state?.lastRecordAt
            ? displayTime(state.lastRecordAt, false)
            : "等待数据",
          item,
        ];
      })
    : [
        ["J001", "川南 · 龙马溪组", 2814, "钻进", 2, "1 秒前"],
        ["丰深1", "川南 · 飞仙关组", 6274, "循环", 1, "2 秒前"],
        ["呼东1", "准噶尔 · 白垩系", 6853, "钻进", 0, "1 秒前"],
        ["鹰溪019-H9", "川南 · 灯影组", 6660, "停泵", 0, "3 秒前"],
      ];
  const matchesSelectedEvent = (event) => eventMatchesSelection(event, selectedEventId);
  const eventSnapshotMatchesSelection = (event) => eventMatchesSelection(event, selectedEventId);
  const profile = runtime?.wellboreProfile;
  const runtimeCasingRows = (profile?.sections || [])
    .map((row) => [
      row.casingName || row.wellboreName || "—",
      row.bottomDepthM == null ? "—" : formatDepth(row.bottomDepthM),
      row.holeSizeMm == null ? "—" : finite(row.holeSizeMm).toFixed(1),
    ]);
  const runtimeBhaRows = (profile?.bhaComponents || [])
    .map((row) => [
      row.componentName || "—",
      row.lengthM == null ? "—" : finite(row.lengthM).toFixed(2),
      row.outerDiameterMm == null ? "—" : finite(row.outerDiameterMm).toFixed(1),
    ]);
  const surveyRows = (profile?.trajectory || []).map((row) => [
    formatDepth(row.measuredDepthM),
    row.inclinationDeg == null ? "—" : finite(row.inclinationDeg).toFixed(2),
    row.azimuthDeg == null ? "—" : finite(row.azimuthDeg).toFixed(2),
  ]);
  const engineeringCasingRows = runtime ? runtimeCasingRows : casingRows;
  const engineeringBhaRows = runtime ? runtimeBhaRows : bhaRows;
  const engineeringDepth = finite(
    runtime ? profile?.registeredDepthMax : currentWell.depth,
    0,
  );
  const engineeringReady = !runtime || (engineeringCasingRows.some((row) => row[1] !== "—" || row[2] !== "—") && engineeringBhaRows.some((row) => row[1] !== "—" || row[2] !== "—"));
  function ProfileNotice() {
    const status = runtime?.wellboreProfileStatus;
    return <div className="inline-note" role="status">
      {status === 'loading' ? '正在读取工程资料。' : status === 'error' ? '工程资料读取失败。' : '当前井结构或 BHA 资料不完整，暂不展示示意图。'}
      {status === 'error' && runtime?.retryWellboreProfile && <Button small onClick={runtime.retryWellboreProfile}>重试</Button>}
    </div>;
  }
  const activeEventRecord = runtime
    ? resolveRuntimeEvent(
        eventList,
        selectedEventId,
        selectedEventSnapshot,
        runtime?.selectedWellId,
        selectedWell?.wellName || selectedWell?.wellId,
      )
    : eventList.find((event) => event[0] === selectedEvent) || eventList[0] || null;
  // The runtime object is rebuilt by the React shell on every context poll, so
  // it must never be an effect dependency here: a new identity would clear the
  // loaded evidence and refetch on every parent render. Read it through a ref
  // and depend only on the event identity.
  const runtimeRef = useRef(runtime);
  runtimeRef.current = runtime;
  const activeEventKey = activeEventRecord?.[7]?.backendEventId || "";
  const activeEventCode =
    activeEventRecord?.[7]?.code || activeEventRecord?.[7]?.warningId || activeEventKey || selectedEventId;
  const activeEventEnded = isEventEnded(activeEventRecord?.[7]);
  const activeEventReviewRevision = [activeEventRecord?.[7]?.acknowledged, activeEventRecord?.[7]?.acknowledgedAt, activeEventRecord?.[7]?.acknowledgementCount].join(':');
  const eventDetailSnapshotRef = useRef(eventDetailSnapshot);
  eventDetailSnapshotRef.current = eventDetailSnapshot;
  const detailSignalKey = JSON.stringify(selectEventTrendDefinitions(activeEventRecord?.[7]).map(item => item.key));
  const stableDetailGroups = useMemo(() => detailMatchesSelection(eventDetailSnapshot, activeEventCode)
    ? detailGroups(eventDetailSnapshot, [], activeEventRecord?.[7]) : [], [eventDetailSnapshot, activeEventCode, detailSignalKey]);
  const stableDetailProgression = useMemo(() => detailMatchesSelection(eventDetailSnapshot, activeEventCode)
    ? buildParameterProgression(eventDetailSnapshot.trend, (eventDetailSnapshot.lifecycle || []).map(node => node.sampleTime),
      [activeEventRecord?.[3], activeEventRecord?.[7]?.primaryParameter, ...(activeEventRecord?.[7]?.abnormalParameters || [])].filter(Boolean).join(' '), eventDetailSnapshot.latestFrame || {})
    : [], [eventDetailSnapshot, activeEventCode, detailSignalKey]);
  useEffect(() => { setEventTrendBefore(null); }, [activeEventCode]);
  useEffect(() => {
    if (page !== "event" || !activeEventCode) {
      setEventDetailState({ status: "idle", message: "" });
      return undefined;
    }
    // Never keep the previous event's evidence visible while this event is
    // loading. A stale snapshot makes a valid event look like it has no curve
    // or, worse, shows another well's measurements.
    setEventDetailSnapshot(previous => detailMatchesSelection(previous, activeEventCode) ? previous : null);
    let cancelled = false;
    let inFlight = false;
    let timer;
    const controller = new AbortController();
    const refresh = async () => {
      const loader = eventTrendBefore && runtimeRef.current?.loadWarningEventTrend || runtimeRef.current?.loadWarningEventDetail;
      if (typeof loader !== "function" || inFlight) return;
      inFlight = true;
      try {
        const response = await loader(activeEventCode, eventTrendBefore, controller.signal);
        if (cancelled) return;
        const detail = response?.eventId && !response.event
          ? detailMatchesSelection(eventDetailSnapshotRef.current, activeEventCode)
            && detailMatchesSelection({ event: { eventId: response.eventId } }, activeEventCode)
            ? { ...eventDetailSnapshotRef.current, ...response } : null
          : response;
        if (detail?.event) {
          if (!detailMatchesSelection(detail, activeEventCode)) {
            throw new Error("事件记录与所选编号不一致");
          }
          const eventWell = runtimeRef.current?.wells?.find(item => [detail.event.wellKey, detail.event.wellName].filter(Boolean)
            .some(value => normalizeWell(value) === normalizeWell(item.wellId) || normalizeWell(value) === normalizeWell(item.wellName)));
          if (eventWell && eventWell.wellId !== runtimeRef.current?.selectedWellId) runtimeRef.current?.selectWell?.(eventWell.wellId);
          setEventDetailSnapshot(previous => JSON.stringify(previous) === JSON.stringify(detail) ? previous : detail);
          setEventDetailState({
            status: "ready",
            message:
              Array.isArray(detail.trend) && detail.trend.length
                ? `${detail.trendIncludesReferenceContext ? '实测/参考窗口' : '事件窗口'} ${detail.trend.length} 个测点`
                : "暂无事件参数曲线",
          });
        } else {
          setEventDetailState({
            status: "error",
            message: "事件详情暂不可用",
          });
        }
      } catch (error) {
        if (cancelled) return;
        setEventDetailState({
          status: "error",
          message: `事件曲线读取失败：${
            error instanceof Error ? error.message : "未知错误"
          }`,
        });
      } finally {
        inFlight = false;
        if (!cancelled && !activeEventEnded && !eventTrendBefore) timer = setTimeout(() => void refresh(), 5000);
      }
    };
    setEventDetailState({ status: detailMatchesSelection(eventDetailSnapshotRef.current, activeEventCode) ? 'ready' : 'loading', message: eventTrendBefore ? '正在读取更早测点…' : '正在加载事件数据' });
    void refresh();
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [page, activeEventCode, activeEventEnded, activeEventReviewRevision, eventDetailRetry, eventTrendBefore]);
  const selectedWellEvents = eventList.filter(
    (event) =>
      !runtime ||
      event[7]?.wellId === runtime.selectedWellId ||
      (!event[7]?.wellId &&
        event[1] === (selectedWell?.wellName || selectedWell?.wellId)),
  );
  // `activeAlert` describes the *current* incident only: the monitor escalation
  // strip and the "当前事件" rail must never present a persisted event that
  // already ended as a live alarm. The newest formal event stays reachable as a
  // navigation target through `latestFormalEvent`.
  const currentViewSession = (page === "history" ? currentHistoryRuntime : runtime?.wellRuntimeStates?.[runtime?.selectedWellId])?.sessionCode || "";
  const activeAlert = selectedWellEvents.find(event => isLiveIncident(event[7]) && currentViewSession
    && (event[7]?.sessionCode === currentViewSession || canonicalEventId(event[7]).startsWith(`${currentViewSession}:`))) || null;
  const latestFormalEvent =
    activeAlert || selectedWellEvents.find((event) => event[2] >= 2) || null;
  const pendingCount = eventList.filter(
    (event) => event[6] === "未确认",
  ).length;
  const navigationPendingCount = runtime ? new Set(workspaceAlerts.filter(alert => eventDisplayLevel(alert) >= 2 && !alert.acknowledged
    && !acknowledgedEventIds.has(alert.warningId ?? alert.id)).map(alert => canonicalEventId(alert) || alert.warningId || alert.id)).size : pendingCount;
  const activeCount = eventList.filter((event) => isLiveIncident(event[7])).length;
  const endedCount = eventList.filter((event) => isEventEnded(event[7])).length;
  const watchCount = eventList.filter((event) => event[2] === 1).length;
  const isMonitored = (wellItem) =>
    runtime
      ? runtime.monitoredWellIds?.includes(wellItem?.[6]?.wellId) || false
      : (monitorEnabled[wellItem?.[6]?.wellId || wellItem?.[0]] ?? true);
  const toggleMonitored = (wellItem) => {
    const wellId = wellItem?.[6]?.wellId;
    if (!wellId) return;
    if (runtime) {
      const blocked = runtime.getWellRemovalBlockReason?.(wellId);
      if (isMonitored(wellItem) && blocked) {
        setToast(blocked);
        return;
      }
      const changed = runtime.toggleMonitoredWell?.(wellId);
      if (changed === false) setToast(blocked || '该井仍在运行，请先手动暂停或停止后再移除');
    }
    else setMonitorEnabled((v) => ({ ...v, [wellId]: !v[wellId] }));
  };
  const monitorEnabledMap = runtime
    ? Object.fromEntries(
        (runtime.wells || []).map((item) => [
          item.wellId,
          runtime.monitoredWellIds?.includes(item.wellId) || false,
        ]),
      )
    : monitorEnabled;
  // 总览行的运行状态反映「后端实时监测」：只看该井的实时 runtime（历史回放有
  // 独立的 runtime，互不影响），并把后端会话状态作为判据之一，这样后端还在跑而
  // 本地连接抖动时按钮仍是「暂停」，而不是误报成已停止。
  const realtimeMonitoringActive = (state) => {
    if (!state || state.monitoringMode === "historyReplay") return false;
    if (
      state.backendRuntimeStatus === "Stopped" ||
      state.backendRuntimeStatus === "Completed" ||
      state.backendRuntimeStatus === "Faulted"
    ) {
      return false;
    }
    return (
      state.isRunning === true ||
      state.isBackendRunning === true ||
      state.backendRuntimeStatus === "Running" ||
      state.backendRuntimeStatus === "Recovering"
    );
  };
  const realtimeBackendLabel = (state) => {
    if (realtimeMonitoringActive(state)) return "实时监测 · 运行中";
    // 后端起不来时必须说明原因（例如没有新鲜实时远传数据），否则「开始」看起来
    // 只是没反应。完整原因由启动动作以提示条展示。
    if (state?.status === "error") return "实时监测 · 启动失败";
    if (state?.backendRuntimeStatus === "Faulted") return "实时监测 · 异常";
    if (
      state?.backendRuntimeStatus === "Stopped" ||
      state?.backendRuntimeStatus === "Completed"
    ) {
      return "实时监测 · 已停止";
    }
    return "实时监测 · 未启动";
  };
  const overviewRunState = runtime
    ? Object.fromEntries(
        (runtime.wells || []).map((item) => [
          item.wellId,
          realtimeMonitoringActive(runtime.wellRuntimeStates?.[item.wellId]),
        ]),
      )
    : monitorEnabled;
  const overviewWellModels = runtime
    ? wells
        .filter((item) => runtime.monitoredWellIds?.includes(item[6]?.wellId))
        .map((item) => {
          const wellId = item[6]?.wellId;
          const state = runtime.wellRuntimeStates?.[wellId];
          const snapshot = runtime.wellMonitoringSnapshots?.[wellId];
          const data = snapshot?.currentData || {};
          const wellEvents = eventList.filter(
            (event) => event[7]?.wellId === wellId,
          );
          const wellAlert = wellEvents.find(event => isLiveIncident(event[7])) || null;
          const wellWatch =
            wellEvents.find((event) => event[2] === 1) || null;
          return {
            id: item[0],
            wellId,
            region: item[1],
            depth: item[2],
            bit: state?.latestBitDepth ?? data.bitDepth ?? null,
            operation: item[3],
            level: item[4],
            pit: data.pitVolume,
            delta: data.pitGain ?? null,
            inlet: data.flowIn,
            outlet: data.flowOut,
            outletUnit: data.outletUnit || item[6]?.outletUnit || "",
            pressure: data.spp,
            casing: data.casingPressure,
            gas: data.totalGas,
            hasSample: Boolean(snapshot?.currentSampleTime || state?.lastRecordAt),
            hasStarted: Boolean(state?.monitoringStartedAt || state?.sessionCode || state?.pausedSampleTime),
            hasKnownIncident: Boolean(wellAlert),
            updated: item[5],
            reason: wellAlert
              ? wellAlert[3]
              : wellWatch
                ? wellWatch[3]
                : item[4] == null ? "等待告警数据" : item[4] === 0 ? "当前告警 L0" : "等待事件详情",
            alertNote: wellAlert
              ? `${wellAlert[6]} · ${wellAlert[0]} 触发`
              : wellWatch
                ? `观察中 · ${wellWatch[0]} 起`
                : item[4] == null ? "等待数据" : realtimeMonitoringActive(state)
                  ? "持续监测"
                  : "待启动",
            backendState: realtimeBackendLabel(state),
          };
        })
    : liveWells;
  // The level curve reads the same per-sample public warning as PNG replay;
  // event narratives and lifecycle summaries stay in the event workspace.
  const laneSession = (page === "history" ? currentHistoryRuntime : runtime?.wellRuntimeStates?.[runtime?.selectedWellId])?.sessionCode || "";
  const displayedFlow = frozen?.flow ?? monitoringRows(runtime);
  const displayedPressure = frozen?.pressure ?? monitoringRows(runtime, 'pressureHistory');
  const levelCurveRows = displayedFlow.length ? displayedFlow : displayedPressure;
  const levelCurveEnd = monitorWindow?.latest ?? monitoringWindowEnd(runtime);
  const latestEventSample = runtime ? latestWarningSample(monitoringRows(runtime).length ? monitoringRows(runtime) : monitoringRows(runtime, 'pressureHistory')) : null;
  const eventLevelCurve = useMemo(() => projectWarningLevelCurve({ rows: levelCurveRows, windowEnd: levelCurveEnd, range, window: monitorWindow }), [levelCurveRows, levelCurveEnd, range, monitorWindow]);
  const historyWellId = runtime?.selectedWellId || well;
  const historyRuntimeState = runtime?.historyRuntimeStates?.[historyWellId];
  const historyStartTime = runtime?.selectedStartTime ?? historyRuntimeState?.selectedReplayStartTime ?? "";
  const historyBounds = runtime?.timeBounds || {};
  const historyHasStart = parseSourceDateMs(historyStartTime) !== null;
  const historyIsRunning = Boolean(
    historyRuntimeState?.monitoringMode === "historyReplay" &&
      historyRuntimeState?.isRunning &&
      (historyRuntimeState?.sessionCode ||
        historyRuntimeState?.runtimeId ||
        historyRuntimeState?.isBackendRunning),
  );
  const historyHasSession = Boolean(historyRuntimeState?.sessionCode || historyRuntimeState?.runtimeId);
  const historyWasStopped = historyRuntimeState?.runtimeStopReason === "ManualBackendStop"
    || (historyRuntimeState?.backendRuntimeStatus === "Stopped" && !historyRuntimeState?.pausedSampleTime);
  const historyFromCache = Boolean(historyRuntimeState?.restoredFromLocalCache &&
    (runtime?.selectedWellView?.currentSampleTime || levelCurveRows.length));
  const historyStatus = historyIsRunning
    ? "回放中"
    : historyWasStopped
      ? historyFromCache ? "回放已结束 · 本机缓存" : "回放已结束"
      : historyHasSession && historyRuntimeState?.pausedSampleTime
        ? historyFromCache ? "已暂停 · 本机缓存" : "已暂停"
        : historyHasSession &&
          (historyRuntimeState?.runtimeStopReason ||
            historyRuntimeState?.backendRuntimeStatus === "Completed" ||
            historyRuntimeState?.backendRuntimeStatus === "Stopped")
        ? "回放已结束"
        : historyHasStart
          ? "已选择起点"
          : "未选择起点";
  const chooseHistoryStart = (value) => {
    if (!runtime || !historyWellId) return;
    runtime.updateWellReplayStartTime?.(historyWellId, value);
    setPlay(false);
  };
  const beginHistoryReplay = () => {
    if (!canOperate) { setToast('当前账号没有监测操作权限'); return; }
    if (!runtime || !historyWellId) {
      setPlay(true);
      return;
    }
    if (!historyHasStart) {
      setToast("请选择有效的回放起点");
      return;
    }
    runtime.updateWellMonitoringMode?.(historyWellId, "historyReplay");
    runtime.updateWellReplayStartTime?.(historyWellId, historyStartTime);
    runtime.startWellMonitoring?.(historyWellId);
    setPlay(true);
  };
  const pauseHistoryReplay = async () => {
    if (!canOperate) { setToast('当前账号没有监测操作权限'); return; }
    if (runtime) {
      const result = await runtime.pauseWellMonitoring?.(historyWellId);
      if (result?.ok === false) { setToast(result.message); return; }
    }
    setPlay(false);
  };
  const resumeHistoryReplay = () => {
    if (!canOperate) { setToast('当前账号没有监测操作权限'); return; }
    if (runtime) runtime.resumeWellMonitoring?.(historyWellId);
    setPlay(true);
  };
  const restartHistoryReplay = () => {
    if (!canOperate) { setToast('当前账号没有监测操作权限'); return; }
    if (runtime) runtime.restartHistoryReplay?.(historyWellId);
    setPlay(true);
  };
  const stopHistoryReplay = async () => {
    if (!canOperate) { setToast('当前账号没有监测操作权限'); return; }
    if (runtime) {
      const result = await runtime.stopWellMonitoring?.(historyWellId);
      if (result?.ok === false) { setToast(result.message); return; }
    }
    setPlay(false);
  };
  useEffect(() => {
    if (historyRuntimeState?.replaySpeed) {
      setReplaySpeed(Number(historyRuntimeState.replaySpeed));
    }
  }, [historyRuntimeState?.replaySpeed, historyWellId]);
  function Monitor() {
    const axisTicks = chartClockTicks(levelCurveRows, range, 7, levelCurveEnd, monitorWindow);
    return (
      <>
        <div className="monitor-tools">
          <span className="muted">
            {page === "history" ? "历史窗口" : "时间范围"}
          </span>
          <select
            aria-label="时间范围"
            value={range}
            onChange={(e) => { const minutes = +e.target.value; setRange(minutes); runtime?.updateMonitoringWindowMinutes?.(minutes); }}
          >
            <option value="30">30 分钟窗口</option>
            <option value="15">15 分钟窗口</option>
            <option value="60">1 小时窗口</option>
            <option value="90">90 分钟窗口</option>
          </select>
          {runtime && monitorWindow && <span className="muted micro">{(() => {
            const span = Math.max(0, (monitorWindow.latest - monitorWindow.first) / 60_000);
            return span < range ? `源时间跨度 ${formatTick(span)} / 所选窗口 ${range} 分钟` : span === range ? "窗口已满" : "滚动窗口";
          })()}</span>}
          <div className="vr" />
          <span className="muted">曲线组合</span>
          <b>钻井主参数</b>
          <Button small onClick={() => go("display")}>
            <SlidersHorizontal size={15} />
            配置
          </Button>
          {page !== "history" && (
            <>
              <div className="vr" />
              <Button small onClick={() => {
                if (follow && runtime) setFrozenMonitoring(freezeMonitoringWindow(monitoringIdentity, monitoringRows(runtime), monitoringRows(runtime, "pressureHistory"), runtime.selectedWellView?.firstSampleTime, runtime.selectedWellView?.currentData || runtime.currentData));
                else setFrozenMonitoring(null);
                setFollow(!follow);
              }}>
                {follow ? <Pause size={14} /> : <Play size={14} />}{" "}
                {follow ? "实时跟随" : "跟随已暂停"}
              </Button>
            </>
          )}
          <span className="spacer" />
          {page === "history" ? (
            <>
              <span className="muted micro">
                {runtime
                  ? `${String(currentTime).slice(0, 10) || "历史"} · 历史窗口`
                  : "2026-09-10 · 历史演示窗口"}
              </span>
              <Button small onClick={exportData}>
                <DownloadSimple />
                导出窗口
              </Button>
            </>
          ) : (
            <span className="muted micro">各通道独立量程 · 时间同步</span>
          )}
        </div>
        <MonitoringGrid
          key={`${page}:${runtime?.selectedWellId || well}`}
          range={range}
          style={{ gridTemplateColumns: `var(--monitor-axis-width,118px) ${chartGroups.length === 6 ? '1.15fr .94fr 1.09fr 1.14fr 1.1fr .88fr' : `repeat(${chartGroups.length},minmax(0,1fr))`} var(--event-panel-width,132px)` }}
        >
          {(hoverMinute) => <>
          <div className="axis-lane">
            <div className="channel-head">
              <span className="en lane-tag">TIME / DEPTH</span>
              <div className="monitor-reading-clock">
                <span>最新测点</span>
                <time>{displayTime(currentTime)}</time>
              </div>
              <div className="axis-caption">
                CST <span>m</span>
              </div>
            </div>
            <div className="time-axis">
              {Array.from({ length: 7 }, (_, i) => {
                const axisRow = axisTicks[i]?.row;
                const emptySingleTick = runtime && monitorWindow?.start === monitorWindow?.end && i < 6;
                const axisDepth = runtime ? axisRow?.wellDepth : currentWell.depth;
                const axisBit = runtime ? axisRow?.bitDepth : currentWell.bit;
                return (
                <div key={i} style={{ top: `${(i / 6) * 100}%` }}>
                  <span className="time-axis-clock">
                    {runtime
                      ? axisTicks[i]?.clock
                        ? axisTicks[i].clock
                        : i === 3
                          ? "—"
                          : ""
                      : staticAxisTime(30 - range + (i * range) / 6)}
                  </span>
                  {!emptySingleTick && <span className="time-axis-depth">
                    井深 {axisDepth == null ? "—" : formatDepth(axisDepth)}
                    <em> · 钻头 {axisBit == null ? "—" : formatDepth(axisBit)}</em>
                  </span>}
                </div>
                );
              })}
            </div>
          </div>
          {chartGroups.map((g) => (
            <section className="channel" key={g.name}>
              <div className="channel-head">
                <div className="channel-title">
                  <span className="en lane-tag">{g.sub}</span>
                </div>
                {g.series.map((s) => (
                  <div
                    className="signal"
                    key={s.name}
                    style={{ color: themeColor(s.color) }}
                  >
                    <div>
                      <span>
                        <i
                          style={{
                            borderTopStyle: s.dash ? "dashed" : "solid",
                          }}
                        />
                        {s.name}
                      </span>
                      <strong>
                        {(() => {
                          const value = page === "history" && !runtime
                              ? seriesValueAt(s, g.series.indexOf(s), replayPos)
                              : s.v;
                          return value == null || !Number.isFinite(Number(value))
                            ? "—"
                            : Number(value).toFixed(
                                s.unit === "kN" || s.unit === "rpm" ? 0 : 1,
                              );
                        })()}{" "}
                        <small>{s.unit}</small>
                      </strong>
                    </div>
                    <div className="scale">
                      <span>{runtime && !hasSeriesData(s) ? "—" : formatTick(adaptiveSeriesRange(s)[0])}</span>
                      <span>{runtime && !hasSeriesData(s) ? "—" : formatTick((adaptiveSeriesRange(s)[0] + adaptiveSeriesRange(s)[1]) / 2)}</span>
                      <span>{runtime && !hasSeriesData(s) ? "—" : formatTick(adaptiveSeriesRange(s)[1])}</span>
                    </div>
                  </div>
                ))}
              </div>
              <Plot
                series={g.series}
                vertical
                range={range}
                monitoringWindow={monitorWindow}
                event={!runtime && showEvents && currentWell.level >= 2}
                eventAt={24}
                fineGrid={fineGrid}
              />
            </section>
          ))}
          <aside className="event-track">
            {runtime ? <EventLane curve={eventLevelCurve} latestSample={latestEventSample} hoverMinute={hoverMinute} events={selectedWellEvents} sessionCode={laneSession} projectionState={runtime.eventProjectionState}
              hasSession={Boolean(laneSession)} showEvents={showEvents} onOpenList={() => go("alarms")} /> : <>
            <div className="channel-head">
              <span className="en lane-tag">EVENTS</span>
              <span className="muted micro">与曲线时间对齐</span>
            </div>
            <div className="event-track-body">
              {!showEvents ? (
                <div className="monitor-well-state muted">事件标记已隐藏</div>
              ) : well === "J001" ? (
                <EventRail
                  range={range}
                  onOpen={() => {
                    go("event");
                    setTimeout(() => setTab("事件时间线"), 0);
                  }}
                />
              ) : (
                <div className="monitor-well-state">
                  <Badge level={currentWell.level} />
                  <p>{currentWell.reason}</p>
                </div>
              )}
            </div>
            </>}
          </aside>
          </>}
        </MonitoringGrid>
        {page === "history" && (
          <div className="playback">
            {runtime ? (
              <>
                <label className="history-start-control">
                  <span className="history-start-label">
                    <span className="muted">回放起点</span>
                    <small>
                      {historyHasStart
                        ? `${displayTime(historyStartTime)} 已选`
                        : "请选择历史时间"}
                    </small>
                  </span>
                  <input
                    aria-label="自定义历史回放起点"
                    type="datetime-local"
                    className="history-start-input"
                    value={toDatetimeLocalInput(historyStartTime)}
                    min={toDatetimeLocalInput(historyBounds.firstTime)}
                    max={toDatetimeLocalInput(historyBounds.lastTime)}
                    onChange={(e) => chooseHistoryStart(e.target.value)}
                  />
                  {historyHasStart && (
                    <button
                      type="button"
                      className="history-start-clear"
                      aria-label="清除历史回放起点"
                      onClick={() => chooseHistoryStart("")}
                    >
                      <X size={13} />
                    </button>
                  )}
                </label>
                {historyIsRunning ? (
                  <>
                    <Button small onClick={pauseHistoryReplay}>
                      <Pause /> 暂停回放
                    </Button>
                    <Button small onClick={stopHistoryReplay}>
                      <Stop /> 停止回放
                    </Button>
                  </>
                ) : historyHasSession && historyRuntimeState?.pausedSampleTime && !historyWasStopped ? (
                  <>
                    <Button small onClick={resumeHistoryReplay}>
                      <Play /> 继续回放
                    </Button>
                    <Button small onClick={stopHistoryReplay}>
                      <Stop /> 停止回放
                    </Button>
                  </>
                ) : (
                  <Button small onClick={beginHistoryReplay} disabled={!historyHasStart}>
                    <Play /> {historyWasStopped ? "重新开始" : "开始回放"}
                  </Button>
                )}
                {historyHasSession && !historyIsRunning && (
                  <Button small onClick={restartHistoryReplay}>
                    <ArrowCounterClockwise /> 重新回放
                  </Button>
                )}
                <b className="playback-status">{historyStatus}</b>
              </>
            ) : (
              <Button
                small
                aria-label={play ? "暂停回放" : "播放回放"}
                onClick={() => {
                  if (!play && replayPos >= 30) setReplayPos(30 - range);
                  setPlay(!play);
                }}
              >
                {play ? <Pause /> : <Play />}
                {play ? "暂停" : "播放"}
              </Button>
            )}
            <span>
              {runtime
                ? String(currentTime).slice(0, 10) || "历史窗口"
                : "2026-09-10"}
            </span>
            {!runtime && <input
              aria-label="回放位置"
              type="range"
              min={30 - range}
              max="30"
              step="0.1"
              value={replayPos}
              onChange={(e) => {
                setReplayPos(+e.target.value);
                setPlay(false);
              }}
            />}
            {!runtime && <b>
              {tLabel(replayPos)}:
              {String(Math.floor((replayPos % 1) * 60)).padStart(2, "0")}
            </b>}
            <select
              aria-label="回放速度"
              value={replaySpeed}
              onChange={(e) => {
                const speed = +e.target.value;
                setReplaySpeed(speed);
                if (runtime) runtime.updateWellReplaySpeed?.(historyWellId, speed);
              }}
            >
              {[1, 2, 5, 10].map((speed) => (
                <option key={speed} value={speed}>
                  {speed}×
                </option>
              ))}
            </select>
            <span className="muted">
              {runtime ? `${displayTime(currentTime)} · ${historyStatus}` : "01:16:00"}
            </span>
          </div>
        )}
        {runtime && activeAlert ? (
          <div className="alarm-strip">
            <Warning size={20} weight="fill" />
            <b>
              当前 L{eventCurrentLevel(activeAlert[7])} · {activeAlert[5]}
            </b>
            <span>{activeAlert[3]}</span>
            {(() => {
              // 证据摘要常是“标题 + · 时长”形式，去掉尾部附加段后与标题相同则不重复。
              const title = String(activeAlert[3] || "");
              const detail = String(activeAlert[4] || "");
              const core = detail.replace(/\s*·[^·]*$/, "").trim();
              if (!detail || detail === title || core === title) return null;
              return (
                <strong className="strip-evidence">{detail}</strong>
              );
            })()}
            <span className="sep">{activeAlert[6]}</span>
            <button onClick={() => openEvent(activeAlert)}>
              查看事件 <ArrowRight size={16} />
            </button>
            <span className="spacer" />
            <span className="muted micro">
              数据时间 · {displayTime(currentTime)} CST
            </span>
          </div>
        ) : !runtime && well === "J001" ? (
          <div className="alarm-strip">
            <Warning size={20} weight="fill" />
            <b>L2 预警</b>
            <span>池体积持续增加</span>
            <strong>+4.1 m³</strong>
            <span className="sep">{ack ? "已确认 · 持续跟踪" : "未确认"}</span>
            <button onClick={() => go("event")}>
              查看事件 <ArrowRight size={16} />
            </button>
            <span className="spacer" />
            <span className="muted micro">
              演示数据 · 2026-09-10 01:16:00 CST
            </span>
          </div>
        ) : (
          <div className="alarm-strip monitor-context-strip">
            {runtime && !selectedLevelKnown ? <span className="muted">等待告警数据</span> : <Badge level={currentWell.level}>
              {runtime && page !== "history" && runtime.selectedRealtimeSession !== "live" ? `记录 L${currentWell.level}` : null}
            </Badge>}
            <b>{currentWell.id}</b>
            <span>{runtime && !selectedLevelKnown ? "告警等级尚不可用" : currentWell.reason || "当前无活动报警"}</span>
            <span className="spacer" />
            <span className="muted micro">
              {runtime
                ? currentTime
                  ? page === "history"
                    ? `回放数据 · ${displayTime(currentTime)} CST`
                    : runtime.selectedRealtimeSession === "live"
                      ? `实时数据 · ${displayTime(currentTime)} CST`
                      : `上次会话数据（非实时） · ${displayTime(
                          currentTime,
                        )} CST`
                  : "等待数据接入"
                : "演示数据 · 2026-09-10 01:16:00 CST"}
            </span>
          </div>
        )}
      </>
    );
  }
  function Overview() {
    return (
      <HydraulicOverview
        wells={overviewWellModels}
        ack={ack}
        stamp={
          runtime
            ? currentTime
              ? `实时数据 · ${displayTime(currentTime)} CST`
              : "等待数据接入"
            : "演示数据 · 2026-09-10 01:16 CST"
        }
        enabled={overviewRunState}
        onToggle={(id) => {
          if (!canOperate) { setToast('当前账号没有监测操作权限'); return; }
          if (runtime) {
            // 总览的开始/暂停只负责实时监测，完全不涉及历史回放。
            const state = runtime.wellRuntimeStates?.[id];
            if (realtimeMonitoringActive(state)) {
              Promise.resolve(runtime.pauseRealtimeMonitoring?.(id)).then(result => {
                if (result?.ok === false) setToast(result.message || '停止未获确认');
              }).catch(error => setToast(error.message || '停止未获确认'));
            } else {
              Promise.resolve(runtime.startRealtimeMonitoring?.(id))
                .then((result) => {
                  // 后端拒绝启动（例如没有新鲜实时远传数据）必须说出来，否则
                  // 「开始」看起来就是没反应，也就永远走不到「暂停」。
                  if (result && result.ok === false && result.message) {
                    setToast(result.message);
                  }
                })
                .catch(() => undefined);
            }
            return;
          }
          setMonitorEnabled((v) => ({ ...v, [id]: !v[id] }));
        }}
        onMonitor={(id) => {
          setWell(id);
          if (runtime) runtime?.selectWell?.(id);
          setFollow(monitorEnabledMap[id]);
          go("monitoring");
        }}
        onReplay={(id) => {
          setWell(id);
          if (runtime) {
            runtime?.updateWellMonitoringMode?.(id, "historyReplay");
            runtime?.selectWell?.(id, "historyReplay");
          }
          setPlay(false);
          go("history");
        }}
        onEvent={(id) => {
          const record = runtime
            ? eventList.find((event) => event[7]?.wellId === id && isLiveIncident(event[7]))
            : null;
          if (runtime && !record) { setToast("该井事件详情暂不可用"); return; }
          openEvent(record || undefined);
        }}
        onManage={() => go("wells")}
      />
    );
  }
  function Alarms() {
    const filtered = eventList
      .filter((e) =>
        alarmFilter === "观察队列"
          ? e[2] === 1
          : alarmFilter === "未确认"
            ? e[6] === "未确认"
            : alarmFilter === "已结束"
              ? isEventEnded(e[7])
            : formalEventLevel(e[7]) >= 2,
      )
      .filter((e) =>
        [e[1], e[3], e[7]?.code, e[7]?.backendEventId, e[7]?.warningId].filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase()),
      );
    // 分页：回放会连续产生大量事件，全量渲染会把页面无限拉长。
    // Alarms() 是普通函数调用（非组件），不能用 useEffect——筛选/搜索的
    // 页码重置放在各自的事件处理器里完成。
    const pageSize = 20;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(Math.max(1, alarmPage), totalPages);
    const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
    const selected =
      runtime
        ? paged.find(matchesSelectedEvent) || paged[0] || null
        : filtered.find((e) => e[0] === selectedEvent) || filtered[0];
    // The preview headline is the measured fact (elapsed time); the backend
    // narrative moves into a readable paragraph instead of 28px prose.
    const selectedAlert = runtime ? selected?.[7] : null;
    const previewHeadline = selectedAlert
      ? eventDurationLabel(selectedAlert)
      : selected?.[4];
    const previewDetail = selectedAlert ? eventPresentation(selectedAlert).description : "";
    return (
      <div className="page events-workspace-page">
        <Heading eyebrow="EVENT WORKSPACE" title="报警与事件">
          <Button
            disabled={!filtered.length}
            onClick={() =>
              downloadCsv(
                runtime ? "报警事件.csv" : "报警事件-演示.csv",
                [
                  [
                    "时间",
                    "井号",
                    "级别",
                    "事件",
                    "证据摘要",
                    "状态",
                    "人工确认",
                  ],
                  ...filtered.map((e) => e.slice(0, 7)),
                ],
              )
            }
          >
            <DownloadSimple size={16} />
            导出记录
          </Button>
        </Heading>
        <div className="alarm-summary">
          <div>
            <span className="amber">●</span>
            <b>{pendingCount}</b>待确认
          </div>
          <div>
            <b>{activeCount}</b>未结束事件
          </div>
          <div>
            <b>{endedCount}</b>已结束
          </div>
          <div className="muted">
            <b>{watchCount}</b>L1 观察
          </div>
          <span className="spacer" />
          <p>{selectedWell?.wellName || "当前井"} · 已加载 {eventList.length}{persistedEventState?.hasMore ? ` / ${persistedEventState.total}` : ""} 个事件</p>
        </div>
        <Tabs
          items={["全部事件", "未确认", "已结束", "观察队列"]}
          value={alarmFilter}
          onChange={(next) => {
            setAlarmFilter(next);
            setAlarmPage(1);
          }}
        />
        <div className="toolbar">
          {runtime && <label className="event-well-filter"><span>所属井</span><select aria-label="事件所属井" value={runtime.selectedWellId} onChange={event => {
            setSelectedEventId(null); setSelectedEventSnapshot(null); setEventDetailSnapshot(null); setAlarmPage(1); setQuery('');
            runtime.selectWell?.(event.target.value);
          }}>{(runtime.wells || []).map(item => <option key={item.wellId} value={item.wellId}>{item.wellName || item.wellId}</option>)}</select></label>}
          <label className="search">
            <MagnifyingGlass size={16} />
            <input
              placeholder={persistedEventState?.hasMore ? "搜索已加载标题或编号" : "搜索事件标题或编号"}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setAlarmPage(1);
              }}
            />
          </label>
          <span className="spacer" />
          <span className="muted">
            {persistedEventState?.status === "loading" ? "正在加载事件记录" : persistedEventState?.status === "error" ? eventList.length ? "事件更新失败 · 显示已加载记录" : "事件记录读取失败" : `${filtered.length} 条记录 · 第 ${safePage}/${totalPages} 页`}
          </span>
          {persistedEventState?.status === "error" && <Button small onClick={() => runtime?.refreshPersistedEvents?.()}>重试</Button>}
        </div>
        <div
          className={`alarm-workspace${filtered.length ? "" : " alarm-empty"}`}
        >
          <div className="event-list">
            {paged.map((e) => (
              <button
                className={`event-row ${
                  runtime
                    ? selected === e
                      ? "selected"
                      : ""
                    : selected?.[0] === e[0]
                      ? "selected"
                      : ""
                }`}
                aria-pressed={
                  runtime ? selected === e : selected?.[0] === e[0]
                }
                key={e[7]?.code || e[7]?.backendEventId || e[7]?.warningId || e[7]?.id || `${e[0]}-${e[1]}-${e[3]}`}
                onClick={() =>
                  runtime
                    ? (() => {
                        setSelectedEventId(e[7]?.code || e[7]?.backendEventId || e[7]?.warningId || e[7]?.id || null);
                        setSelectedEventSnapshot(e);
                      })()
                    : setSelectedEvent(e[0])
                }
              >
                <div className="event-row-time">
                  {e[0]}
                  <small>
                    {runtime
                      ? String(e[7]?.date || e[7]?.time || "").slice(0, 10)
                      : `2026-09-${e[0].startsWith("昨日") ? "09" : "10"}`}
                  </small>
                </div>
                <div>
                  <div className="event-row-title">
                    <Badge level={e[2]}>最高 L{e[2]}</Badge>
                    <b>{e[3]}</b>
                  </div>
                  <p>
                    {e[1]} <span>·</span> {e[4]}
                  </p>
                </div>
                <div className="right">
                  <b className={e[6] === "未确认" ? "amber" : "muted"}>
                    {e[6]}
                  </b>
                  <p>
                    {e[5]} <CaretRight size={15} />
                  </p>
                </div>
              </button>
            ))}
            {!filtered.length && (
              <div className="empty">
                {persistedEventState?.status === "error" ? <Warning size={40} /> : <CheckCircle size={40} />}
                <b>
                  {persistedEventState?.status === "loading" ? "正在加载事件记录" : persistedEventState?.status === "error" ? "事件记录加载失败" : query
                    ? "没有匹配的事件，请调整搜索条件"
                    : runtime && !eventList.length
                      ? "当前暂无报警事件"
                      : "当前筛选下无事件"}
                </b>
                <p className="muted">
                  {persistedEventState?.status === "loading" ? "请稍候" : persistedEventState?.status === "error" ? "暂时无法获取事件记录，请重试。" : query
                    ? "换个井号或关键字试试；清空搜索框可查看全部记录。"
                    : runtime && !eventList.length
                      ? "当前井暂无告警事件记录。"
                      : "切换上方筛选页签可查看其他类别的事件。"}
                </p>
              </div>
            )}
            {totalPages > 1 && (
              <div className="list-pager">
                <Button
                  small
                  disabled={safePage <= 1}
                  onClick={() => setAlarmPage(safePage - 1)}
                >
                  上一页
                </Button>
                {Array.from({ length: totalPages }, (_, index) => index + 1)
                  .filter(
                    (page) =>
                      page === 1
                      || page === totalPages
                      || Math.abs(page - safePage) <= 1,
                  )
                  .map((page, index, pages) => (
                    <span className="list-pager-pages" key={page}>
                      {index > 0 && page - pages[index - 1] > 1 ? (
                        <span className="muted">…</span>
                      ) : null}
                      <button
                        className={page === safePage ? "active" : ""}
                        onClick={() => setAlarmPage(page)}
                      >
                        {page}
                      </button>
                    </span>
                  ))}
                <Button
                  small
                  disabled={safePage >= totalPages}
                  onClick={() => setAlarmPage(safePage + 1)}
                >
                  下一页
                </Button>
              </div>
            )}
            <div className="list-note">
              共 {filtered.length} 个事件
              {persistedEventState?.hasMore && <Button small disabled={persistedEventState.status === "loading"} onClick={() => runtime?.loadMorePersistedEvents?.()}>加载更早事件</Button>}
            </div>
          </div>
          {selected && (
            <aside className="event-preview" aria-label="选中事件摘要">
              <div className="event-preview-content">
              <div className="eyebrow">事件摘要 · {selected[1]}</div>
              <h2>{selected[3]}</h2>
              <p>
                <Badge level={selected[2]}>最高 L{selected[2]}</Badge>{" "}
                <span className={selected[6] === "未确认" ? "amber" : "muted"}>
                  {selected[6]}
                </span>
              </p>
              <div className="preview-duration-label">事件历时</div><div className="preview-number">{previewHeadline}</div>
              {previewDetail && <p className="preview-detail">{previewDetail}</p>}
              <dl>
                <dt>开始时间</dt>
                <dd>{formatSourceDateTime(eventStartTime(selected[7])) || selected[0]}</dd>
                <dt>当前告警</dt>
                <dd>L{eventCurrentLevel(selected[7])}</dd>
                <dt>最高告警</dt>
                <dd>L{selected[2]}</dd>
                <dt>事件编号</dt>
                <dd>{selected[7]?.code || "—"}</dd>
                <dt>事件状态</dt>
                <dd>{selected[5]}</dd>
              </dl>
              </div>
              <div className="event-preview-action">
              <Button primary onClick={() => openEvent(selected)}>
                查看事件详情 <ArrowRight size={16} />
              </Button>
              </div>
            </aside>
          )}
        </div>
      </div>
    );
  }
  function Event() {
    const record = activeEventRecord;
    if (!record)
      return (
        <div className="page event-page">
          <button className="back" onClick={() => go("alarms")}>
            <ArrowLeft size={15} />
            报警与事件
          </button>
          <Heading
            eyebrow="EVENT"
            title={eventDetailState.status === "loading" ? "正在加载事件" : selectedEventId != null ? "事件记录暂不可用" : "暂无事件记录"}
          >
            <span className="muted">{eventDetailState.status === 'loading' ? '读取中' : selectedEventId != null ? '记录不可用' : '尚无事件'}</span>
          </Heading>
          <div className="evidence-empty event-empty">
            <b>
              {eventDetailState.status === "loading" ? "正在读取事件记录" : selectedEventId != null
                ? "事件记录暂不可用"
                : "当前井暂无正式事件记录"}
            </b>
            <p>
              {selectedEventId != null
                ? "事件记录暂不可用，请稍后重试。"
                : "当前井暂无事件记录。"}
            </p>
            {runtime && persistedEventState?.message && (
              <p className="muted">{persistedEventState.message}</p>
            )}
            {eventDetailState.status === "error" && <Button onClick={() => setEventDetailRetry(value => value + 1)}>重新加载事件</Button>}
          </div>
        </div>
      );
    const eventAcknowledged = record[6] === "已确认";
    const detailLoading =
      runtime && eventDetailState.status === "loading";
    const detailTrendReady =
      eventDetailState.status === "ready" &&
      Array.isArray(eventDetailSnapshot?.trend) &&
      eventDetailSnapshot.trend.length > 0;
    // Event measurements are read only from this event detail response.
    const eventFallbackTrend = [];
    const eventEvidenceGroups = runtime
      ? stableDetailGroups
      : groups;
    const detailTrend = Array.isArray(eventDetailSnapshot?.trend) ? eventDetailSnapshot.trend : [];
    // detail 到达前不展示任何曲线（加载占位），避免先闪一段错误的当前回放窗口。
    const evidenceTrend = detailLoading ? [] : detailTrend.length ? detailTrend : eventFallbackTrend;
    // 证据图 X 轴与事件元数据同源：时间按项目 source-civil 契约统一展示
    // 时钟（此前直接切原文，曲线显示 05:xx 而阶段/标题是 13:xx）。
    const evidenceTimeLabels = runtime && evidenceTrend.length >= 2
      ? evidenceTrend.map((point) => {
          const text = String(point?.sampleTime || point?.time || "");
          return stageClock(text) || displayTime(text, false) || text.slice(0, 16);
        })
      : null;
    const eventEvidenceAt = runtime
      ? eventRelativeMinute(
          eventStartTime(record[7]),
          evidenceTrend.map((point) => ({ time: point.sampleTime || point.time })),
        )
      : 24;
    const eventFrame = eventDetailSnapshot?.latestFrame || {};
    // 后端确认记录：处置时间线使用真实确认人与时间，而非当前会话时钟。
    const evidenceFrame = eventFrame.sampleTime
      ? eventFrame
      : (detailTrend.at(-1) || eventFallbackTrend.at(-1) || {});
    const evidenceMetricValue = evidenceMetric(record[7], evidenceFrame);
    const evidenceSignals = eventPresentation(record[7]).abnormalParameters
      .map((signal) => String(signal || "").trim())
      .filter(Boolean);
    if (!runtime && record[0] !== "01:10:00")
      return (
        <div className="page event-page">
          <button className="back" onClick={() => go("alarms")}>
            <ArrowLeft size={15} />
            报警与事件
          </button>
          <Heading eyebrow={`EVENT RECORD · ${record[1]}`} title={record[3]}>
            <Badge level={record[2]}>最高 L{record[2]}</Badge>
            <span className="muted">{record[5]}</span>
          </Heading>
          <div className="event-meta">
            {record[1]}
            <span>开始 {record[0]} CST</span>
            <span>人工状态：{record[6]}</span>
          </div>
          <Stats
            items={[
              ["所属井", record[1]],
              ["证据摘要", record[4]],
              ["事件状态", record[5]],
              ["人工确认", record[6]],
            ]}
          />
          <section className="section">
            <h2>记录摘要</h2>
            <p>
              {record[3]} · {record[4]}
            </p>
            <div className="inline-note">
              此演示记录未附逐点曲线及处置日志。
            </div>
          </section>
        </div>
      );
    const detailLifecycle = Array.isArray(eventDetailSnapshot?.lifecycle)
      ? eventDetailSnapshot.lifecycle.map((node) => ({
          ...node,
          eventId: record[7]?.backendEventId,
          timestamp: node.sampleTime,
          eventName: node.eventName,
          publicLevel: node.publicLevel,
          reason: node.reason,
        }))
      : [];
    const lifecycleSource = detailLifecycle.length ? detailLifecycle : (runtime?.lifecycleNodes || []);
    const lifecycle = lifecycleSource.filter(
      (node) =>
        detailLifecycle.length ||
        !record[7]?.backendEventId ||
        eventIdsEquivalent(node.eventId, record[7].backendEventId),
    ).sort((a, b) => {
      const left = sourceTimeMs(a.timestamp);
      const right = sourceTimeMs(b.timestamp);
      if (Number.isFinite(left) && Number.isFinite(right)) return left - right;
      return String(a.timestamp || "").localeCompare(String(b.timestamp || ""));
    });
    // 变化过程数据：参数分阶段变化 + 事件阶段 + 简短摘要（详见 EventProcess.jsx）。
    const progressionSource = detailTrend.length ? detailTrend : eventFallbackTrend;
    const parameterProgression = runtime ? stableDetailProgression : buildParameterProgression(
      progressionSource,
      lifecycle.map((node) => node.timestamp),
      [record[3], record[7]?.primaryParameter, ...(record[7]?.abnormalParameters || []), ...(record[7]?.activeSignals || [])]
        .filter(Boolean)
        .join("、"),
      eventFrame,
    );
    const eventStageList = runtime ? buildEventStages(lifecycle, []) : [];

    const chronologyRecords = runtime
      ? eventStageList.map((stage) => ({
          time: displayTime(stage.time),
          date: formatSourceDateTime(stage.time).slice(0, 10),
          timestamp: stage.time,
          title: stage.text,
          level: stage.level !== null && stage.level !== undefined ? `L${stage.level}` : "",
          kind: stage.kind === "warn" || stage.kind === "peak" ? "warn" : stage.kind === "recover" ? "observe" : "signal",
          detail: "",
        }))
      : undefined;
    const chronologyContext = runtime
      ? {
          eventKey: `${record[1]} · ${record[7]?.backendEventId || record[7]?.warningId || "--"}`,
          title: record[3],
          discovered: lifecycle[0]
            ? displayTime(lifecycle[0].timestamp, false)
            : record[0],
          triggered: formatSourceDateTime(eventStartTime(record[7])) || record[0],
          level: `L${eventCurrentLevel(record[7])}`,
          peakLevel: `L${record[2]}`,
          status: record[5],
          manual: eventAcknowledged ? "已确认" : record[6],
        }
      : undefined;
    return (
      <div className="page event-page">
        <EventDetailHeader
          title={record[3]} well={record[1]}
          eventId={record[7]?.backendEventId || record[7]?.warningId || '演示事件'}
          currentLevel={eventCurrentLevel(record[7])} peakLevel={record[2]}
          status={record[5]} duration={eventDurationLabel(record[7])}
          depth={runtime ? formatDepth(eventFrame?.wellDepth ?? record[7]?.wellDepth) : formatDepth(currentWell.depth)}
          acknowledged={eventAcknowledged} manualStatus={record[6]}
          canAcknowledge={canOperate && !!record[7]?.warningId}
          onBack={() => go('alarms')}
          onReplay={() => {
            if (historyIsRunning) { setToast("请先暂停当前回放，再定位事件起点"); return; }
            chooseHistoryStart(formatSourceDateTime(eventStartTime(record[7])));
            go("history");
          }}
          onAcknowledge={() => setModal('ack')}
        />
        {runtime && ['loading', 'error'].includes(eventDetailState.status) && <div className={`event-load-state ${eventDetailState.status}`} role={eventDetailState.status === 'error' ? 'alert' : 'status'}>
          {eventDetailState.status === 'loading' ? <><span className="event-loading-dot"/>正在读取事件测量与状态记录…</> : <><Warning size={16}/><span>{eventDetailState.message}{detailTrend.length ? ' · 以下保留上次读取的记录' : ''}</span><Button small onClick={() => setEventDetailRetry(value => value + 1)}>重新加载</Button></>}
        </div>}
        {runtime && detailMatchesSelection(eventDetailSnapshot, activeEventCode) && (eventDetailSnapshot?.trendNextCursor || eventTrendBefore) && <div className="event-load-state" role="status">
          <span>当前显示{eventTrendBefore ? '较早' : '最新'}一段测点，每段最多 {eventDetailSnapshot.trendPointLimit || 2000} 个</span>
          {eventDetailSnapshot?.trendNextCursor && <Button small disabled={eventDetailState.status === 'loading'} onClick={() => setEventTrendBefore(eventDetailSnapshot.trendNextCursor)}>查看更早测点</Button>}
          {eventTrendBefore && <Button small disabled={eventDetailState.status === 'loading'} onClick={() => setEventTrendBefore(null)}>返回最新测点</Button>}
        </div>}
        <Tabs
          items={["概览", "证据与参数", "事件时间线", "处置记录"]}
          value={tab}
          onChange={setTab}
          panelId="event-detail-panel"
        />
        <div id="event-detail-panel" className="event-detail-panel" role="tabpanel" aria-labelledby={`event-detail-panel-tab-${['概览','证据与参数','事件时间线','处置记录'].indexOf(tab)}`} tabIndex={0}>
        {tab === "事件时间线" ? (
          <EventChronology
            ack={eventAcknowledged}
            notes={notes}
            records={chronologyRecords}
            context={chronologyContext}
            loadState={eventDetailState.status}
          />
        ) : tab === "处置记录" ? (
          <div className="event-review-layout">
            <section className="event-review-history">
              <div className="evidence-title"><h2>人工复核记录</h2><span className="muted">{eventDetailSnapshot?.acknowledgements?.length || 0} 条记录</span></div>
              <p className="event-section-caption">记录确认人、复核时间与现场说明。</p>
              {(eventDetailSnapshot?.acknowledgements || []).map((entry, index) => <article className="event-review-entry" key={entry.acknowledgementId || index}>
                <span className="event-review-marker"><CheckCircle size={18}/></span><div><div className="event-review-entry-heading"><b>{entry.action === 'false-positive' ? '标记误报' : '确认已知悉'}</b><time>{formatSourceDateTime(entry.acknowledgedAt) || '—'}</time></div><p className="event-review-author">{entry.user || '—'}</p><p className="event-review-comment">{entry.comment || '未填写备注'}</p></div>
              </article>)}
              {!eventDetailSnapshot?.acknowledgements?.length && <div className="event-review-empty"><Clock size={28}/><h3>{detailLoading ? '正在读取复核记录' : eventDetailState.status === 'error' ? '复核记录读取失败' : '尚无人工复核记录'}</h3><p>{detailLoading ? '请稍候。' : eventDetailState.status === 'error' ? '请重新加载后查看。' : '完成现场核查后，可确认已知悉并填写备注。'}</p></div>}
            </section>
            <aside className="event-review-actions">
              <div className="eyebrow">人工复核</div><h2>{eventAcknowledged ? '已完成知悉确认' : '等待现场核查'}</h2>
              <p>确认已知悉后，告警等级与事件状态仍按监测结果更新。</p>
              <Button primary disabled={!canOperate || eventAcknowledged || !record[7]?.warningId} onClick={() => setModal("ack")}>确认已知悉</Button>
              <div className="event-review-secondary"><h3>误报复核</h3><p>核实为误报后，填写判断依据并保存复核记录。</p><Button disabled={!canOperate || !record[7]?.warningId} onClick={() => setModal("false")}>标记误报</Button></div>
            </aside>
          </div>
        ) : tab === "概览" ? (
          <div className="evidence-layout overview-layout">
            <section className="evidence-main">
              <div className="overview-hero">
                <div className="overview-hero-main">
                  <span className="en">异常观测{eventDetailSnapshot?.descriptionSampleTime ? ` · ${formatSourceDateTime(eventDetailSnapshot.descriptionSampleTime)}` : ""}</span>
                  <p className="event-fact-description">{runtime ? eventPresentation(record[7]).description : record[3]}</p>
                </div>
                <dl className="overview-dl">
                  <dt>开始时间</dt>
                  <dd>{formatSourceDateTime(eventStartTime(record[7])) || record[0]}</dd>
                  <dt>结束</dt>
                  <dd>{isEventEnded(record[7]) ? formatSourceDateTime(eventEndTime(record[7])) || "—" : "进行中"}</dd>
                  <dt>异常参数</dt>
                  <dd>{evidenceSignals.length ? evidenceSignals.join("、") : eventParameterLabel(record[7])}</dd>
                </dl>
              </div>
              {eventEvidenceGroups[0] ? (
                <div className="evidence-plot">
                  <div className="evidence-title"><h2>事件窗口趋势</h2><span className="muted">虚线标记事件起点</span></div>
                  <MiniLegend series={eventEvidenceGroups[0].series} />
                  <Plot
                    series={eventEvidenceGroups[0].series}
                    eventAt={eventEvidenceAt}
                    event={Number.isFinite(eventEvidenceAt)}
                    timeLabels={evidenceTimeLabels}
                  />
                </div>
              ) : (
                <div className="inline-note">{detailLoading ? "正在加载事件参数" : eventDetailState.status === "error" ? "事件参数读取失败" : "暂无事件参数曲线"}</div>
              )}
              <div className="event-stages-heading"><h3>事件阶段</h3><button className="event-text-action" onClick={() => setTab('事件时间线')}>全部 {eventStageList.length} 条 <ArrowRight size={14}/></button></div>
              {detailLoading ? <div className="inline-note">正在读取事件状态记录</div> : <EventStagesList stages={eventStageList} limit={4} />}
            </section>
            <aside className="evidence-side">
              <div className="eyebrow">EVIDENCE SUMMARY</div>
              <h2>末次测量</h2>
              <div className="evidence-kpi">
                <span>{evidenceMetricValue.label}</span>
                <strong>
                  {runtime && evidenceMetricValue.value != null
                    ? evidenceMetricValue.value.toFixed(2)
                    : runtime ? "—" : "102.10"}{" "}
                  <small>{runtime ? evidenceMetricValue.unit : "m³"}</small>
                </strong>
                <p className="evidence-description">测量时间 {displayTime(evidenceFrame.sampleTime || record[7]?.lastTime || "—")}</p>
              </div>
              <dl className="event-observation-facts"><dt>异常参数</dt><dd>{evidenceSignals.join('、') || '—'}</dd><dt>窗口测点</dt><dd>{detailTrend.length ? `${detailTrend.length} 个` : '—'}</dd><dt>异常观测时间</dt><dd>{formatSourceDateTime(eventDetailSnapshot?.descriptionSampleTime) || '—'}</dd></dl>
              <Button onClick={() => setTab("证据与参数")}>
                查看证据与参数 <ArrowRight size={16} />
              </Button>
              <Button onClick={() => go("monitoring")}>
                返回实时监测 <ArrowRight size={16} />
              </Button>
            </aside>
          </div>
        ) : (
          <div className="evidence-layout">
            <section className="evidence-main">
              {!detailLoading && eventDetailState.status === 'ready' && <EvidenceComparisonCards comparisons={eventDetailSnapshot?.evidenceComparisons} trend={detailTrend}/>}
              <div className="evidence-title">
                <h2>事件参数趋势</h2>
                <button className="event-text-action" onClick={() => document.getElementById('event-parameter-statistics')?.focus()}>参数统计 / 分段变化 <ArrowRight size={14}/></button>
                <span className="muted">
                  {runtime
                    ? eventTrendBefore ? '较早测点分段 · 按需翻页'
                      : eventDetailSnapshot?.trendIncludesReferenceContext
                      ? "实测与判定参考窗口 · 虚线为事件起点"
                      : isEventEnded(record[7])
                      ? "事件时间范围 · 虚线为起始时刻"
                      : "事件进行中 · 每 5 秒更新"
                    : "00:46—01:16 · 虚线为触发时刻"}
                </span>
              </div>
              {runtime && eventDetailState.message && (
                <div
                  className={`evidence-status${
                    eventDetailState.status === "error" ? " is-error" : ""
                  }`}
                >
                  <span>
                    {eventDetailState.status === "loading"
                      ? "读取中"
                      : eventDetailState.status === "error"
                        ? "读取失败"
                        : "已同步"}
                  </span>
                  {eventDetailState.message}
                  {eventDetailState.status === "error" && <Button small onClick={() => setEventDetailRetry(value => value + 1)}>重试</Button>}
                </div>
              )}
              {eventEvidenceGroups.map((group) => (
                <div className="evidence-plot" key={group.name}>
                  <MiniLegend series={group.series} />
                  <Plot
                    series={group.series}
                    eventAt={eventEvidenceAt}
                    event={Number.isFinite(eventEvidenceAt)}
                    timeLabels={evidenceTimeLabels}
                  />
                </div>
              ))}
              {runtime && !eventEvidenceGroups.length && (
                <div className="evidence-empty">
                  <b>该事件暂无可用的事件窗口曲线</b>
                  <p>
                    {eventDetailState.status === "loading"
                      ? "正在加载事件参数。"
                      : eventDetailState.status === "error"
                        ? eventDetailState.message
                        : `暂无以下参数的事件测点：${
                            evidenceSignals.length
                              ? evidenceSignals.join("、")
                              : "异常参数未标注"
                          }。`}
                  </p>
                </div>
              )}
              <div id="event-parameter-statistics" tabIndex={-1} className="evidence-title" style={{ marginTop: 18 }}>
                <h2>异常参数变化过程</h2>
                <span className="muted">{eventDetailSnapshot?.trendIncludesReferenceContext ? '当前显示窗口内测量变化（含判定参考）' : '事件窗口内测量变化'}</span>
              </div>
              <ParameterProgressionCards progression={parameterProgression} />
            </section>
            <aside className="evidence-side">
              <div className="eyebrow">EVIDENCE SUMMARY</div>
              <h2>末次测量</h2>
              <div className="evidence-kpi">
                <span>{evidenceMetricValue.label}</span>
                <strong>
                  {runtime && evidenceMetricValue.value != null
                    ? evidenceMetricValue.value.toFixed(2)
                    : runtime ? "—" : "102.10"}{" "}
                  <small>{runtime ? evidenceMetricValue.unit : "m³"}</small>
                </strong>
                <div className="muted" style={{ marginTop: 12 }}>
                  异常观测{eventDetailSnapshot?.descriptionSampleTime ? ` · ${formatSourceDateTime(eventDetailSnapshot.descriptionSampleTime)}` : ""}
                </div>
                <p className="evidence-description">{runtime ? eventPresentation(record[7]).description : "较参考值 +4.1 m³"}</p>

              </div>
              <dl>
                <dt>异常参数</dt>
                <dd>{runtime ? (evidenceSignals.length ? evidenceSignals.join("、") : "—") : "总池体积"}</dd>
                <dt>测量时间</dt>
                <dd>{displayTime(evidenceFrame.sampleTime || record[7]?.lastTime || record[0])}</dd>
                <dt>开始时间</dt>
                <dd>{displayTime(record[7]?.time || record[7]?.startTime || record[0])}</dd>
                <dt>结束时间</dt>
                <dd>{runtime ? (isEventEnded(record[7]) ? displayTime(record[7]?.endTime || record[7]?.lastTime) : "进行中") : "—"}</dd>
                <dt>数据样本</dt>
                <dd>{runtime ? (detailTrend.length || record[7]?.count || "—") : "完整"}</dd>
                <dt>曲线通道</dt>
                <dd>
                  {eventEvidenceGroups.length
                    ? eventEvidenceGroups
                        .flatMap((group) =>
                          group.series.map((series) => series.name),
                        )
                        .join("、")
                    : "—"}
                </dd>
              </dl>
              <h3>事件阶段</h3>
              {runtime ? (
                detailLoading ? <div className="inline-note">正在读取事件状态记录…</div> : eventDetailState.status === 'error' && !eventStageList.length ? <div className="inline-note">事件状态记录读取失败</div> : <EventStagesList stages={eventStageList} limit={6} />
              ) : (
                <div className="timeline">
                  <p>
                    <b>00:58</b>池体积开始持续上升
                  </p>
                  <p>
                    <b>01:06</b>L1 观察，继续积累证据
                  </p>
                  <p className="amber">
                    <b>01:10</b>达到 L2，进入报警队列
                  </p>
                  <p>
                    <b>01:16</b>事件仍在持续
                  </p>
                </div>
              )}
              <Button onClick={() => go("monitoring")}>
                返回实时监测 <ArrowRight size={16} />
              </Button>
            </aside>
          </div>
        )}
        </div>
      </div>
    );
  }
  function Baseline() {
    const baseline = runtime
      ? runtime.selectedWellView?.backendDetection?.baselineSnapshot
      : {
          ready: true,
          warmup: false,
          readyChannelCount: 5,
          channelCount: 6,
          frozenChannelCount: 1,
          minimumReferenceSamples: 60,
          minimumReferenceExposureSeconds: 120,
          source: "当前工况参考库",
          lastUpdatedAt: "01:15:58",
          channels: [
            ["standpipe_pressure", "立管压力", 22.2e6, 21.7e6, 128, true, false],
            ["outlet_flow", "出口流量", 42.5, 38.1, 128, true, false],
            ["total_pit_volume", "总池体积", 102.1, 98, 128, true, false],
            ["drilling_load", "钻压", 229, 207, 86, true, false],
            ["rotary_speed", "转速", 165, 155, 122, true, false],
            ["torque", "扭矩", 6.1, null, 0, false, true],
          ].map(
            ([
              channel,
              label,
              currentSiValue,
              expectedSiValue,
              supportingSampleCount,
              ready,
              frozen,
            ]) => ({
              channel,
              label,
              currentSiValue,
              expectedSiValue,
              supportingSampleCount,
              activeSampleCount: 0,
              candidateSampleCount: 0,
              ready,
              frozen,
              state: frozen ? "Quarantine" : "Active",
            }),
          ),
        };
    const baselineChannels = baseline?.channels || [];
    const hasReferenceSnapshot = !runtime || (runtime.selectedWellView?.backendDetection?.baselineAvailable ?? baselineChannels.length > 0);
    const sampleCount = baselineChannels.reduce(
      (maximum, channel) =>
        Math.max(
          maximum,
          finite(channel.supportingSampleCount),
          finite(channel.activeSampleCount),
          finite(channel.candidateSampleCount),
        ),
      0,
    );
    // 参考窗口通道：表格里每个参数都能切上来对照实时曲线与参考中心。
    // 参考值与表格同源（后端基线库 expectedSiValue），SI 统一换算为显示口径。
    const refChannelOptions = [
      { key: "standpipe_pressure", label: baselineChannels.find(channel => channel.channel === "standpipe_pressure")?.label || "立管压力" },
      { key: "casing_pressure", label: "套管压力" },
      { key: "outlet_flow", label: "出口流量" },
      { key: "total_pit_volume", label: "总池体积" },
      { key: "drilling_load", label: "钻压" },
      { key: "rotary_speed", label: "转速" },
      { key: "torque", label: "扭矩" },
      { key: "total_gas", label: "全烃" },
    ];
    const refChannelSeries = (key) => {
      switch (key) {
        case "standpipe_pressure":
          return groups[2]?.series[0];
        case "casing_pressure":
          return groups[2]?.series[1];
        case "outlet_flow":
          return groups[0]?.series[1];
        case "total_pit_volume":
          return groups[1]?.series[0];
        case "drilling_load":
          return groups[3]?.series[0];
        case "rotary_speed":
          return groups[4]?.series[0];
        case "torque":
          return groups[4]?.series[1];
        case "total_gas":
          return groups[5]?.series[0];
        default:
          return groups[2]?.series[0];
      }
    };
    const refChannelRow = baselineChannels.find(
      (channel) => channel.channel === refChannel,
    );
    const refChannelLabel =
      refChannelRow?.label ||
      refChannelOptions.find((option) => option.key === refChannel)?.label ||
      "参数";
    const refSeries = refChannelSeries(refChannel) || groups[2].series[0];
    const refUnit = refSeries.unit;
    const displayOutletUnit = runtime ? runtimeCurrent.outletUnit || '' : '%';
    const displayOutletSemantic = runtime ? runtimeCurrent.outletSemantic || '' : 'ValveOpeningProxy';
    const toDisplayNumeric = (key, value) => referenceSiToDisplay(key, value, displayOutletUnit, displayOutletSemantic);
    const refValue = toDisplayNumeric(
      refChannel,
      refChannelRow?.expectedSiValue,
    );
    // 参考窗口曲线优先用真实历史序列（原始值随时间波动）；未加载时回退当前回放窗口。
    const historyRecords =
      refHistory && refHistory.wellId === runtime?.selectedWellId ? refHistory.records : null;
    const readChannel = (key, record) => {
      const pickField = (...keys) => {
        for (const k of keys) if (record[k] !== undefined && record[k] !== null) return Number(record[k]);
        return null;
      };
      switch (key) {
        case "standpipe_pressure":
          if (refChannelRow?.quantity === "standpipe_plus_aligned_casing")
            return referenceComparisonValue(record, key, refChannelRow.quantity);
          return pickField("spp", "Spp");
        case "casing_pressure":
          return pickField("casingPressure", "cp", "Cp");
        case "outlet_flow":
          return pickField("flowOut", "outletRaw", "OutletRaw");
        case "total_pit_volume":
          return pickField("pitVolume", "poolRaw", "PoolRaw");
        case "drilling_load":
          return pickField("wob", "Wob");
        case "rotary_speed":
          return pickField("rpm", "rotaryRpm", "RotaryRpm");
        case "torque":
          return pickField("torque", "Torque");
        case "total_gas":
          return pickField("totalGas", "gas", "Gas");
        default:
          return null;
      }
    };
    // 实时演化序列优先：回放推进中每帧的测量值与当时的基线期望值。
    const liveRows =
      refLive && refLive.identity === referenceIdentity ? refLive.rows || [] : [];
    const histRows =
      liveRows.length >= 1
        ? liveRows.map((row) => ({
            record: {
              sampleTime: row.time,
              ...row.measured,
              baseline: {
                channels: row.channels || Object.entries(row.expected || {}).map(
                  ([channel, value]) => ({ channel, expectedSiValue: value }),
                ),
              },
            },
            value: readChannel(refChannel, { ...row.measured, sampleTime: row.time, baseline: { channels: row.channels || [] } }),
            time: String(row.time || ""),
          }))
        : (historyRecords || [])
            .map((record) => ({
              record,
              value: readChannel(refChannel, record),
              time: String(record?.sampleTime ?? record?.SampleTime ?? ""),
            }));
    const sortedRows = histRows.map(row => ({ ...row, ms: parseSourceDateMs(row.time) }))
      .filter(row => row.ms != null).sort((a, b) => a.ms - b.ms);
    const timedRows = sortedRows.flatMap((row, index) => index && row.ms - sortedRows[index - 1].ms > 30_000
      ? [{ ms: (row.ms + sortedRows[index - 1].ms) / 2, value: null, time: '', record: null }, row] : [row]);
    const latestReferenceMs = timedRows.at(-1)?.ms;
    const referenceMinute = row => 30 + (row.ms - latestReferenceMs) / 60000;
    // 逐帧读取当时的基线期望值：参考线随时间轴变化（更新点变值、失效点断开）。
    const readExpected = (key, record) => {
      const baselineBlock = record?.baseline ?? record?.Baseline;
      const channels = baselineBlock?.channels ?? baselineBlock?.Channels;
      const row = (channels || []).find(
        (channel) => (channel.channel ?? channel.Channel) === key,
      );
      if (!row) return null;
      return referenceExpectedValue(record, key, refChannelRow?.quantity || "");
    };
    const refStepPoints =
      timedRows.length >= 1
        ? timedRows.map((row) => {
            const expected = readExpected(refChannel, row.record);
            const value =
              expected == null ? null : toDisplayNumeric(refChannel, expected);
            return [value, referenceMinute(row)];
          })
        : null;
    const refPoints = timedRows.length >= 1
      ? timedRows.map((row) => [
          Number.isFinite(row.value) ? row.value : null,
          referenceMinute(row),
        ])
      : !runtime ? samples(refSeries) : refChannelRow?.quantity === "standpipe_plus_aligned_casing" ? [] : refSeries.points || [];
    const refTimeLabels = timedRows.length >= 1
      ? timedRows.map((row) => row.time.slice(11, 16))
      : null;
    const refRange = adaptiveSeriesRange(
      refPoints.length ? { ...refSeries, points: refPoints } : refSeries,
    );
    const lastReferenceMeasurement = [...refPoints].reverse().map(pointValueOf).find(Number.isFinite);
    const referenceHasMeasurements = Number.isFinite(lastReferenceMeasurement);
    return (
      <div className="page">
        <Heading
          eyebrow="REFERENCE & QUALITY"
          title="工况参考基线"
          desc={`${currentWell.id} · ${runtimeOperation(runtime)} · 参考值与实时趋势对照`}
        >
          <Button disabled={runtime && typeof runtime.resetReferenceBaseline !== "function"} onClick={() => setModal("reset")}>
            <ArrowCounterClockwise size={16} />
            重置参考
          </Button>
        </Heading>
        <Stats
          items={[
            [
              "当前状态",
              !hasReferenceSnapshot
                ? "等待会话"
                : baseline?.ready
                ? "已就绪"
                : baseline?.warmup
                  ? "积累中"
                  : "未就绪",
              "",
            ],
            [
              "有效参考通道",
              `${baseline?.readyChannelCount || 0} / ${baseline?.channelCount || 0}`,
              "",
            ],
            ["有效样本", String(sampleCount), "个"],
            ["隔离通道", String(baseline?.frozenChannelCount || 0), "个"],
          ]}
        />
        <div className="two-col wide-left">
          <section className="section">
            <div className="evidence-title">
              <h2>
                {refChannelLabel}参考窗口 ·{" "}
                {refValue != null
                  ? `参考中心 ${fmtNum(refValue)} ${refUnit}`
                  : runtime
                    ? hasReferenceSnapshot && baseline?.warmup ? "参考积累中" : "暂无参考"
                    : "参考线待就绪"}
              </h2>
              <span className="muted">
                {refHistory?.loading &&
                runtime &&
                !(refLive?.wellId === runtime?.selectedWellId && (refLive?.rows || []).length >= 2)
                  ? "正在加载历史序列…"
                  : refTimeLabels
                    ? `原始序列 · ${refTimeLabels[0]}—${refTimeLabels[refTimeLabels.length - 1]}`
                    : runtime && !referenceHasMeasurements ? "暂无测点" : "最近 30 分钟"}
              </span>
              <select
                aria-label="参考窗口通道"
                value={refChannel}
                onChange={(e) => setRefChannel(e.target.value)}
              >
                {refChannelOptions.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            {(!runtime || referenceHasMeasurements) && <MiniLegend series={[runtime ? {...refSeries, v:lastReferenceMeasurement} : refSeries]} />}
            {(!runtime || referenceHasMeasurements) && (
            <div className="baseline-chart">
              <Plot
                series={[
                  {
                    ...refSeries,
                    points: refPoints,
                    base: refValue != null ? refValue : null,
                    range: refRange,
                  },
                ]}
                event={false}
                reference={!runtime || Boolean(refStepPoints?.some(point => point[0] != null))}
                timeLabels={refTimeLabels}
                referencePoints={refStepPoints}
              />
            </div>
            )}
            {runtime && !referenceHasMeasurements && <p className="inline-note">当前参考窗口暂无可用实测点。</p>}
            <h2>参考通道</h2>
            <table>
              <thead>
                <tr>
                  <th>信号通道</th>
                  <th>实时值</th>
                  <th>参考中心</th>
                  <th>样本 / 状态</th>
                </tr>
              </thead>
              <tbody>
                {baselineChannels
                  .map((channel) => [
                    channel.label || channel.channel,
                    baselineValue(
                      channel.channel,
                      channel.currentSiValue,
                      runtimeCurrent.outletUnit,
                      displayOutletSemantic,
                    ),
                    baselineValue(
                      channel.channel,
                      channel.expectedSiValue,
                      runtimeCurrent.outletUnit,
                      displayOutletSemantic,
                    ),
                    `${Math.max(
                      finite(channel.supportingSampleCount),
                      finite(channel.activeSampleCount),
                      finite(channel.candidateSampleCount),
                    )} · ${baselineState(channel)}`,
                  ])
                  .map((r) => (
                    <tr key={r[0]}>
                      {r.map((c, i) => (
                        <td key={i} className={c.includes("隔离") ? "amber" : ""}>
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                {runtime && !baselineChannels.length && (
                  <tr>
                    <td colSpan={4} className="muted">
                      后端尚未形成参考基线
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          <aside className="section">
            <h2>参考如何更新</h2>
            <dl>
              <dt>参考来源</dt>
              <dd>{baseline?.source || "当前工况参考库"}</dd>
              <dt>工况</dt>
              <dd>{runtime ? runtimeOperation(runtime) : "钻进 · 泵稳定"}</dd>
              <dt>最小样本</dt>
              <dd>{baseline?.minimumReferenceSamples || 60} 个</dd>
              <dt>最短积累时间</dt>
              <dd>
                {baseline?.minimumReferenceExposureSeconds
                  ? `${Math.round(baseline.minimumReferenceExposureSeconds / 60)} min`
                  : "2 min"}
              </dd>
              <dt>最近更新时间</dt>
              <dd>
                {runtime
                  ? displayTime(baseline?.lastUpdatedAt)
                  : "01:15:58"}
              </dd>
            </dl>
            <div className="inline-note">
              异常片段暂停写入参考库，恢复稳定后继续更新。
            </div>
            <h3>数据质量</h3>
            <div className="quality">
              <CheckCircle />
              {baseline?.readyChannelCount || 0} 个通道可用
            </div>
            <div className="quality amber">
              <Warning />
              {baseline?.frozenChannelCount || 0} 个通道已隔离
            </div>
            <p className="muted">
              全烃仅作描述性展示，不作为条件参考库判定通道。
            </p>
          </aside>
        </div>
      </div>
    );
  }
  function Wells() {
    const directoryWells = runtime?.managedProfiles
      ? runtime.managedProfiles.map(profile => {
          const row = wells.find(item => item[6]?.databaseId === profile.wellId);
          return row ? [...row.slice(0, 2), row[2] ?? profile.registeredDepthMax ?? null, ...row.slice(3, 7), profile] : [profile.wellName, [profile.blockName, profile.targetLayer].filter(Boolean).join(' · '), profile.registeredDepthMax ?? null, '未关联', null, '等待数据', null, profile];
        }) : wells;
    return (
      <div className="page">
        <Heading
          eyebrow="WELL DIRECTORY"
          title="井档案"
          desc={runtime ? "井身结构、轨迹与钻具资料，围绕同一口井组织。" : "示例资料 · 井身结构、轨迹与钻具资料。"}
        >
          {runtime?.openCreateWell ? <Button primary onClick={runtime.openCreateWell}>新增井</Button> : <span className="muted">井档案由资料维护系统管理</span>}
        </Heading>
        <div className="toolbar">
          <label className="search">
            <MagnifyingGlass size={17} />
            <input
              placeholder="搜索井号、区域或层位"
              aria-label="搜索井档案"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <span className="spacer" />
          <span className="muted">
            {runtime
              ? `${directoryWells.length} 口井 · ${runtime.monitoredWellIds?.length || 0} 口已加入总览`
              : "4 口井 · 4 个实时数据源"}
          </span>
        </div>
        {runtime?.managedState?.status === 'loading' && <p role="status">正在读取井档案…</p>}
        {runtime?.managedState?.status === 'ready' && runtime.managedState.message && <p role="status">{runtime.managedState.message}</p>}
        {runtime?.managedState?.status === 'error' && <p role="alert">井档案读取失败：{runtime.managedState.message} <Button small onClick={runtime.reloadManagedProfiles}>重试</Button></p>}
        {runtime?.managedState?.status === 'ready' && !directoryWells.length && <p className="inline-note">暂无井档案，可新增井。</p>}
        <table className="well-table">
          <thead>
            <tr>
              <th>井号 / 区域</th>
              <th>当前井深</th>
              <th>工程资料</th>
              <th>数据接入</th>
              <th>状态</th>
              <th>总览展示</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {directoryWells
              .filter((w) => (w[0] + w[1]).includes(query))
              .map((w, i) => (
                <tr key={w[6]?.wellId || w[0]}>
                  <td>
                    <b>{w[0]}</b>
                    <small>{w[1]}</small>
                  </td>
                  <td>
                    {w[2] == null ? "—" : formatDepth(w[2])} <span className="muted">m</span>
                  </td>
                  <td>
                    {runtime ? <span>{w[7] ? `井身 ${w[7].sectionCount} · 测斜 ${w[7].trajectoryCount} · BHA ${w[7].bhaComponentCount}` : '未核实'}</span> : <div className="doc-status">
                      井身 <Check size={13} />
                      　测斜 <Check size={13} />
                      　BHA <Check size={13} />
                    </div>}
                    <small>{runtime ? '更新时间未提供' : '示例 · 更新于 2026-09-09'}</small>
                  </td>
                  <td>
                    {!runtime && <span className="online">● </span>}
                    {runtime
                      ? w[7]?.realtimeTableName || w[6]?.realtimeTableName || "未关联"
                      : `rt_00000${i + 1}`}
                    <small>{runtime ? `最近数据 ${w[5]}` : `示例数据 · ${w[5]}`}</small>
                  </td>
                  <td>
                    {w[4] == null ? <span className="badge">等待数据</span> : <Badge level={w[4]} />}
                  </td>
                  <td>
                    <label className="overview-check">
                      <input
                        type="checkbox"
                        disabled={runtime && !w[6]?.wellId}
                        aria-label={`${w[0]} 总览展示`}
                        checked={isMonitored(w)}
                        onChange={() => toggleMonitored(w)}
                      />
                      <span>{isMonitored(w) ? "已展示" : "未展示"}</span>
                    </label>
                  </td>
                  <td>
                    <Button
                      aria-label={`${w[0]} 查看工程资料`}
                      disabled={runtime && !w[6]?.wellId}
                      onClick={() => {
                        setWell(w[6]?.wellId || w[0]);
                        if (w[6]?.wellId) runtime?.selectWell?.(w[6].wellId);
                        go("engineering");
                      }}
                    >
                      查看资料 <ArrowRight size={15} />
                    </Button>
                    {runtime?.openEditWell && w[7] && <Button aria-label={`编辑 ${w[0]}`} onClick={() => runtime.openEditWell(w[7].wellId)}>编辑</Button>}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    );
  }
  function Engineering() {
    const selected = ["井身结构与 BHA", "测斜轨迹", "数据关联"].includes(tab)
      ? tab
      : "井身结构与 BHA";
    return (
      <div className="page">
        <button className="back" onClick={() => go("wells")}>
          <ArrowLeft size={15} />
          井档案
        </button>
        <Heading
          eyebrow="WELL ENGINEERING"
          title={`${currentWell.id} · 工程资料`}
          desc={
            runtime && !profile?.sections?.length
              ? "当前井工程资料未就绪。"
              : `${currentWell.id} · 井身结构、钻具组合与测斜资料`
          }
        >
          {runtime?.openEditWell && selectedWell?.databaseId && <Button onClick={() => runtime.openEditWell(selectedWell.databaseId)}>编辑井档案</Button>}
          <Button
            onClick={() =>
              downloadCsv(`${currentWell.id}-工程资料.csv`, [
                ["井号", "类别", "名称", "底深或长度 m", "外径或井径 mm"],
                ...engineeringCasingRows.map((r) => [
                  currentWell.id,
                  "井身结构",
                  ...r,
                ]),
                ...engineeringBhaRows.map((r) => [
                  currentWell.id,
                  "BHA",
                  ...r,
                ]),
              ])
            }
          >
            <DownloadSimple size={16} />
            导出资料
          </Button>
        </Heading>
        <Tabs
          items={["井身结构与 BHA", "测斜轨迹", "数据关联"]}
          value={selected}
          onChange={setTab}
        />
        {selected === "井身结构与 BHA" ? (
          <div className="engineering-unified">
            {engineeringReady ? <EngineeringDrawing
              casing={engineeringCasingRows}
              bha={engineeringBhaRows}
              well={currentWell.id}
              depth={engineeringDepth}
              depthLabel={runtime ? "登记井深" : "井深"}
              byDepth={runtimeCasingRows.length > 0}
            /> : <ProfileNotice />}
            <aside className="engineering-parameters">
              {runtime && engineeringDataChecks(profile).length > 0 && <div className="inline-note engineering-data-warning" role="note"><strong>工程资料需核查</strong>{engineeringDataChecks(profile).map((warning) => <div key={warning}>{warning}</div>)}</div>}
              <Tabs
                items={["井身结构参数", "BHA 组合"]}
                value={paramTab}
                onChange={setParamTab}
              />
              <div className="param-scroll">
                {paramTab === "井身结构参数" ? (
                  <table>
                    <thead>
                      <tr>
                        <th>井段</th>
                        <th>底深 m</th>
                        <th>外径 / 井径 mm</th>
                      </tr>
                    </thead>
                    <tbody>
                      {engineeringCasingRows.map((r, rowIndex) => (
                        <tr key={`${currentWell.id}:casing:${rowIndex}`}>
                          {r.map((x, i) => (
                            <td key={i}>{x}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>组件</th>
                        <th>长度 m</th>
                        <th>外径 mm</th>
                      </tr>
                    </thead>
                    <tbody>
                      {engineeringBhaRows.map((r, rowIndex) => (
                        <tr key={`${currentWell.id}:bha:${rowIndex}`}>
                          {r.map((x, i) => (
                            <td key={i}>{x}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="inline-note">
                {runtime
                  ? `${currentWell.id} 后端工程资料 · 登记井深 ${engineeringDepth ? formatDepth(engineeringDepth) : "—"} m`
                  : `${well} 演示资料 · 版本 03`}
                <br />
                图中标注与参数表一致；BHA 局部展开，长度不按比例绘制。
              </div>
              <Button onClick={() => go("wellbore")}>
                查看井筒状态 <ArrowRight size={16} />
              </Button>
            </aside>
          </div>
        ) : (
          <div className="engineering-unified">
            <section>
              {selected === "测斜轨迹" ? (
                <>
                  <div className="evidence-title">
                    <h2>末段测斜 · 井斜与方位</h2>
                    <span className="muted">
                      {currentWell.id} ·{" "}
                      {runtime && surveyRows.length
                        ? "后端测点"
                        : runtime ? "暂无测点" : "示例测点"}
                    </span>
                  </div>
                  {(!runtime || surveyRows.length > 0) ? <Trajectory
                    items={
                      runtime
                        ? profile?.trajectory || []
                        : undefined
                    }
                  /> : <ProfileNotice />}
                </>
              ) : (
                engineeringReady ? <EngineeringDrawing
                  casing={engineeringCasingRows}
                  bha={engineeringBhaRows}
                  well={currentWell.id}
                  depth={engineeringDepth}
                  depthLabel={runtime ? "登记井深" : "井深"}
                  byDepth={runtimeCasingRows.length > 0}
                /> : <ProfileNotice />
              )}
            </section>
            <section className="section">
              <h2>{selected}</h2>
              {selected === "数据关联" ? (
                <>
                  <FormRow title="实时数据表" desc="数据表由资料维护系统管理">
                    <input aria-label="实时数据表" readOnly value={selectedWell?.realtimeTableName || "未关联"} />
                  </FormRow>
                  {runtime ? <WellMeasurementSummary runtime={runtime} selectedWell={selectedWell} /> : <ConnectionSettings runtime={runtime} />}
                </>
              ) : (
                <table>
                  <thead>
                    <tr>
                      {["测深 m", "井斜 °", "方位 °"].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(runtime
                      ? surveyRows
                      : [
                          ["2,600", "18.6", "112.4"],
                          ["2,650", "19.2", "113.1"],
                          ["2,700", "20.1", "113.8"],
                          ["2,750", "20.6", "114.2"],
                          ["2,814", "21.0", "114.7"],
                        ]
                    ).map((r, i) => (
                      <tr key={i}>
                        {r.map((x, j) => (
                          <td key={j}>{x}</td>
                        ))}
                      </tr>
                    ))}
                    {runtime && !surveyRows.length && (
                      <tr>
                        <td colSpan={3} className="muted">
                          当前井暂无测斜资料
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        )}
      </div>
    );
  }
  function Wellbore() {
    const wellboreHasSample = !runtime || Boolean(currentTime || runtime?.wellMonitoringSnapshots?.[runtime?.selectedWellId]?.currentSampleTime || selectedRuntimeState?.lastRecordAt);
    const wellboreLevelKnown = !runtime || (wellboreHasSample && selectedRuntimeState?.advisoryAvailable !== false && runtime?.selectedWellView?.backendDetection?.advisoryAvailable !== false && selectedRuntimeState?.backendLevel != null && Number.isFinite(Number(selectedRuntimeState.backendLevel)));
    const wellboreIncident = runtime ? selectedWellEvents.find(event => isLiveIncident(event[7])) || null : null;
    const wellboreSeries = runtime ? wellGroups[1].series.map(series => ({...series, v: runtimeCurrent.pitVolume ?? null})) : wellGroups[1].series;
    const wellboreHasPoints = !runtime || wellboreSeries.some(series => (series.points || []).some(point => Number.isFinite(pointValueOf(point))));
    const measuredDepth = runtimeCurrent.wellDepth ?? runtime?.selectedWellView?.latestWellDepth;
    return (
      <div className="page">
        <Heading
          eyebrow="WELLBORE CONTEXT"
          title="井筒状态"
          desc={`${currentWell.id} · ${currentWell.operation} · 数据时间 ${runtime ? displayTime(currentTime) : "01:16:00"} CST`}
        >
          <Button onClick={() => go("monitoring")}>
            <ArrowLeft size={16} /> 返回主监测
          </Button>
        </Heading>
        <div className="wellbore-layout annotated-wellbore">
          <div>
            {engineeringReady ? <EngineeringDrawing
              compact
              casing={engineeringCasingRows}
              bha={engineeringBhaRows}
              well={currentWell.id}
              depth={engineeringDepth}
              depthLabel={runtime ? "登记井深" : "井深"}
              byDepth={runtimeCasingRows.length > 0}
            /> : <ProfileNotice />}
          </div>
          <section className="section">
            {wellboreLevelKnown ? <Badge level={currentWell.level} /> : <span className="badge">等待告警数据</span>}
            <h2>{wellboreIncident ? wellboreIncident[3] : !wellboreLevelKnown ? "等待数据" : currentWell.reason || "当前无活动报警"}</h2>
            <Stats
              items={[
                [
                  runtime ? "测量井深" : "井深",
                  runtime ? (measuredDepth == null ? "—" : formatDepth(measuredDepth)) : currentWell.depth ? formatDepth(currentWell.depth) : "—",
                  "m",
                ],
                [
                  "钻头位置",
                  currentWell.bit ? formatDepth(currentWell.bit) : "—",
                  "m",
                ],
              ]}
            />
            <MiniLegend series={wellboreSeries} />
            {wellboreHasPoints ? <div className="wellbore-chart">
              <Plot
                series={wellboreSeries}
                event={wellboreLevelKnown && currentWell.level >= 2}
                eventAt={runtime ? 30 : 24}
              />
            </div> : <p className="inline-note">当前暂无可用的池体积测点。</p>}
            <dl>
              <dt>总池体积</dt>
              <dd>
                {runtime
                  ? runtimeCurrent.pitVolume == null
                    ? "—"
                    : `${finite(runtimeCurrent.pitVolume).toFixed(1)} m³`
                  : `${currentWell.pit.toFixed(1)} m³`}
              </dd>
              <dt>立管压力</dt>
              <dd>
                {runtime
                  ? runtimeCurrent.spp == null
                    ? "—"
                    : `${finite(runtimeCurrent.spp).toFixed(2)} MPa`
                  : `${currentWell.pressure.toFixed(1)} MPa`}
              </dd>
              <dt>
                {runtimeCurrent.outletSemantic === "ValveOpeningProxy"
                  ? "出口流量"
                  : "出口流量"}
              </dt>
              <dd>
                {runtime
                  ? runtimeCurrent.flowOut == null
                    ? "—"
                    : `${finite(runtimeCurrent.flowOut).toFixed(1)} ${runtimeCurrent.outletUnit || "%"}`
                  : `${currentWell.outlet.toFixed(1)} %`}
              </dd>
            </dl>
            {(runtime ? (wellboreIncident || latestFormalEvent) : currentWell.level >= 2) && (
              <Button
                primary
                onClick={() => openEvent(wellboreIncident || latestFormalEvent || undefined)}
              >
                查看关联事件 <ArrowRight size={16} />
              </Button>
            )}
          </section>
        </div>
      </div>
    );
  }
  function saveDisplay() {
    if (!displaySelection.length) {
      setDisplayErrors({ groups: '请至少保留一组曲线' });
      document.querySelector('.group-settings input[type="checkbox"]')?.focus();
      return;
    }
    const errors = {};
    const next = { ...displayRanges };
    wellGroups.filter(g => displaySelection.includes(g.name)).forEach(g => g.series.forEach(s => {
      const key = rangeKey(s), values = displayDraft[key] || [];
      if (displayAuto.includes(key)) { delete next[key]; return; }
      const low = values[0] === '' || values[0] == null ? NaN : Number(values[0]);
      const high = values[1] === '' || values[1] == null ? NaN : Number(values[1]);
      if (!Number.isFinite(low) || !Number.isFinite(high) || low >= high) errors[key] = '请输入有限数值，且上限须大于下限。';
      else next[key] = [low, high];
    }));
    setDisplayErrors(errors);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() => document.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    try { localStorage.setItem('wcs-display-ranges-v1', JSON.stringify(next)); }
    catch { setDisplayErrors({ groups: '本机保存失败，请检查浏览器存储权限。' }); return; }
    setDisplayRanges(next); setSelection(displaySelection); setDisplayDirty(false);
    go(displayOrigin);
  }
  function resetDisplayRanges() {
    const next = removeWellRanges(displayRanges, displayWellKey);
    try { localStorage.setItem('wcs-display-ranges-v1', JSON.stringify(next)); }
    catch { setDisplayErrors({ groups: '本机保存失败，请检查浏览器存储权限。' }); return; }
    setDisplayRanges(next);
    setDisplayDraft(Object.fromEntries(wellGroups.flatMap(g => g.series.map(s => [rangeKey(s), s.range.map(String)]))));
    setDisplayAuto(wellGroups.flatMap(g => g.series.map(rangeKey)));
    setDisplayErrors({}); setDisplayDirty(displaySelection.length !== selection.length || displaySelection.some(name => !selection.includes(name)));
    setToast('已清除当前井的手工量程，恢复自适应');
  }
  function Display() {
    return (
      <div className="page">
        <Heading
          eyebrow="MONITORING PREFERENCES"
          title="监测显示设置"
          desc={`${well} · 量程保存在此浏览器，按井、信号及单位区分；不修改报警阈值。`}
        >
          <Button onClick={() => go(displayOrigin)}>
            返回{displayOrigin === "history" ? "回放" : "监测"}
          </Button>
          <Button onClick={resetDisplayRanges}>恢复默认量程</Button>
          <Button primary onClick={saveDisplay}>
            保存显示方案
          </Button>
        </Heading>
        <div className="two-col wide-left">
          <section className="section">
            <h2>曲线分组与量程</h2>
            <p role="status" className="muted">{displayDirty ? '有未保存的分组或量程更改' : '量程默认自适应；恢复默认立即清除当前井的手工量程。'}</p>
            {displayErrors.groups && <p role="alert" className="field-error">{displayErrors.groups}</p>}
            <p className="muted">相关信号在同一泳道叠加，使用各自量程。</p>
            <div className="group-settings">
              {groups.map((g, i) => (
                <div className="group-setting" key={g.name}>
                  <label>
                    <input
                      type="checkbox"
                      checked={displaySelection.includes(g.name)}
                      onChange={() =>
                        { setDisplayDirty(true); setDisplaySelection(
                          displaySelection.includes(g.name)
                            ? displaySelection.filter((x) => x !== g.name)
                            : [...displaySelection, g.name],
                        ); }
                      }
                    />
                    <b>
                      {String(i + 1).padStart(2, "0")}　{g.name}
                    </b>
                  </label>
                  {g.series.map((s) => (
                    <div key={s.name}>
                      <span style={{ color: themeColor(s.color) }}>
                        {s.name}
                      </span>
                      <input
                        aria-label={`${s.name}最小量程`}
                        aria-invalid={Boolean(displayErrors[rangeKey(s)])}
                        type="number" step="any"
                        value={displayDraft[rangeKey(s)]?.[0] ?? ''}
                        onChange={e => { const value = e.target.value; setDisplayDraft(d => ({...d, [rangeKey(s)]: [value, d[rangeKey(s)]?.[1] ?? '']})); setDisplayAuto(keys => keys.filter(key => key !== rangeKey(s))); setDisplayDirty(true); }}
                      />
                      <span>—</span>
                      <input
                        aria-label={`${s.name}最大量程`}
                        aria-invalid={Boolean(displayErrors[rangeKey(s)])}
                        type="number" step="any"
                        value={displayDraft[rangeKey(s)]?.[1] ?? ''}
                        onChange={e => { const value = e.target.value; setDisplayDraft(d => ({...d, [rangeKey(s)]: [d[rangeKey(s)]?.[0] ?? '', value]})); setDisplayAuto(keys => keys.filter(key => key !== rangeKey(s))); setDisplayDirty(true); }}
                      />
                      <span>{s.unit}</span>
                      {displayErrors[rangeKey(s)] && <span className="field-error" role="alert">{displayErrors[rangeKey(s)]}</span>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
          <aside className="section">
            <h2>显示偏好</h2>
            <FormRow title="时间窗口">
              <select value={range} onChange={(e) => { const minutes = +e.target.value; setRange(minutes); runtime?.updateMonitoringWindowMinutes?.(minutes); }}>
                <option value="15">15 分钟</option>
                <option value="30">30 分钟</option>
                <option value="60">1 小时</option>
                <option value="90">90 分钟</option>
              </select>
            </FormRow>
            <FormRow title="时间方向">
              <span className="muted">由上至下 · 与事件时间线一致</span>
            </FormRow>
            <FormRow title="显示事件标记">
              <Toggle label="显示事件标记" initial={showEvents} onChange={setShowEvents} />
            </FormRow>
            <FormRow title="细网格">
              <Toggle label="细网格" initial={fineGrid} onChange={setFineGrid} />
            </FormRow>
            <div className="inline-note">
              显示偏好即时生效。分组与量程调整后，点击“保存显示方案”应用。
            </div>
          </aside>
        </div>
      </div>
    );
  }
  function Settings() {
    const selected = ["数据连接", "报警提示", "账户安全"].includes(tab) ? tab : "数据连接";
    return <div className="page narrow">
      <Heading eyebrow="SYSTEM PREFERENCES" title="系统设置" desc="按设置项分别应用；数据连接和账户操作使用现有服务。" />
      <Tabs items={["数据连接", "报警提示", "账户安全"]} value={selected} onChange={setTab} />
      <section className="section">
        <h2>{selected === "数据连接" ? "实时数据连接" : selected === "报警提示" ? "报警提示" : "账户安全"}</h2>
        {selected === "数据连接" ? <><ConnectionSettings runtime={runtime} includeEndpoint />{runtime && <WellMeasurementSummary runtime={runtime} selectedWell={selectedWell} />}</> : selected === "报警提示" ? <SoundSettings /> : <PasswordSettings runtime={runtime} />}
      </section>
    </div>;
  }
  function Research() {
    if (runtime) return <div className="page research"><Heading eyebrow="OFFLINE RESEARCH" title="工况离线标注" desc="从本机导入数据集和标注文件；不写入现场检测服务。" />{runtime.researchWorkspace || <div className="inline-note">当前环境未提供离线标注工具。</div>}</div>;
    return <AnnotationWorkspace key="J001-20260909" well="J001" charts={<>
      <div className="annotation-chart"><MiniLegend series={groups[3].series} /><Plot series={groups[3].series} event={false} /></div>
      <div className="annotation-chart"><MiniLegend series={groups[2].series} /><Plot series={groups[2].series} event={false} /></div>
    </>} />;
  }

  return (
    <div
      key={theme}
      className={`app ${isMonitor ? "monitor-app" : page === "overview" ? "overview-app" : ""}`}
    >
      {page === "login" && (
        <button
          className="theme-toggle login-theme-toggle"
          onClick={toggleTheme}
          aria-label={theme === "light" ? "切换深色主题" : "切换浅色主题"}
        >
          {theme === "light" ? <Moon /> : <Sun />}
        </button>
      )}
      {page !== "login" && (
        <header>
          <button className="brand" onClick={() => go("overview")}>
            WCS<span>井控</span>
          </button>
          <div className="vr" />
          {["overview", "alarms", "event", "wells", "settings"].includes(page) ? (
            <span className="overview-context">
              {
                {
                  overview: "多井作业",
                  alarms: "事件工作区",
                  event: `事件记录 · ${activeEventRecord?.[1] || currentWell.id}`,
                  wells: "井资料",
                  settings: "系统设置",
                }[page]
              }
            </span>
          ) : (
            <>
              <select
                aria-label="当前井"
                className="well-select"
                value={well}
                onChange={(e) => {
                  setWell(e.target.value);
                  runtime?.selectWell?.(e.target.value);
                }}
              >
                {wells.map((w) => (
                  <option key={w[6]?.wellId || w[0]} value={w[6]?.wellId || w[0]}>
                    {w[0]}
                  </option>
                ))}
              </select>
              <span className="header-metric header-operation"><span>工况</span><b>{currentWell.operation}</b></span>
              <span className="header-metric"><span>井深</span><b>{currentWell.depth ? formatDepth(currentWell.depth) : "--"}</b><small>m</small></span>
              <span className="header-metric"><span>钻头</span><b>{currentWell.bit ? formatDepth(currentWell.bit) : "--"}</b><small>m</small></span>
              <span className="live">
                <span />
                {page === "history"
                  ? "历史数据"
                  : runtime
                    ? selectedRuntimeState?.isRunning && currentTime
                      ? `数据更新 ${displayTime(currentTime)}`
                      : "等待数据接入"
                    : `数据更新 ${currentWell.updated}`}
              </span>
            </>
          )}
          <nav>
            {["overview", "monitoring", "alarms", "history"].map((p) => (
              <button
                key={p}
                className={navActive === p ? "active" : ""}
                onClick={() => go(p)}
              >
                {pageNames[p]}
                {p === "alarms" && navigationPendingCount > 0 && (
                  <span className="nav-count">{navigationPendingCount}</span>
                )}
              </button>
            ))}
            <div className="tools-menu">
              <button
                className={
                  [
                    "baseline",
                    "wells",
                    "engineering",
                    "wellbore",
                    "research",
                  ].includes(page)
                    ? "active"
                    : ""
                }
                onClick={() => setTools(!tools)}
              >
                工具 <CaretDown size={12} />
              </button>
              {tools && (
                <div className="menu">
                  {["wells", "baseline", "wellbore", "research"].map((p) => (
                    <button key={p} onClick={() => go(p)}>
                      {pageNames[p]}
                      <CaretRight size={13} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </nav>
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === "light" ? "切换深色主题" : "切换浅色主题"}
            title={theme === "light" ? "切换深色主题" : "切换浅色主题"}
          >
            {theme === "light" ? <Moon /> : <Sun />}
          </button>
          <button
            className="top-fullscreen"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? "退出全屏" : "全屏"}
            title={fullscreen ? "退出全屏" : "全屏"}
          >
            <ArrowsOut size={17} />
            <span>{fullscreen ? "退出全屏" : "全屏"}</span>
          </button>
          <button
            className={
              page === "settings" ? "user-button active" : "user-button"
            }
            aria-label="系统设置"
            onClick={() => go("settings")}
          >
            <GearSix size={19} />
          </button>
          <button
            className="top-logout"
            onClick={logout}
            aria-label="退出登录"
            title="退出登录"
          >
            <SignOut size={19} />
            <span>退出</span>
          </button>
        </header>
      )}
      {runtime?.checkpointReadiness && !["RESTORED", "READY", "OK"].includes(String(runtime.checkpointReadiness.status).toUpperCase()) && <div role="status" className="checkpoint-notice"><span>{selectedWell?.wellName || runtime.selectedWellId} · 检查点状态：{({ INCOMPATIBLE: "检查点与当前运行版本不兼容", CORRUPT: "检查点数据损坏", SCHEMAMISSING: "检查点存储结构缺失", NOTFOUND: "尚无检查点", NOT_EVALUABLE: "尚未完成检查点评估", UNAVAILABLE: "无法读取检查点状态" })[String(runtime.checkpointReadiness.status).toUpperCase()] || "检查点状态待核实"}</span><details><summary>查看详情</summary><span>{runtime.checkpointReadiness.status} · {runtime.checkpointReadiness.reason}</span></details></div>}
      {page === "login" ? (
        <LoginPage onLogin={login} />
      ) : isMonitor ? (
        Monitor()
      ) : page === "overview" ? (
        Overview()
      ) : page === "alarms" ? (
        Alarms()
      ) : page === "event" ? (
        Event()
      ) : page === "baseline" ? (
        Baseline()
      ) : page === "wells" ? (
        Wells()
      ) : page === "engineering" ? (
        Engineering()
      ) : page === "wellbore" ? (
        Wellbore()
      ) : page === "display" ? (
        Display()
      ) : page === "settings" ? (
        Settings()
      ) : page === "research" ? (
        Research()
      ) : (
        Overview()
      )}
      {!isMonitor && page !== "overview" && (
        <footer>
          <span>WCS / 井控监测系统</span>
          <span>
            {runtime
              ? selectedWell?.wellName || selectedWell?.wellId || "井控作业工作区"
              : "演示数据 · 设计原型"}
          </span>
          <span>
            {runtime
              ? `${displayTime(currentTime)} CST`
              : "2026-09-10 01:16:00 CST"}
          </span>
        </footer>
      )}
      {toast && (
        <div role="status" className="toast">
          <CheckCircle size={18} />
          {toast}
        </div>
      )}
      {modal && (
          <ReviewDialog onClose={() => setModal(null)} busy={modalSaving}>
            <button
              aria-label="关闭"
              className="close"
              disabled={modalSaving}
              onClick={() => setModal(null)}
            >
              <X size={20} />
            </button>
            <h2 id="review-dialog-title">
              {modal === "ack"
                ? "确认已知悉此事件"
                : modal === "reset"
                  ? "重置当前参考基线"
                  : modal === "false"
                    ? "提交误报复核"
                    : modal === "well"
                      ? "新增井档案"
                      : "编辑工程资料"}
            </h2>
            <p className="muted" id="review-dialog-description">
              {modal === "ack"
                ? "确认人、确认时间及备注将保存到事件记录。"
                : modal === "reset"
                  ? runtime
                    ? "当前工况参考将重新积累，报警判定会继续使用后端算法状态。"
                    : "当前工况参考将重新积累。此操作仅在演示原型内生效。"
                  : "填写内容后保存。"}
            </p>
            {modal === "well" ? (
              <>
                <label className="field-label">
                  井号
                  <input placeholder="输入井号" />
                </label>
                <label className="field-label">
                  区域 / 层位
                  <input placeholder="输入区域和层位" />
                </label>
              </>
            ) : (
              <label className="field-label">
                {modal === "ack" ? "备注（选填）" : modal === 'false' ? '复核依据（必填）' : "说明"}
                <textarea
                  autoFocus
                  disabled={modalSaving}
                  maxLength={2000}
                  required={modal === 'false'}
                  placeholder={modal === 'false' ? '填写现场核查情况与误报判断依据' : '输入现场核查情况或补充说明'}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
            )}
            {modalError && <p className="review-dialog-error" role="alert">{modalError}</p>}
            <div className="actions">
              <Button disabled={modalSaving} onClick={() => setModal(null)}>取消</Button>
              <Button
                primary
                disabled={modalSaving || (modal === 'false' && !note.trim())}
                onClick={async () => {
                  if (modalSavingRef.current) return;
                  modalSavingRef.current = true;
                  setModalSaving(true);
                  setModalError('');
                  try {
                    if (modal === "ack" || modal === "false") {
                      if (runtime) {
                        const targets = [activeEventRecord?.[7]].filter(member => member?.warningId && (modal === "false" || !member.acknowledged));
                        if (!targets.length || typeof runtime.acknowledgeWarningEvent !== "function") throw new Error("事件暂不可提交复核");
                        const action =
                          modal === "false" ? "false-positive" : "acknowledge";
                        for (const member of targets) {
                          await runtime?.acknowledgeWarningEvent?.(
                            member.warningId,
                            note,
                            action,
                          );
                        }
                        // A successful write must not be reported as failed if its read-back fails.
                        const refreshedDetail = await Promise.resolve(runtime.loadWarningEventDetail?.(activeEventCode)).catch(() => null);
                        if (refreshedDetail?.event) setEventDetailSnapshot(refreshedDetail);
                        window.dispatchEvent(new CustomEvent("wcs:warning-acknowledged", { detail: { eventId: activeEventCode, warningId: targets[0]?.warningId } }));
                        setAcknowledgedEventIds((currentIds) => {
                          const nextIds = new Set(currentIds);
                          targets.forEach((member) =>
                            nextIds.add(member.warningId),
                          );
                          return nextIds;
                        });
                      } else {
                        setAck(true);
                      }
                      if (!runtime && note) setNotes([...notes, note]);
                    } else if (modal === "reset") {
                      if (runtime) {
                        if (typeof runtime.resetReferenceBaseline !== 'function') throw new Error('当前环境不支持重置参考基线');
                        await runtime.resetReferenceBaseline();
                      }
                    }
                    setModal(null);
                    setNote("");
                    setToast(runtime ? "操作已保存" : "已保存本次演示操作");
                  } catch (error) {
                    setModalError(
                      error instanceof Error ? error.message : "操作保存失败",
                    );
                  } finally {
                    modalSavingRef.current = false;
                    setModalSaving(false);
                  }
                }}
              >
                {modalSaving ? '正在保存…' : modal === 'ack' ? '确认已知悉' : '确认保存'}
              </Button>
            </div>
          </ReviewDialog>
      )}
    </div>
  );
}
