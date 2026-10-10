import LoginPage from "./LoginPage";
import { themeColor, themeChart } from "./theme";
import "./theme.css";
import React, { useState, useEffect, useMemo, useRef } from "react";
import "./runtime.css";
import * as echarts from "echarts";
import HydraulicOverview from "./HydraulicOverview";
import EngineeringDrawing, { casingRows, bhaRows } from "./EngineeringDrawing";
import { EventRail, EventChronology } from "./EventTimeline";
import { eventMatchesSelection, eventStagesInWindow, formalEventLevel, projectHistoryReplayAlerts, resolveRuntimeEvent, selectEventTrendDefinitions } from "./eventSelection";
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
  Number.isFinite(Number(value)) ? Number(value) : fallback;
const lastFinite = (rows, key, fallback = 0) => {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (Number.isFinite(Number(rows[i]?.[key]))) return Number(rows[i][key]);
  }
  return fallback;
};
const points = (rows, key) =>
  rows
    .slice(-360)
    .map((row, index, list) => [
      Number(row?.[key]),
      list.length <= 1 ? 30 : (index / (list.length - 1)) * 30,
    ])
    .filter(([value]) => Number.isFinite(value));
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
const sourceCivilDate = (value) => {
  const text = String(value || "").trim();
  if (!text) return null;
  const explicit = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text);
  // .NET commonly serializes fractional seconds with seven digits
  // (2025-01-22T11:40:00.0000000Z); Date only accepts millisecond precision.
  const normalized = text
    .replace(/\.(\d{3})\d+(?=(?:Z|[+-]\d{2}:?\d{2})$)/i, ".$1")
    .replace(" ", "T");
  if (!explicit) {
    const civil = normalized.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?/);
    if (civil) {
      return new Date(Date.UTC(
        Number(civil[1]), Number(civil[2]) - 1, Number(civil[3]),
        Number(civil[4]), Number(civil[5]), Number(civil[6] || 0),
        Number((civil[7] || "").padEnd(3, "0")),
      ));
    }
  }
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return explicit ? new Date(parsed.getTime() + 8 * 60 * 60 * 1000) : parsed;
};
const sourceTimeMs = (value) => {
  const text = String(value || "").trim();
  if (!text) return Number.NaN;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const parsed = sourceCivilDate(text);
    return parsed ? parsed.getTime() : Number.NaN;
  }
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?/);
  if (!match) return Number.NaN;
  return Date.UTC(
    Number(match[1]), Number(match[2]) - 1, Number(match[3]),
    // A timezone-less DATETIME is already a China-site civil timestamp.
    // Keep its wall-clock fields unchanged so it compares equal to a backend
    // UTC timestamp after that timestamp is converted to UTC+8.
    Number(match[4]), Number(match[5]), Number(match[6] || 0),
    Number((match[7] || "").slice(0, 3).padEnd(3, "0") || 0),
  );
};
const displayTime = (value, includeSeconds = true) => {
  if (!value) return "--:--:--";
  const text = String(value);
  const parsed = sourceCivilDate(text);
  if (!parsed) return text;
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const match = text.match(/(\d{2}:\d{2})(:\d{2})?/);
    if (match) return includeSeconds ? match[1] + (match[2] || ":00") : match[1];
  }
  return parsed.toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: includeSeconds ? "2-digit" : undefined,
    timeZone: "UTC",
  });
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
    const value = Number(row[alias]);
    if (Number.isFinite(value)) return value;
  }
  return Number.NaN;
};
const evidenceMetric = (alert, frame) => {
  const text = [alert?.primaryParameter, alert?.title, alert?.description, ...(alert?.activeSignals || [])]
    .filter(Boolean).join(" ");
  const candidates = text.includes("池") || /pit|volume/i.test(text)
    ? [["总池体积", frame?.pitVolume, "m³"]]
    : text.includes("出口") || /outlet|return flow/i.test(text)
      ? [[frame?.outletSemantic === "ValveOpeningProxy" ? "出口代理" : "出口流量", frame?.outletFlow, frame?.outletUnit || "%"]]
      : text.includes("入口") || /inlet/i.test(text)
        ? [["入口流量", frame?.inletFlow, frame?.inletUnit || "L/s"]]
        : text.includes("套管") || /casing/i.test(text)
          ? [["套管压力", frame?.casingPressure, "MPa"]]
          : text.includes("立压") || text.includes("立管") || /standpipe|spp/i.test(text)
            ? [["立管压力", frame?.standpipePressure, "MPa"]]
            : [["异常参数", null, ""]];
  const [label, value, unit] = candidates[0];
  return { label, value: Number.isFinite(Number(value)) ? Number(value) : null, unit };
};
const toDatetimeLocalInput = (value) => {
  if (!value) return "";
  const text = String(value).replace("T", " ");
  const match = text.match(/^(\d{4}-\d{2}-\d{2})[ ](\d{2}:\d{2})(?::\d{2})?/);
  return match ? `${match[1]}T${match[2]}` : String(value).slice(0, 16);
};
const isEventEnded = (alert) => {
  if (!alert) return false;
  if (/ended|resolved|closed|completed/i.test(alert.lifecycleStatus || alert.eventState || "")) return true;
  // Realtime rows use lastTime as a moving cursor. Only an explicit
  // persisted endTime, or a history projection with a fixed lastTime, closes.
  return Boolean(alert.endTime || alert.resolvedAt)
    || (alert.historyReplay && Boolean(alert.lastTime && alert.lastDate));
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
    const proxyOutlet =
      definition.key === "outletFlow" &&
      frame.outletSemantic === "ValveOpeningProxy";
    const label = proxyOutlet ? "出口代理" : definition.label;
    const unit =
      definition.key === "outletFlow"
        ? frame.outletUnit || definition.unit
        : definition.key === "inletFlow"
          ? frame.inletUnit || definition.unit
          : definition.unit;
    const design =
      designSeries.get(definition.label) || designSeries.get(label);
    const points = trend
      .map((row, index) => [
        trendValue(row, definition.key),
        trend.length <= 1 ? 30 : (index / (trend.length - 1)) * 30,
      ])
      .filter(([value]) => Number.isFinite(value));
    if (!points.length) return;
    const series = {
      name: label,
      unit,
      color: design?.color || definition.color,
      dash: definition.dash ?? design?.dash,
      // The first persisted sample is the honest "事件起点参考"; the live
      // groups' baseline is 0 without a session and would draw a false line.
      base: points[0][0],
      v: points.at(-1)[0],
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
// 同井相邻告警合并窗口：间隔不超过 5 分钟视为同一次事件的持续，而不是多条事件。
const EVENT_MERGE_GAP_MS = 5 * 60 * 1000;
function alertStartMs(alert) {
  // 事件列表接口带 ISO startTime；SSE/持久化告警只有 date+time 民用字段。
  // sourceTimeMs 对空输入返回 NaN，不能用 ?? 链（NaN 不会被拦截）。
  const candidates = [
    alert?.startTime,
    alert?.date && alert?.time ? `${alert.date} ${alert.time}` : null,
    alert?.time,
  ];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null || candidate === "") continue;
    const ms = sourceTimeMs(candidate);
    if (Number.isFinite(ms)) return ms;
  }
  return Number.NaN;
}
function mergeAdjacentEvents(rows) {
  const byWell = new Map();
  rows.forEach((row) => {
    const list = byWell.get(row[1]) || [];
    list.push(row);
    byWell.set(row[1], list);
  });
  const merged = [];
  for (const list of byWell.values()) {
    const sorted = [...list].sort(
      (a, b) => (alertStartMs(b[7]) || 0) - (alertStartMs(a[7]) || 0),
    );
    let group = null;
    for (const row of sorted) {
      const t = alertStartMs(row[7]);
      if (
        group &&
        Number.isFinite(t) &&
        Number.isFinite(group.tPrev) &&
        group.tPrev - t <= EVENT_MERGE_GAP_MS
      ) {
        group.rows.push(row);
        group.tPrev = t;
      } else {
        group = { rows: [row], tPrev: t };
        merged.push(group);
      }
    }
  }
  // 合并后恢复全局时间序（新→旧），与后端列表的排序习惯一致。
  merged.sort(
    (a, b) =>
      (alertStartMs(b.rows[0][7]) || 0) - (alertStartMs(a.rows[0][7]) || 0),
  );
  return merged.map((group) => {
    const rows = group.rows;
    if (rows.length === 1) return rows[0];
    // 合并展示：时间取组内最早（事件从何时开始），级别/标题取最高级别那条。
    const top = rows.reduce(
      (best, r) =>
        (r[7]?.peakBackendLevel ?? r[2]) > (best[7]?.peakBackendLevel ?? best[2])
          ? r
          : best,
      rows[0],
    );
    const anyActive = rows.some((r) => r[5] !== "已结束");
    const allAck = rows.every((r) => r[6] === "已确认");
    const earliest = rows[rows.length - 1];
    const members = rows.map((r) => r[7]).filter(Boolean);
    return [
      earliest[0],
      earliest[1],
      top[2],
      `${top[3]}（连续 ${rows.length} 次）`,
      top[4],
      anyActive ? "活动中" : "已结束",
      allAck ? "已确认" : top[6] === "无需确认" ? "无需确认" : "未确认",
      {
        ...top[7],
        __members: members,
        count: rows.reduce((sum, r) => sum + (r[7]?.count || 1), 0),
      },
    ];
  });
}
const eventRelativeMinute = (eventTime, rows) => {
  if (!eventTime || !rows?.length) return 24;
  const eventMs = sourceTimeMs(eventTime);
  const times = rows
    .map((row) => sourceTimeMs(row?.time || row?.timestamp))
    .filter(Number.isFinite);
  if (!Number.isFinite(eventMs) || times.length < 2) return 24;
  const first = Math.min(...times);
  const last = Math.max(...times);
  return Math.max(0, Math.min(30, ((eventMs - first) / Math.max(1, last - first)) * 30));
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
const baselineValue = (channel, value, outletUnit = "%") => {
  // 参考未积累（null/0）时显示占位，不显示物理上无意义的 0 参考值。
  if (!Number.isFinite(Number(value)) || Number(value) === 0) return "—";
  const numeric = Number(value);
  switch (channel) {
    case "standpipe_pressure":
    case "casing_pressure":
      return `${(numeric / 1_000_000).toFixed(2)} MPa`;
    case "outlet_flow":
      // 后端参考库中的出口通道数值已是现场显示口径（% 或 L/s），不再做 m³/s 换算。
      return outletUnit === "%"
        ? `${numeric.toFixed(2)} %`
        : `${numeric.toFixed(2)} L/s`;
    case "outlet_density":
      return `${(numeric / 1_000).toFixed(2)} g/cm³`;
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
function runtimeGroups(runtime) {
  const view = runtime?.selectedWellView;
  const current = view?.currentData || runtime?.currentData || {};
  const flow = view?.flowHistory || runtime?.flowHistory || [];
  const pressure = view?.pressureHistory || runtime?.pressureHistory || [];
  const outletUnit = current.outletUnit || "%";
  const groups = [
    {
      name: "流量",
      sub: "FLOW",
      series: [
        {
          name: "入口流量",
          unit: "L/s",
          v: finite(current.flowIn, lastFinite(flow, "flowIn", 0)),
          range: [0, 80],
          color: blue,
          base: lastFinite(flow, "flowIn", 0),
          points: points(flow, "flowIn"),
        },
        {
          name:
            current.outletSemantic === "ValveOpeningProxy"
              ? "出口代理"
              : "出口流量",
          unit: outletUnit,
          v: finite(current.flowOut, lastFinite(flow, "flowOut", 0)),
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
          v: finite(current.pitVolume, lastFinite(flow, "pitVolume", 0)),
          range: [
            Math.max(0, Math.floor(finite(current.pitVolume, 100) - 6)),
            Math.ceil(finite(current.pitVolume, 100) + 4),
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
          v: finite(current.spp, lastFinite(pressure, "spp", 0)),
          range: [0, 35],
          color: ink,
          base: lastFinite(pressure, "spp", 0),
          points: points(pressure, "spp"),
        },
        {
          name: "套管压力",
          unit: "MPa",
          v: finite(
            current.casingPressure,
            lastFinite(pressure, "casingPressure", 0),
          ),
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
          v: finite(current.wob, lastFinite(flow, "wob", 0)),
          range: [0, 400],
          color: "#295c91",
          base: lastFinite(flow, "wob", 0),
          points: points(flow, "wob"),
        },
        {
          name: "悬重",
          unit: "kN",
          v: finite(current.hookLoad, lastFinite(flow, "hookLoad", 0)),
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
          v: finite(current.rpm, lastFinite(flow, "rpm", 0)),
          range: [0, 250],
          color: "#8053b2",
          base: lastFinite(flow, "rpm", 0),
          points: points(flow, "rpm"),
        },
        {
          name: "扭矩",
          unit: "kN·m",
          v: finite(current.torque, lastFinite(flow, "torque", 0)),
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
          unit: "%",
          v: finite(current.totalGas, lastFinite(flow, "totalGas", 0)),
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
  if (!flow.length && !pressure.length) {
    return groups.map((group) => ({
      ...group,
      series: group.series.map((s) => ({ ...s, v: null, base: null })),
    }));
  }
  return groups;
}
function seriesValueAt(s, seed, pos) {
  if (s.points?.length) {
    const index = Math.min(
      s.points.length - 1,
      Math.max(0, Math.round((pos / 30) * (s.points.length - 1))),
    );
    return s.points[index][0];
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
  const signals = (alert?.activeSignals || [])
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  const parts = [];
  if (signals.length) parts.push(signals.slice(0, 2).join("、"));
  const duration = alertDurationText(alert);
  if (duration) parts.push(duration);
  if (parts.length) return parts.join(" · ");
  return clampText(alert?.description || alert?.primaryParameter || "", 34) || "后端检测事件";
}
function adaptiveSeriesRange(series) {
  const configured = safeExtent(series?.range?.[0], series?.range?.[1]);
  const values = [
    ...(series?.points || []).map((point) => Number(point?.[0])),
    series?.v != null ? Number(series.v) : Number.NaN,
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
  return safeExtent(Math.floor(min / niceStep) * niceStep, Math.ceil(max / niceStep) * niceStep);
}
function hasSeriesData(series) {
  return Boolean(
    (series?.points || []).some((point) => Number.isFinite(Number(point?.[0]))) ||
      (series?.v != null && Number.isFinite(Number(series.v))),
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
}) {
  // 有真实时间标签时（历史序列），x 轴与提示按标签索引取值，而非演示时钟。
  const fmtTime = (minute) => {
    if (!timeLabels || !timeLabels.length) return tLabel(minute);
    const index = Math.max(
      0,
      Math.min(timeLabels.length - 1, Math.round((minute / 30) * (timeLabels.length - 1))),
    );
    return timeLabels[index] || "";
  };
  const ref = useRef(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const chart = echarts.getInstanceByDom(element) || echarts.init(element, null, { renderer: "svg" });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(element);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, []);
  useEffect(() => {
    const chart = echarts.getInstanceByDom(ref.current) || echarts.init(ref.current, null, { renderer: "svg" });
    // One extent per series per render: an invalid pair must never reach the axis.
    const axisRanges = series.map((s) => adaptiveSeriesRange(s));
    const windowRange = Number.isFinite(Number(range)) && Number(range) > 0 ? Number(range) : 30;
    const windowAxis = extentProps(30 - windowRange, 30);
    const windowInterval = intervalOf(30 - windowRange, 30, 6);
    // 同一泳道里的多个相关信号各占一条子轨道：叠画时两条曲线的坐标框完全重合，
    // 必然互相穿插，谁也读不出趋势。泳道仍然是「一个类别一条」，只是类别内部按
    // 信号分轨，标题行里的每个信号刻度也就对应到自己那条轨道。
    const bandCount = Math.max(1, series.length);
    const bandGap = bandCount > 1 ? 1.5 : 0;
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
      tooltip: {
        trigger: "item",
        axisPointer: { type: "none" },
        confine: true,
        backgroundColor: "#fff",
        borderColor: "#d9dfe6",
        textStyle: { fontSize: 12, color: ink },
        formatter: (ps) => {
          // 垂直泳道的每条信号绑定独立值轴，axis 触发会按轴重复命中同一系列，
          // 按系列名去重后每个信号只保留一个提示项。
          const rows = Array.isArray(ps) ? ps : [ps];
          if (!rows.length) return "";
          return (
            `<b>${fmtTime(vertical ? rows[0].value[1] : rows[0].value[0])} CST</b><br/>` +
            rows
              .map(
                (p) =>
                  `${p.marker}${p.seriesName} &nbsp; ${fmtNum(vertical ? p.value[0] : p.value[1])} ${series[p.seriesIndex].unit}`,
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
        data: (Array.isArray(s.points) ? s.points : samples(s, i)).map((p) =>
          vertical ? p : [p[1], p[0]],
        ),
        xAxisIndex: i,
        yAxisIndex: i,
        showSymbol: (Array.isArray(s.points) ? s.points : samples(s, i)).length === 1,
        symbolSize: 4,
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
          event || (reference && !referencePoints?.length)
            ? {
                silent: true,
                symbol: "none",
                label: { show: false },
                lineStyle: { color: "#b87a22", type: "dashed", width: 1 },
                data: event || reference
                  ? [
                      reference
                        ? { yAxis: Number.isFinite(Number(s.base)) ? Number(s.base) : null }
                        : vertical
                          ? { yAxis: eventAt }
                          : { xAxis: eventAt },
                    ].filter((item) => item.yAxis != null || !reference)
                  : [],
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
      chart.setOption(themeChart(options), { notMerge: false, lazyUpdate: true });
    } catch (error) {
      // One malformed channel must never unmount the monitoring page.
      console.error("图表渲染失败，已跳过该通道：", error);
      try {
        chart.clear();
      } catch {
        /* the chart is already unusable; keep the page alive */
      }
    }
  }, [vertical, range, series, compact, event, reference, cursor, fineGrid, eventAt, timeLabels, referencePoints]);
  return <div className="plot" ref={ref} />;
}
function Trajectory({ items }) {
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
  }, [items]);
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
        ["L0 正常", "L1 观察", "L2 预警", "L3 高预警", "L4 确认"][level]}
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
function Tabs({ items, value, onChange }) {
  return (
    <div className="tabs">
      {items.map((x) => (
        <button
          key={x}
          className={value === x ? "active" : ""}
          onClick={() => onChange(x)}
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
function Toggle({ initial = true, onChange }) {
  const [yes, set] = useState(initial);
  return (
    <button
      role="switch"
      aria-checked={yes}
      aria-label="切换设置"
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
}) {
  const groups = useMemo(
    () => (runtime ? runtimeGroups(runtime) : designGroups),
    [
      runtime?.selectedWellView,
      runtime?.currentData,
      runtime?.flowHistory,
      runtime?.pressureHistory,
    ],
  );
  const availableGroups = groups.length ? groups : designGroups;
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
    return t;
  });
  function toggleTheme() {
    const t = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = t;
    localStorage.setItem("wcs-theme", t);
    setTheme(t);
  }
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const [page, setPage] = useState(
    initialPage || location.hash.slice(1) || "monitoring",
  );
  const [tools, setTools] = useState(false);
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState(null);
  const [ack, setAck] = useState(false);
  const [acknowledgedEventIds, setAcknowledgedEventIds] = useState(
    () => new Set(),
  );
  const [range, setRange] = useState(30);
  const [follow, setFollow] = useState(true);
  const [alarmFilter, setAlarmFilter] = useState("全部事件");
  const [selectedEvent, setSelectedEvent] = useState("01:10:00");
  const [selectedEventId, setSelectedEventId] = useState(initialEventId);
  // Keep the clicked event stable while the backend warning projection polls.
  // A transient empty/partial response must never fall back to another well's
  // first event (or to the current L0 state) on the detail page.
  const [selectedEventSnapshot, setSelectedEventSnapshot] = useState(null);
  const [eventDetailSnapshot, setEventDetailSnapshot] = useState(null);
  // Tracks whether the persisted event-window curves are loading, ready, or
  // unavailable, so the evidence panel can explain an empty chart instead of
  // silently rendering blank axes.
  const [eventDetailState, setEventDetailState] = useState({ status: "idle", message: "" });
  const [displayOrigin, setDisplayOrigin] = useState("monitoring");
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [showEvents, setShowEvents] = useState(true);
  const [fineGrid, setFineGrid] = useState(true);
  const [tab, setTab] = useState("概览");
  const [paramTab, setParamTab] = useState("井身结构参数");
  const [refChannel, setRefChannel] = useState("standpipe_pressure");
  const [refHistory, setRefHistory] = useState(null);
  const refHistoryWellRef = useRef("");
  // 参考窗口实时演化序列：每帧记录当时的测量值与当时的基线期望值，
  // 基线在哪一帧更新/消失，阶梯参考线就在哪个时间点变化/断开。
  const [refLive, setRefLive] = useState(null);
  const refLiveRef = useRef({ wellId: "", lastTime: "", rows: [] });
  useEffect(() => {
    if (!runtime) return;
    const view = runtime.selectedWellView;
    const time = runtime.currentSampleTime;
    if (!view || !time) return;
    const live = refLiveRef.current;
    if (live.wellId !== runtime.selectedWellId) {
      live.wellId = runtime.selectedWellId;
      live.rows = [];
      live.lastTime = "";
    }
    if (live.lastTime === time) return;
    live.lastTime = time;
    const expected = {};
    const channels =
      view.backendDetection?.baselineSnapshot?.channels || [];
    channels.forEach((channel) => {
      expected[channel.channel] = channel.expectedSiValue ?? null;
    });
    live.rows.push({
      time,
      expected,
      measured: view.currentData || {},
    });
    if (live.rows.length > 1440) live.rows.splice(0, live.rows.length - 1440);
    setRefLive({ wellId: live.wellId, rows: live.rows.slice() });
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
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [note, setNote] = useState("");
  const [notes, setNotes] = useState([]);
  const [play, setPlay] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [annotated, setAnnotated] = useState(false);
  const [selection, setSelection] = useState(
    availableGroups.map((g) => g.name),
  );
  const [replayPos, setReplayPos] = useState(24);
  const [historyStartConfirmed, setHistoryStartConfirmed] = useState(false);
  const [chartGroups, setChartGroups] = useState(availableGroups);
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
    const eventId = event?.[7]?.id ?? event?.[7]?.warningId ?? event?.[7]?.backendEventId ?? null;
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
    location.hash = "event";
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
      setTools(false);
    };
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    setToast("");
    setTab(
      page === "engineering"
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
        setModal(null);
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
    const replayStart = runtime?.historyRuntimeStates?.[runtime?.selectedWellId]?.selectedReplayStartTime;
    setHistoryStartConfirmed(Boolean(replayStart));
    setPlay(false);
  }, [runtime?.selectedWellId]);
  const wellGroups = runtime ? groups : wellChartGroups(groups, currentWell);
  useEffect(() => {
    setChartGroups(
      wellGroups.filter((group) => selection.includes(group.name)),
    );
  }, [wellGroups, selection]);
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
      })
    : [];
  // The live queue only exists while a realtime session is streaming. The
  // durable warning-review table keeps every formal event, so 报警与事件 and the
  // `#event` page show real backend history instead of an empty workspace when
  // no session is running. Live rows win on identity collisions.
  const persistedEventState = runtime?.persistedEventState || null;
  const alertIdentity = (alert) =>
    String(
      alert?.code || alert?.backendEventId || alert?.warningId || alert?.id || "",
    );
  const workspaceAlerts = (() => {
    if (!runtime) return [];
    const live = runtime.alerts || [];
    const persisted = runtime.persistedEventAlerts || [];
    if (!persisted.length) return live;
    if (!live.length) return persisted;
    const seen = new Set(live.map(alertIdentity));
    const extra = persisted.filter((alert) => !seen.has(alertIdentity(alert)));
    return extra.length ? [...live, ...extra] : live;
  })();
  const eventList = runtime
    ? mergeAdjacentEvents((page === "history" ? historyAlerts : workspaceAlerts).map((alert) => [
        displayTime(alert.time),
        alert.wellName || alert.wellId || "当前井",
        eventDisplayLevel(alert),
        alert.title || alert.message || "监测事件",
        alertDigest(alert),
        isEventEnded(alert) ? "已结束" : "活动中",
        alert.historyReplay
          ? "回放记录"
          : alert.acknowledged ||
        acknowledgedEventIds.has(alert.warningId ?? alert.id)
          ? "已确认"
          : finite(alert.backendLevel, 0) >= 2
            ? "未确认"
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
        const level = finite(state?.backendLevel, 0);
        return [
          item.wellName || item.wellId,
          [item.blockName || item.block, item.targetLayer]
            .filter(Boolean)
            .join(" · ") || "工程资料待补充",
          finite(
            state?.latestWellDepth ?? item.depthMaxM ?? item.depth,
            0,
          ),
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
    ])
    // 底深与井径全缺的行不携带信息（后端解析残留），表格与图都不展示。
    .filter((row) => row[1] !== "—" || row[2] !== "—");
  const runtimeBhaRows = (profile?.bhaComponents || [])
    .map((row) => [
      row.componentName || "—",
      row.lengthM == null ? "—" : finite(row.lengthM).toFixed(2),
      row.outerDiameterMm == null ? "—" : finite(row.outerDiameterMm).toFixed(1),
    ])
    // 长度与外径全缺的行不携带信息（后端解析残留，如“钢级/1”），表格与图都不展示。
    .filter((row) => row[1] !== "—" || row[2] !== "—");
  const surveyRows = (profile?.trajectory || []).map((row) => [
    formatDepth(row.measuredDepthM),
    row.inclinationDeg == null ? "—" : finite(row.inclinationDeg).toFixed(2),
    row.azimuthDeg == null ? "—" : finite(row.azimuthDeg).toFixed(2),
  ]);
  const engineeringCasingRows =
    runtime && runtimeCasingRows.length ? runtimeCasingRows : casingRows;
  const engineeringBhaRows =
    runtime && runtimeBhaRows.length ? runtimeBhaRows : bhaRows;
  const engineeringDepth = finite(
    profile?.registeredDepthMax ?? currentDepth,
    0,
  );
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
    activeEventRecord?.[7]?.code || activeEventRecord?.[7]?.warningId || activeEventKey;
  const activeEventEnded = isEventEnded(activeEventRecord?.[7]);
  useEffect(() => {
    if (page !== "event" || !activeEventCode) {
      setEventDetailState({ status: "idle", message: "" });
      return undefined;
    }
    // Never keep the previous event's evidence visible while this event is
    // loading. A stale snapshot makes a valid event look like it has no curve
    // or, worse, shows another well's measurements.
    setEventDetailSnapshot(null);
    let cancelled = false;
    let inFlight = false;
    const refresh = async () => {
      const loader = runtimeRef.current?.loadWarningEventDetail;
      if (typeof loader !== "function" || inFlight) return;
      inFlight = true;
      try {
        const detail = await loader(activeEventCode);
        if (cancelled) return;
        if (detail?.event) {
          setEventDetailSnapshot(detail);
          setEventDetailState({
            status: "ready",
            message:
              Array.isArray(detail.trend) && detail.trend.length
                ? `事件窗口 ${detail.trend.length} 个测点`
                : "后端未返回该事件窗口的测点",
          });
        } else {
          setEventDetailState({
            status: "error",
            message: "后端未返回该事件的详情",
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
      }
    };
    setEventDetailState({ status: "loading", message: "正在读取事件窗口曲线" });
    void refresh();
    // A closed event's window is immutable; keep polling only while it is live.
    if (activeEventEnded) return () => { cancelled = true; };
    const timer = setInterval(() => void refresh(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [page, activeEventCode, activeEventEnded]);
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
  const activeAlert =
    selectedWellEvents.find((event) => isLiveIncident(event[7])) || null;
  const latestFormalEvent =
    activeAlert || selectedWellEvents.find((event) => event[2] >= 2) || null;
  const pendingCount = eventList.filter(
    (event) => event[6] === "未确认",
  ).length;
  const activeCount = eventList.filter((event) => isLiveIncident(event[7])).length;
  const endedCount = eventList.filter((event) => event[5] === "已结束").length;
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
    if (realtimeMonitoringActive(state)) return "后端实时监测 · 运行中";
    // 后端起不来时必须说明原因（例如没有新鲜实时远传数据），否则「开始」看起来
    // 只是没反应。完整原因由启动动作以提示条展示。
    if (state?.status === "error") return "后端实时监测 · 启动失败";
    if (state?.backendRuntimeStatus === "Faulted") return "后端实时监测 · 异常";
    if (
      state?.backendRuntimeStatus === "Stopped" ||
      state?.backendRuntimeStatus === "Completed"
    ) {
      return "后端实时监测 · 已停止";
    }
    return "后端实时监测 · 未启动";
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
          const wellAlert =
            wellEvents.find(
              (event) => event[5] !== "已结束" && event[2] >= 2,
            ) || null;
          const wellWatch =
            wellEvents.find((event) => event[2] === 1) || null;
          return {
            id: item[0],
            wellId,
            region: item[1],
            depth: item[2],
            bit: finite(state?.latestBitDepth ?? item[6]?.depthMaxM, item[2]),
            operation: item[3],
            level: item[4],
            pit: data.pitVolume,
            delta: data.pitGain ?? 0,
            inlet: data.flowIn,
            outlet: data.flowOut,
            pressure: data.spp,
            casing: data.casingPressure,
            gas: data.totalGas,
            updated: item[5],
            reason: wellAlert
              ? wellAlert[3]
              : wellWatch
                ? wellWatch[3]
                : "当前无活动报警",
            alertNote: wellAlert
              ? `${wellAlert[6]} · ${wellAlert[0]} 触发`
              : wellWatch
                ? `观察中 · ${wellWatch[0]} 起`
                : realtimeMonitoringActive(state)
                  ? "持续监测"
                  : "待启动",
            backendState: realtimeBackendLabel(state),
          };
        })
    : liveWells;
  const railStages = (() => {
    if (!runtime) return null;
    const source = activeAlert || selectedWellEvents[0];
    if (!source) return null;
    const windowRows = runtime?.selectedWellView?.flowHistory || [];
    const windowStart = windowRows[0]?.time;
    const windowEnd = windowRows.at(-1)?.time;
    const nodes = eventStagesInWindow(
      runtime.lifecycleNodes || [],
      source[7]?.backendEventId,
      windowStart,
      windowEnd,
    ).sort((a, b) => {
      const left = sourceTimeMs(a.timestamp);
      const right = sourceTimeMs(b.timestamp);
      if (Number.isFinite(left) && Number.isFinite(right)) return left - right;
      return String(a.timestamp || "").localeCompare(String(b.timestamp || ""));
    });
    const nowMs = sourceTimeMs(windowEnd);
    if (!nodes.length || Number.isNaN(nowMs)) return null;
    const visibleNodes = nodes
      .filter((node, index, list) => index === 0 || String(node.timestamp) !== String(list[index - 1].timestamp))
      .reduce((result, node) => {
        const kind = node.publicLevel >= 2 ? "warn" : node.publicLevel === 1 ? "observe" : "signal";
        if (kind === "warn") {
          const prior = result.findIndex((item) => item.kind === kind);
          if (prior >= 0) result[prior] = { ...node, kind };
          else result.push({ ...node, kind });
        } else if (!result.some((item) => item.kind === kind)) {
          result.push({ ...node, kind });
        }
        return result;
      }, [])
      .sort((a, b) => String(a.timestamp || "").localeCompare(String(b.timestamp || "")));
    return visibleNodes.map((node) => {
      const nodeMs = sourceTimeMs(node.timestamp);
      const ageMin = Number.isNaN(nodeMs) ? 0 : (nowMs - nodeMs) / 60000;
      const minute = Math.min(30, Math.max(0, 30 - ageMin));
      const nodeReason = String(node.reason || "").trim();
      const hasParameterHint = /池|流量|立压|套压|压力|密度|全烃|气测|扭矩|悬重|泵冲|pit|flow|pressure|density|gas|torque|hook|pump/i.test(nodeReason);
      const parameter = (hasParameterHint ? nodeReason : "") || eventParameterLabel(source[7]);
      return {
        time: displayTime(node.timestamp, false),
        minute,
        // The level badge already carries “L1 观察/L2 预警”; keep the adjacent
        // title to the actual abnormal parameter to avoid duplicated labels.
        title: parameter.slice(0, 32),
        level:
          node.publicLevel >= 2
            ? `L${node.publicLevel} ${node.publicLevel >= 3 ? "高预警" : "预警"}`
            : node.publicLevel === 1
              ? "L1 观察"
              : "信号发现",
        kind: node.kind,
      };
    });
  })();
  const historyWellId = runtime?.selectedWellId || well;
  const historyRuntimeState = runtime?.historyRuntimeStates?.[historyWellId];
  const historyStartTime = runtime?.selectedStartTime || historyRuntimeState?.selectedReplayStartTime || "";
  const historyBounds = runtime?.timeBounds || {};
  const historyHasStart = Boolean(historyStartTime);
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
  const historyStatus = historyIsRunning
    ? "回放中"
    : historyHasSession && historyRuntimeState?.pausedSampleTime
      ? "已暂停"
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
    runtime.updateWellMonitoringMode?.(historyWellId, "historyReplay");
    runtime.updateWellReplayStartTime?.(historyWellId, value);
    setHistoryStartConfirmed(Boolean(value));
    setPlay(false);
  };
  const beginHistoryReplay = () => {
    if (!runtime || !historyWellId) {
      setPlay(true);
      return;
    }
    if (!historyHasStart || !historyStartConfirmed) {
      setToast("请先在左侧选择历史回放起点，再开始回放");
      return;
    }
    runtime.updateWellMonitoringMode?.(historyWellId, "historyReplay");
    runtime.startWellMonitoring?.(historyWellId);
    setPlay(true);
  };
  const pauseHistoryReplay = () => {
    if (runtime) runtime.pauseWellMonitoring?.(historyWellId);
    setPlay(false);
  };
  const resumeHistoryReplay = () => {
    if (runtime) runtime.resumeWellMonitoring?.(historyWellId);
    setPlay(true);
  };
  const restartHistoryReplay = () => {
    if (runtime) runtime.restartHistoryReplay?.(historyWellId);
    setPlay(true);
  };
  const stopHistoryReplay = () => {
    if (runtime) runtime.stopWellMonitoring?.(historyWellId);
    setPlay(false);
  };
  useEffect(() => {
    if (historyRuntimeState?.replaySpeed) {
      setReplaySpeed(Number(historyRuntimeState.replaySpeed));
    }
  }, [historyRuntimeState?.replaySpeed, historyWellId]);
  function Monitor() {
    const axisHistory = runtime?.selectedWellView?.flowHistory || [];
    return (
      <>
        <div className="monitor-tools">
          <span className="muted">
            {page === "history" ? "历史窗口" : "时间范围"}
          </span>
          <select
            aria-label="时间范围"
            value={range}
            onChange={(e) => setRange(+e.target.value)}
          >
            <option value="30">
              {page === "history" ? "00:46 — 01:16" : "最近 30 分钟"}
            </option>
            <option value="15">
              {page === "history" ? "01:01 — 01:16" : "最近 15 分钟"}
            </option>
          </select>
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
              <Button small onClick={() => setFollow(!follow)}>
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
        <div
          className="monitor-grid"
          style={
            chartGroups.length === 6
              ? undefined
              : {
                  gridTemplateColumns: `90px repeat(${chartGroups.length},minmax(0,1fr)) 137px`,
                }
          }
          onMouseLeave={(e) => (e.currentTarget.dataset.cursor = "off")}
        >
          <div className="axis-lane">
            <div className="channel-head">
              <span className="en lane-tag">TIME / DEPTH</span>
              <div className="axis-caption">
                CST <span>m</span>
              </div>
            </div>
            <div className="time-axis">
              {Array.from({ length: 7 }, (_, i) => {
                const axisRow = axisHistory.length
                  ? axisHistory[Math.min(axisHistory.length - 1, Math.round((i / 6) * (axisHistory.length - 1)))]
                  : null;
                const axisDepth = axisRow?.wellDepth ?? currentWell.depth;
                const axisBit = axisRow?.bitDepth ?? currentWell.bit;
                return (
                <div key={i} style={{ top: `${(i / 6) * 100}%` }}>
                  <span className="time-axis-clock">
                    {runtime
                      ? axisRow?.time || currentTime
                        ? displayTime(axisRow?.time || currentTime)
                        : i === 3
                          ? "—"
                          : ""
                      : staticAxisTime(30 - range + (i * range) / 6)}
                  </span>
                  <span className="time-axis-depth">
                    {runtime && !axisRow
                      ? i === 3
                        ? `井深 ${formatDepth(axisDepth)}`
                        : ""
                      : `井深 ${formatDepth(axisDepth)}`}
                    {runtime && !axisRow
                      ? ""
                      : <em> · 钻头 {formatDepth(axisBit || axisDepth)}</em>}
                  </span>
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
                          const value =
                            page === "history" && !runtime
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
                event={showEvents && currentWell.level >= 2}
                eventAt={runtime ? 30 : 24}
                fineGrid={fineGrid}
              />
            </section>
          ))}
          <aside className="event-track">
            <div className="channel-head">
              <span className="en lane-tag">EVENTS</span>
              <span className="muted micro">与曲线时间对齐</span>
            </div>
            <div className="event-track-body">
              {!showEvents ? (
                <div className="monitor-well-state muted">事件标记已隐藏</div>
              ) : runtime ? (
                railStages ? (
                  <EventRail
                    range={range}
                    stages={railStages}
                    label={`${currentWell.id} · 当前事件`}
                    onOpen={() =>
                      openEvent(activeAlert || selectedWellEvents[0], "事件时间线")
                    }
                  />
                ) : (
                  <button
                    className="monitor-well-state"
                    onClick={() =>
                      openEvent(activeAlert || selectedWellEvents[0])
                    }
                  >
                    <Badge level={activeAlert ? activeAlert[2] : currentWell.level} />
                    <p>
                      {activeAlert
                        ? `${activeAlert[0]} · ${activeAlert[3]}`
                        : "当前无活动报警"}
                    </p>
                  </button>
                )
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
          </aside>
        </div>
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
                  <Button small onClick={beginHistoryReplay}>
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
              L{activeAlert[2]} {activeAlert[2] >= 3 ? "高报警" : "预警"}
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
            <Badge level={currentWell.level} />
            <b>{currentWell.id}</b>
            <span>{currentWell.reason || "当前无活动报警"}</span>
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
          if (runtime) {
            // 总览的开始/暂停只负责实时监测，完全不涉及历史回放。
            const state = runtime.wellRuntimeStates?.[id];
            if (realtimeMonitoringActive(state)) {
              runtime.pauseRealtimeMonitoring?.(id);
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
            ? eventList.find((event) => event[7]?.wellId === id) ||
              activeEventRecord
            : null;
          openEvent(record || activeEventRecord || undefined);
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
              ? e[5] === "已结束"
            : formalEventLevel(e[7]) >= 2,
      )
      .filter((e) =>
        (e[1] + e[3]).toLowerCase().includes(query.trim().toLowerCase()),
      );
    const selected =
      runtime
        ? filtered.find(matchesSelectedEvent) || filtered[0] || null
        : filtered.find((e) => e[0] === selectedEvent) || filtered[0];
    // The preview headline is the measured fact (elapsed time); the backend
    // narrative moves into a readable paragraph instead of 28px prose.
    const selectedAlert = runtime ? selected?.[7] : null;
    const previewHeadline = selectedAlert
      ? alertDurationText(selectedAlert) || "持续观察中"
      : selected?.[4];
    const previewDetail = selectedAlert ? String(selectedAlert.description || "").trim() : "";
    return (
      <div className="page">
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
            <b>{activeCount}</b>活动报警
          </div>
          <div>
            <b>{endedCount}</b>已结束
          </div>
          <div className="muted">
            <b>{watchCount}</b>L1 观察
          </div>
          <span className="spacer" />
          <p>近 24 小时</p>
        </div>
        <Tabs
          items={["全部事件", "未确认", "已结束", "观察队列"]}
          value={alarmFilter}
          onChange={setAlarmFilter}
        />
        <div className="toolbar">
          <label className="search">
            <MagnifyingGlass size={16} />
            <input
              placeholder="搜索井号或事件"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <span className="spacer" />
          <span className="muted">{filtered.length} 条记录</span>
        </div>
        <div
          className={`alarm-workspace${filtered.length ? "" : " alarm-empty"}`}
        >
          <div className="event-list">
            {filtered.map((e) => (
              <button
                className={`event-row ${
                  runtime
                    ? matchesSelectedEvent(e)
                      ? "selected"
                      : ""
                    : selected?.[0] === e[0]
                      ? "selected"
                      : ""
                }`}
                aria-pressed={
                  runtime ? matchesSelectedEvent(e) : selected?.[0] === e[0]
                }
                key={e[7]?.id ?? e[7]?.warningId ?? `${e[0]}-${e[1]}-${e[3]}`}
                onClick={() =>
                  runtime
                    ? (() => {
                        setSelectedEventId(e[7]?.id ?? e[7]?.warningId ?? e[7]?.backendEventId ?? null);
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
                    <Badge level={e[2]} />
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
                <CheckCircle size={40} />
                <b>
                  {query
                    ? "没有匹配的事件，请调整搜索条件"
                    : runtime && !eventList.length
                      ? "当前暂无报警事件"
                      : "当前筛选下无事件"}
                </b>
                <p className="muted">
                  {query
                    ? "换个井号或关键字试试；清空搜索框可查看全部记录。"
                    : runtime && !eventList.length
                      ? "各井运行正常。算法产生 L2 及以上事件后会立即出现在这里。"
                      : "切换上方筛选页签可查看其他类别的事件。"}
                </p>
              </div>
            )}
            <div className="list-note">
              L0 正常与 L1 观察不计入正式报警。算法级别与人工确认分别记录。
            </div>
          </div>
          {selected && (
            <aside className="event-preview" aria-label="选中事件摘要">
              <div className="eyebrow">事件摘要 · {selected[1]}</div>
              <h2>{selected[3]}</h2>
              <p>
                <Badge level={selected[2]} />{" "}
                <span className={selected[6] === "未确认" ? "amber" : "muted"}>
                  {selected[6]}
                </span>
              </p>
              <div className="preview-number">{previewHeadline}</div>
              {previewDetail && <p className="preview-detail">{previewDetail}</p>}
              <dl>
                <dt>首次触发</dt>
                <dd>{selected[0]} CST</dd>
                <dt>所属井</dt>
                <dd>{selected[1]}</dd>
                <dt>最新状态</dt>
                <dd>{selected[5]}</dd>
              </dl>
              <Button primary onClick={() => openEvent(selected)}>
                查看事件详情 <ArrowRight size={16} />
              </Button>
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
            title={selectedEventId != null ? "事件暂不在当前刷新快照中" : "暂无事件记录"}
          >
            <Badge level={0} />
          </Heading>
          <div className="evidence-empty event-empty">
            <b>
              {selectedEventId != null
                ? "该事件暂不在当前刷新快照中"
                : "当前井暂无正式事件记录"}
            </b>
            <p>
              {selectedEventId != null
                ? "已锁定的事件不会被其他井的记录替换，后端刷新后会重新出现。"
                : "算法产生 L2 及以上事件后会写入服务端事件记录并显示在这里。"}
            </p>
            {runtime && persistedEventState?.message && (
              <p className="muted">{persistedEventState.message}</p>
            )}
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
    const eventFallbackTrend =
      runtime && !detailLoading && !detailTrendReady
        ? eventWindowTrend(record[7], runtime.selectedWellView?.flowHistory || runtime.flowHistory || [])
        : [];
    const eventEvidenceGroups = runtime
      ? detailGroups(eventDetailSnapshot, groups, record[7], eventFallbackTrend)
      : groups;
    const detailTrend = Array.isArray(eventDetailSnapshot?.trend) ? eventDetailSnapshot.trend : [];
    // detail 到达前不展示任何曲线（加载占位），避免先闪一段错误的当前回放窗口。
    const evidenceTrend = detailLoading ? [] : detailTrend.length ? detailTrend : eventFallbackTrend;
    // 证据图 X 轴与事件元数据同源：事件窗口测点的真实时间（HH:mm）。
    const evidenceTimeLabels = runtime && evidenceTrend.length >= 2
      ? evidenceTrend.map((point) => {
          // 后端时间字面即北京时间（无时差）：直接取字面 HH:mm。
          const text = String(point?.sampleTime || point?.time || "");
          return text.slice(11, 16) || text.slice(0, 16);
        })
      : null;
    const eventEvidenceAt = runtime
      ? eventRelativeMinute(
          record[7]?.time || record[7]?.startTime || record[0],
          evidenceTrend.map((point) => ({ time: point.sampleTime || point.time })),
        )
      : 24;
    const eventFrame = eventDetailSnapshot?.latestFrame || {};
    // 后端确认记录：处置时间线使用真实确认人与时间，而非当前会话时钟。
    const firstAcknowledgement = (
      eventDetailSnapshot?.acknowledgements || []
    )[0];
    const acknowledgedAtText = String(firstAcknowledgement?.acknowledgedAt || "").trim();
    const acknowledgedByText = String(firstAcknowledgement?.user || "").trim();
    const evidenceFrame = eventFrame.sampleTime
      ? eventFrame
      : (detailTrend.at(-1) || eventFallbackTrend.at(-1) || {});
    const evidenceMetricValue = evidenceMetric(record[7], evidenceFrame);
    // A resolved event's persisted `latestFrame` is the frame that closed it:
    // its level is back to L0 and its description is the calm "no abnormality"
    // copy. Printing that under an L2-L4 title contradicted the event itself,
    // so a frame may only speak for the event while it still evidences it.
    const evidenceFrameLevel = Number(
      evidenceFrame.publicLevel ?? evidenceFrame.formalEvalLevel,
    );
    const frameEvidencesEvent =
      !Number.isFinite(evidenceFrameLevel) || evidenceFrameLevel >= record[2];
    const evidenceDescription = String(
      (frameEvidencesEvent
        ? evidenceFrame.physicalDescription || evidenceFrame.reason
        : "") ||
        eventDetailSnapshot?.event?.physicalDescription ||
        eventDetailSnapshot?.event?.reason ||
        evidenceFrame.physicalDescription ||
        evidenceFrame.reason ||
        record[7]?.description ||
        "后端未提供可读的异常事实摘要。",
    ).trim();
    const evidenceSignals = (evidenceFrame.abnormalParameters
      || eventDetailSnapshot?.event?.abnormalParameters
      || record[7]?.activeSignals
      || [])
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
            <Badge level={record[2]} />
            <span className="muted">{record[5]}</span>
          </Heading>
          <div className="event-meta">
            {record[1]}
            <span>触发 {record[0]} CST</span>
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
    const chronologyRecords = runtime
      ? lifecycle.slice(-4).map((node) => ({
          time: displayTime(node.timestamp, false),
          title: `${lifecycleStageLabel(node.eventName)} · ${eventParameterLabel(record[7])}`,
          level:
            node.publicLevel >= 2
              ? `L${node.publicLevel} ${node.publicLevel >= 3 ? "高预警" : "预警"}`
              : node.publicLevel === 1
                ? "L1 观察"
                : "信号发现",
          kind:
            node.publicLevel >= 2
              ? "warn"
              : node.publicLevel === 1
                ? "observe"
                : "signal",
          detail: node.reason || eventParameterLabel(record[7]),
        }))
      : undefined;
    const chronologyContext = runtime
      ? {
          eventKey: `${record[1]} · ${record[7]?.backendEventId || record[7]?.warningId || "--"}`,
          title: record[3],
          discovered: lifecycle[0]
            ? displayTime(lifecycle[0].timestamp, false)
            : record[0],
          triggered: displayTime(record[7]?.time || record[7]?.startTime || record[0], false),
          level: `L${record[2]} ${record[2] >= 3 ? "高预警" : "预警"}`,
          status: record[5],
          manual: eventAcknowledged ? "已确认" : record[6],
        }
      : undefined;
    return (
      <div className="page event-page">
        <button className="back" onClick={() => go("alarms")}>
          <ArrowLeft size={15} />
          报警与事件
        </button>
        <Heading
          eyebrow={`EVENT ${record[1]} · ${record[7]?.backendEventId || record[7]?.warningId || "20260910-011000"}`}
          title={record[3]}
        >
          <Badge level={record[2]} />
          <span className="muted">{record[5]}</span>
          <Button onClick={() => go("history")}>
            <Clock size={16} />
            回放窗口
          </Button>
          <Button primary onClick={() => setModal("ack")}>
            {eventAcknowledged ? <Check size={16} /> : <CheckCircle size={16} />}{" "}
            {eventAcknowledged ? "已人工确认" : "确认已知悉"}
          </Button>
        </Heading>
        <div className="event-meta">
          触发 {record[0]} <span>{record[5]}</span>
          <span>
            {runtime
              ? (() => {
                  // 事件时刻的工况与井深：已结束事件不得跟随当前会话变化。
                  const eventDepth = Number(
                    eventFrame?.wellDepth ?? record[7]?.wellDepth,
                  );
                  const ended = isEventEnded(record[7]);
                  const label = ended
                    ? "事件时井深"
                    : `${runtimeOperation(runtime)} · 井深`;
                  return `${label} ${
                    Number.isFinite(eventDepth) && eventDepth > 0
                      ? formatDepth(eventDepth)
                      : ended
                        ? "—"
                        : currentDepth
                          ? formatDepth(currentDepth)
                          : "--"
                  } m`;
                })()
              : `${runtimeOperation(runtime)} · 井深 ${formatDepth(currentWell.depth)} m`}
          </span>
          <span>
            算法级别 L{record[2]}
            {record[2] >= 3 ? " 高预警" : record[2] === 2 ? " 预警" : ""}
          </span>
          <span>人工状态：{eventAcknowledged ? "已确认" : record[6]}</span>
        </div>
        <Tabs
          items={["概览", "证据与参数", "事件时间线", "处置记录"]}
          value={tab}
          onChange={setTab}
        />
        {tab === "事件时间线" ? (
          <EventChronology
            ack={eventAcknowledged}
            notes={notes}
            records={chronologyRecords}
            context={chronologyContext}
          />
        ) : tab === "处置记录" ? (
          <div className="two-col">
            <section className="section">
              <h2>处置时间线</h2>
              <div className="log">
                <b>{record[0]}</b>
                <div>
                  系统触发 L{record[2]}{" "}
                  {record[2] >= 3 ? "高预警" : "预警"}
                  <p>{record[3]}，创建事件</p>
                </div>
              </div>
              {eventAcknowledged && (
                <div className="log">
                  <b>{displayTime(acknowledgedAtText || record[0])}</b>
                  <div>
                    {acknowledgedByText ||
                      runtime?.user?.displayName ||
                      "值班工程师"}{" "}
                    · 已确认知悉
                    <p>
                      {isEventEnded(record[7])
                        ? "事件已结束；确认记录与证据窗口一并固定。"
                        : "事件仍为活动中，继续监测。"}
                    </p>
                  </div>
                </div>
              )}
              {notes.map((n, i) => (
                <div className="log" key={i}>
                  <b>{displayTime(record[7]?.lastTime || record[0])}</b>
                  <div>
                    {runtime?.user?.displayName || "值班工程师"}
                    <p>{n}</p>
                  </div>
                </div>
              ))}
            </section>
            <section className="section">
              <h2>新增处置记录</h2>
              <label>
                现场观察
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="记录现场核查结果、沟通情况或其他观察"
                />
              </label>
              <Button
                primary
                onClick={() => {
                  if (note.trim()) {
                    setNotes([...notes, note]);
                    setNote("");
                    setToast(
                      runtime
                        ? "处置记录已添加到当前工作区"
                        : "处置记录已保存到本次演示",
                    );
                  }
                }}
              >
                保存记录
              </Button>
              <Button onClick={() => setModal("false")}>提交误报复核</Button>
            </section>
          </div>
        ) : (
          <div className="evidence-layout">
            <section className="evidence-main">
              <div className="evidence-title">
                <h2>事件前后趋势</h2>
                <span className="muted">
                  {runtime
                    ? isEventEnded(record[7])
                      ? "固定事件窗口 · 虚线为触发时刻"
                      : "活动事件窗口 · 每 5 秒持续更新"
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
                </div>
              )}
              {eventEvidenceGroups.map((group) => (
                <div className="evidence-plot" key={group.name}>
                  <MiniLegend series={group.series} />
                  <Plot
                    series={group.series}
                    eventAt={eventEvidenceAt}
                    timeLabels={evidenceTimeLabels}
                  />
                </div>
              ))}
              {runtime && !eventEvidenceGroups.length && (
                <div className="evidence-empty">
                  <b>该事件暂无可用的事件窗口曲线</b>
                  <p>
                    {eventDetailState.status === "loading"
                      ? "正在读取后端事件窗口测点。"
                      : eventDetailState.status === "error"
                        ? eventDetailState.message
                        : `后端事件窗口没有返回下列异常参数的测点：${
                            evidenceSignals.length
                              ? evidenceSignals.join("、")
                              : "异常参数未标注"
                          }。`}
                  </p>
                </div>
              )}
              {tab === "证据与参数" && (
                <div className="inline-note">
                  {runtime
                    ? isEventEnded(record[7])
                      ? "这里只展示本事件异常参数的数据库固定窗口，不跟随其他实时监测或历史回放变化。"
                      : "这里只展示本事件异常参数的数据库窗口；事件活动期间持续更新，结束后自动固定。"
                    : "出口流量单位为 %，入口流量单位为 L/s，各自保留独立量程。"}
                </div>
              )}
            </section>
            <aside className="evidence-side">
              <div className="eyebrow">EVIDENCE SUMMARY</div>
              <h2>后端证据摘要</h2>
              <div className="evidence-kpi">
                <span>{evidenceMetricValue.label}</span>
                <strong>
                  {runtime && evidenceMetricValue.value != null
                    ? evidenceMetricValue.value.toFixed(2)
                    : runtime ? "—" : "102.10"}{" "}
                  <small>{runtime ? evidenceMetricValue.unit : "m³"}</small>
                </strong>
                <p className="evidence-description">{runtime ? evidenceDescription : "较参考值 +4.1 m³"}</p>
              </div>
              <dl>
                <dt>异常参数</dt>
                <dd>{runtime ? (evidenceSignals.length ? evidenceSignals.join("、") : "—") : "总池体积"}</dd>
                <dt>事件测点</dt>
                <dd>{displayTime(evidenceFrame.sampleTime || record[7]?.lastTime || record[0])}</dd>
                <dt>触发时间</dt>
                <dd>{displayTime(record[7]?.time || record[7]?.startTime || record[0])}</dd>
                <dt>结束时间</dt>
                <dd>{runtime ? (isEventEnded(record[7]) ? displayTime(record[7]?.endTime || record[7]?.lastTime) : "进行中") : "—"}</dd>
                <dt>数据样本</dt>
                <dd>{runtime ? (detailTrend.length || record[7]?.count || "—") : "完整"}</dd>
                <dt>数据来源</dt>
                <dd>
                  {record[7]?.persisted
                    ? "服务端事件记录"
                    : record[7]?.historyReplay
                      ? "历史回放投影"
                      : "实时告警队列"}
                </dd>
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
              <h3>证据演进</h3>
              <div className="timeline">
                {runtime ? (
                  lifecycle.slice(-4).map((node) => (
                    <p
                      key={`${node.eventId}-${node.timestamp}-${node.publicLevel}`}
                      className={node.publicLevel >= 2 ? "amber" : ""}
                    >
                      <b>{displayTime(node.timestamp, false)}</b>
                      {node.eventName
                        ? lifecycleStageLabel(node.eventName)
                        : node.reason || `进入 L${node.publicLevel}`}
                    </p>
                  ))
                ) : (
                  <>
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
                  </>
                )}
                {runtime && !lifecycle.length && (
                  <p>
                    <b>{record[0]}</b>
                    {record[3]}
                  </p>
                )}
              </div>
              <Button onClick={() => go("monitoring")}>
                返回实时监测 <ArrowRight size={16} />
              </Button>
            </aside>
          </div>
        )}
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
      { key: "standpipe_pressure", label: "立管压力" },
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
      refChannelOptions.find((option) => option.key === refChannel)?.label ||
      refChannelRow?.label ||
      "参数";
    const refSeries = refChannelSeries(refChannel) || groups[2].series[0];
    const refUnit = refSeries.unit;
    const toDisplayNumeric = (key, value) => {
      const n = Number(value);
      // 后端未积累参考时 expected 为 null 或契约默认 0，不作为参考线。
      if (!Number.isFinite(n) || n === 0) return null;
      if (key === "standpipe_pressure" || key === "casing_pressure")
        return n / 1_000_000;
      if (key === "outlet_flow")
        return (runtimeCurrent.outletUnit || "%") === "%" ? n : n * 1000;
      return n;
    };
    const refValue = toDisplayNumeric(
      refChannel,
      refChannelRow?.expectedSiValue,
    );
    // 参考窗口曲线优先用真实历史序列（原始值随时间波动）；未加载时回退当前回放窗口。
    const historyRecords =
      refHistory?.wellId === runtime?.selectedWellId ? refHistory.records : null;
    const readChannel = (key, record) => {
      const pickField = (...keys) => {
        for (const k of keys) if (record[k] !== undefined && record[k] !== null) return Number(record[k]);
        return null;
      };
      switch (key) {
        case "standpipe_pressure":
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
      refLive?.wellId === runtime?.selectedWellId ? refLive.rows || [] : [];
    const histRows =
      liveRows.length >= 2
        ? liveRows.map((row) => ({
            record: {
              sampleTime: row.time,
              ...row.measured,
              baseline: {
                channels: Object.entries(row.expected || {}).map(
                  ([channel, value]) => ({ channel, expectedSiValue: value }),
                ),
              },
            },
            value: readChannel(refChannel, { ...row.measured, sampleTime: row.time }),
            time: String(row.time || ""),
          }))
        : (historyRecords || [])
            .map((record) => ({
              record,
              value: readChannel(refChannel, record),
              time: String(record?.sampleTime ?? record?.SampleTime ?? ""),
            }))
            .filter((row) => row.value != null && Number.isFinite(row.value));
    // 逐帧读取当时的基线期望值：参考线随时间轴变化（更新点变值、失效点断开）。
    const readExpected = (key, record) => {
      const baselineBlock = record?.baseline ?? record?.Baseline;
      const channels = baselineBlock?.channels ?? baselineBlock?.Channels;
      const row = (channels || []).find(
        (channel) => (channel.channel ?? channel.Channel) === key,
      );
      if (!row) return null;
      return row.expectedSiValue ?? row.ExpectedSiValue ?? null;
    };
    const refStepPoints =
      histRows.length >= 2
        ? histRows.map((row, index) => {
            const expected = readExpected(refChannel, row.record);
            const value =
              expected == null ? null : toDisplayNumeric(refChannel, expected);
            return [value, (index / (histRows.length - 1)) * 30];
          })
        : null;
    const refPoints = histRows.length >= 2
      ? histRows.map((row, index) => [
          row.value,
          (index / (histRows.length - 1)) * 30,
        ])
      : refSeries.points || [];
    const refTimeLabels = histRows.length >= 2
      ? histRows.map((row) => row.time.slice(11, 16))
      : null;
    const refRange = adaptiveSeriesRange(
      refPoints.length ? { ...refSeries, points: refPoints } : refSeries,
    );
    return (
      <div className="page">
        <Heading
          eyebrow="REFERENCE & QUALITY"
          title="工况参考基线"
          desc={`${currentWell.id} · ${runtimeOperation(runtime)} · 参考值与实时趋势对照`}
        >
          <Button onClick={() => setModal("reset")}>
            <ArrowCounterClockwise size={16} />
            重置参考
          </Button>
        </Heading>
        <Stats
          items={[
            [
              "当前状态",
              baseline?.ready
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
                    ? "参考积累中"
                    : "参考线待就绪"}
              </h2>
              <span className="muted">
                {refHistory?.loading &&
                runtime &&
                !(refLive?.wellId === runtime?.selectedWellId && (refLive?.rows || []).length >= 2)
                  ? "正在加载历史序列…"
                  : refTimeLabels
                    ? `原始序列 · ${refTimeLabels[0]}—${refTimeLabels[refTimeLabels.length - 1]}`
                    : "最近 30 分钟"}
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
            <MiniLegend series={[refSeries]} />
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
                reference
                timeLabels={refTimeLabels}
                referencePoints={refStepPoints}
              />
            </div>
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
                    ),
                    baselineValue(
                      channel.channel,
                      channel.expectedSiValue,
                      runtimeCurrent.outletUnit,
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
    return (
      <div className="page">
        <Heading
          eyebrow="WELL DIRECTORY"
          title="井档案"
          desc="井身结构、轨迹与钻具资料，围绕同一口井组织。"
        >
          <Button primary onClick={() => setModal("well")}>
            <Plus size={16} />
            新增井
          </Button>
        </Heading>
        <div className="toolbar">
          <label className="search">
            <MagnifyingGlass size={17} />
            <input
              placeholder="搜索井号、区域或层位"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <span className="spacer" />
          <span className="muted">
            {runtime
              ? `${wells.length} 口井 · ${runtime.monitoredWellIds?.length || 0} 口已加入总览`
              : "4 口井 · 4 个实时数据源"}
          </span>
        </div>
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
            {wells
              .filter((w) => (w[0] + w[1]).includes(query))
              .map((w, i) => (
                <tr key={w[6]?.wellId || w[0]}>
                  <td>
                    <b>{w[0]}</b>
                    <small>{w[1]}</small>
                  </td>
                  <td>
                    {formatDepth(w[2])} <span className="muted">m</span>
                  </td>
                  <td>
                    <div className="doc-status">
                      井身 <Check size={13} />
                      　测斜 <Check size={13} />
                      　BHA <Check size={13} />
                    </div>
                    <small>更新于 2026-09-09</small>
                  </td>
                  <td>
                    <span className="online">●</span>{" "}
                    {runtime
                      ? w[6]?.realtimeTableName || "未关联"
                      : `rt_00000${i + 1}`}
                    <small>数据连续 · {w[5]}</small>
                  </td>
                  <td>
                    <Badge level={w[4]} />
                  </td>
                  <td>
                    <label className="overview-check">
                      <input
                        type="checkbox"
                        checked={isMonitored(w)}
                        onChange={() => toggleMonitored(w)}
                      />
                      <span>{isMonitored(w) ? "已展示" : "未展示"}</span>
                    </label>
                  </td>
                  <td>
                    <Button
                      onClick={() => {
                        setWell(w[6]?.wellId || w[0]);
                        if (w[6]?.wellId) runtime?.selectWell?.(w[6].wellId);
                        go("engineering");
                      }}
                    >
                      查看资料 <ArrowRight size={15} />
                    </Button>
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
              ? "当前井暂无工程参数，以下展示示例资料。"
              : `${currentWell.id} · 井身结构、钻具组合与测斜资料`
          }
        >
          <Button onClick={() => setModal("engineering")}>
            <PencilSimple size={16} />
            编辑资料
          </Button>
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
            <EngineeringDrawing
              casing={engineeringCasingRows}
              bha={engineeringBhaRows}
              well={currentWell.id}
              depth={engineeringDepth}
              byDepth={runtimeCasingRows.length > 0}
            />
            <aside className="engineering-parameters">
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
                      {engineeringCasingRows.map((r) => (
                        <tr key={r[0]}>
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
                      {engineeringBhaRows.map((r) => (
                        <tr key={r[0]}>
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
                  ? `${currentWell.id} 后端工程资料 · 井深 ${engineeringDepth ? formatDepth(engineeringDepth) : "—"} m`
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
                        : "示例测点"}
                    </span>
                  </div>
                  <Trajectory
                    items={
                      runtime
                        ? profile?.trajectory || []
                        : undefined
                    }
                  />
                </>
              ) : (
                <EngineeringDrawing
                  casing={engineeringCasingRows}
                  bha={engineeringBhaRows}
                  well={currentWell.id}
                  depth={engineeringDepth}
                  byDepth={runtimeCasingRows.length > 0}
                />
              )}
            </section>
            <section className="section">
              <h2>{selected}</h2>
              {selected === "数据关联" ? (
                <>
                  <FormRow title="实时数据表">
                    <input
                      readOnly
                      value={selectedWell?.realtimeTableName || "未关联"}
                    />
                  </FormRow>
                  <FormRow title="出口流量单位" desc="默认解释方式，可在此按井覆盖">
                    <select
                      {...(runtime
                        ? {
                            value:
                              runtimeCurrent.outletSemantic ===
                              "ValveOpeningProxy"
                                ? "ValveOpeningProxy"
                                : "TrueVolumetricFlow",
                          }
                        : {
                            defaultValue:
                              runtimeCurrent.outletSemantic ===
                              "ValveOpeningProxy"
                                ? "ValveOpeningProxy"
                                : "TrueVolumetricFlow",
                          })}
                      onChange={async (event) => {
                        if (!runtime) {
                          setToast("出口流量单位已在本次演示中保存");
                          return;
                        }
                        try {
                          await runtime?.saveOutletSignalSemantic?.(
                            event.target.value,
                          );
                          setToast("出口流量单位已保存");
                        } catch (error) {
                          setToast(
                            error instanceof Error
                              ? error.message
                              : "出口流量单位保存失败",
                          );
                        }
                      }}
                    >
                      <option value="ValveOpeningProxy">出口流量 · %</option>
                      <option value="TrueVolumetricFlow">
                        物理流量 · L/s
                      </option>
                    </select>
                  </FormRow>
                  <Button
                    primary
                    onClick={() =>
                      setToast(
                        runtime
                          ? "数据关联已保存"
                          : "数据关联已在本次演示中保存",
                      )
                    }
                  >
                    保存关联
                  </Button>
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
            {runtime && !runtime?.wellboreProfile?.sections?.length && (
              <div className="inline-note">
                当前井暂无结构资料，下面为示例结构。
              </div>
            )}
            <EngineeringDrawing
              compact
              casing={engineeringCasingRows}
              bha={engineeringBhaRows}
              well={currentWell.id}
              depth={engineeringDepth}
              byDepth={runtimeCasingRows.length > 0}
            />
          </div>
          <section className="section">
            <Badge level={currentWell.level} />
            <h2>{currentWell.reason || "当前无活动报警"}</h2>
            <Stats
              items={[
                [
                  "井深",
                  currentWell.depth
                    ? formatDepth(currentWell.depth)
                    : "—",
                  "m",
                ],
                [
                  "钻头位置",
                  currentWell.bit ? formatDepth(currentWell.bit) : "—",
                  "m",
                ],
              ]}
            />
            <MiniLegend series={wellGroups[1].series} />
            <div className="wellbore-chart">
              <Plot
                series={wellGroups[1].series}
                event={currentWell.level >= 2}
                eventAt={runtime ? 30 : 24}
              />
            </div>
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
                  ? "出口代理"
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
            {(runtime ? latestFormalEvent : currentWell.level >= 2) && (
              <Button
                primary
                onClick={() => openEvent(latestFormalEvent || undefined)}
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
    if (!selection.length) {
      setToast("请至少保留一组曲线");
      return;
    }
    const next = wellGroups
      .filter((g) => selection.includes(g.name))
      .map((g) => ({
        ...g,
        series: g.series.map((s) => {
          const low = Number(
              document.querySelector(`[aria-label="${s.name}最小量程"]`).value,
            ),
            high = Number(
              document.querySelector(`[aria-label="${s.name}最大量程"]`).value,
            );
          return { ...s, range: [low, high] };
        }),
      }));
    if (
      next.some((g) =>
        g.series.some(
          (s) =>
            !Number.isFinite(s.range[0]) ||
            !Number.isFinite(s.range[1]) ||
            s.range[0] >= s.range[1],
        ),
      )
    ) {
      setToast("量程上限必须大于下限");
      return;
    }
    setChartGroups(next);
    go(displayOrigin);
  }
  function Display() {
    return (
      <div className="page">
        <Heading
          eyebrow="MONITORING PREFERENCES"
          title="监测显示设置"
          desc={`${well} · 仅调整显示，不修改报警算法判定阈值。`}
        >
          <Button onClick={() => go(displayOrigin)}>
            返回{displayOrigin === "history" ? "回放" : "监测"}
          </Button>
          <Button primary onClick={saveDisplay}>
            保存显示方案
          </Button>
        </Heading>
        <div className="two-col wide-left">
          <section className="section">
            <h2>曲线分组与量程</h2>
            <p className="muted">相关信号在同一泳道叠加，使用各自量程。</p>
            <div className="group-settings">
              {groups.map((g, i) => (
                <div className="group-setting" key={g.name}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selection.includes(g.name)}
                      onChange={() =>
                        setSelection(
                          selection.includes(g.name)
                            ? selection.filter((x) => x !== g.name)
                            : [...selection, g.name],
                        )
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
                        defaultValue={s.range[0]}
                      />
                      <span>—</span>
                      <input
                        aria-label={`${s.name}最大量程`}
                        defaultValue={s.range[1]}
                      />
                      <span>{s.unit}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
          <aside className="section">
            <h2>显示偏好</h2>
            <FormRow title="时间窗口">
              <select value={range} onChange={(e) => setRange(+e.target.value)}>
                <option value="15">15 分钟</option>
                <option value="30">30 分钟</option>
              </select>
            </FormRow>
            <FormRow title="时间方向">
              <span className="muted">由上至下 · 与事件时间线一致</span>
            </FormRow>
            <FormRow title="显示事件标记">
              <Toggle initial={showEvents} onChange={setShowEvents} />
            </FormRow>
            <FormRow title="细网格">
              <Toggle initial={fineGrid} onChange={setFineGrid} />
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
    let selected = ["数据连接", "报警提示", "账户安全"].includes(tab)
      ? tab
      : "数据连接";
    async function saveSettings() {
      if (!runtime) {
        setToast("设置已在本次演示中保存");
        return;
      }
      try {
        if (selected === "账户安全") {
          if (!currentPassword || !newPassword || !confirmPassword) {
            setToast("请完整填写密码信息");
            return;
          }
          await runtime?.changePassword?.(
            currentPassword,
            newPassword,
            confirmPassword,
          );
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
          setToast("密码已修改");
          return;
        }
        setToast("设置已保存");
      } catch (error) {
        setToast(error instanceof Error ? error.message : "设置保存失败");
      }
    }
    return (
      <div className="page narrow">
        <Heading eyebrow="SYSTEM PREFERENCES" title="系统设置">
          <Button primary onClick={saveSettings}>
            保存设置
          </Button>
        </Heading>
        <Tabs
          items={["数据连接", "报警提示", "账户安全"]}
          value={selected}
          onChange={setTab}
        />
        <section className="section">
          {selected === "数据连接" ? (
            <>
              <h2>实时数据连接</h2>
              <FormRow title="服务地址" desc="用于实时数据与事件服务">
                <input
                  defaultValue={runtime?.realtimeEndpoint || "https://wcs.example.local/api"}
                  onBlur={(event) =>
                    runtime?.updateRealtimeEndpoint?.(event.target.value)
                  }
                />
              </FormRow>
              <FormRow title="连接状态" desc="实时数据服务接入状态">
                <span
                  className={
                    runtime?.dataSourceState?.status === "connected"
                      ? "online"
                      : ""
                  }
                >
                  {runtime
                    ? runtime?.dataSourceState?.status === "connected"
                      ? "连接正常"
                      : runtime?.dataSourceState?.message || "等待连接"
                    : "演示连接正常"}
                </span>
                <Button
                  onClick={() =>
                    setToast(
                      runtime
                        ? runtime?.dataSourceState?.status === "connected"
                          ? "实时数据服务连接正常"
                          : "实时数据服务当前未连接"
                        : "演示连接测试完成，未请求现场服务",
                    )
                  }
                >
                  测试连接
                </Button>
              </FormRow>
              <FormRow
                title="出口流量单位"
                desc="默认解释方式，可由单井关联覆盖"
              >
                <select
                  {...(runtime
                    ? {
                        value:
                          runtimeCurrent.outletSemantic === "ValveOpeningProxy"
                            ? "ValveOpeningProxy"
                            : "TrueVolumetricFlow",
                      }
                    : {
                        defaultValue:
                          runtimeCurrent.outletSemantic === "ValveOpeningProxy"
                            ? "ValveOpeningProxy"
                            : "TrueVolumetricFlow",
                      })}
                  onChange={async (event) => {
                    if (!runtime) {
                      setToast("出口流量单位已在本次演示中保存");
                      return;
                    }
                    try {
                      await runtime?.saveOutletSignalSemantic?.(
                        event.target.value,
                      );
                      setToast("出口流量单位已保存");
                    } catch (error) {
                      setToast(
                        error instanceof Error
                          ? error.message
                          : "出口流量单位保存失败",
                      );
                    }
                  }}
                >
                  <option value="ValveOpeningProxy">出口流量 · %</option>
                  <option value="TrueVolumetricFlow">物理流量 · L/s</option>
                </select>
              </FormRow>
              <FormRow title="数据过期提示" desc="超过设定时间后标记为数据过期">
                <input type="number" defaultValue="10" />
                <span>秒</span>
              </FormRow>
            </>
          ) : selected === "报警提示" ? (
            <>
              <h2>声光提示</h2>
              <FormRow title="报警声音" desc="新发或升级至 L3 / L4 的事件触发">
                <Toggle />
              </FormRow>
              <FormRow title="声音音量">
                <input type="range" defaultValue="65" />
                <Button
                  onClick={() => {
                    let a = new AudioContext(),
                      o = a.createOscillator(),
                      g = a.createGain();
                    o.connect(g);
                    g.connect(a.destination);
                    g.gain.value = 0.06;
                    o.frequency.value = 660;
                    o.start();
                    o.stop(a.currentTime + 0.18);
                    setToast("已播放提示音样例");
                  }}
                >
                  <SpeakerHigh />
                  试听
                </Button>
              </FormRow>
              <FormRow title="L2 预警">
                <span className="amber">视觉提示</span>
              </FormRow>
              <FormRow title="L3 / L4">
                <span>短音提示 / 区分等级</span>
              </FormRow>
              <div className="inline-note">
                刷新、重连、回放与人工确认不重复触发声音。
              </div>
            </>
          ) : (
            <>
              <h2>账户安全</h2>
              <FormRow title="当前账户">
                <b>
                  {runtime?.user?.displayName ||
                    runtime?.user?.username ||
                    "值班工程师"}
                </b>
              </FormRow>
              <FormRow title="当前密码">
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  placeholder="输入当前密码"
                />
              </FormRow>
              <FormRow title="新密码">
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="输入新密码"
                />
              </FormRow>
              <FormRow title="确认新密码">
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="再次输入新密码"
                />
              </FormRow>
              <div className="inline-note">
                {runtime
                  ? "密码修改立即生效，用于下一次工作站登录。"
                  : "当前为设计演示账户。账户凭据与访问权限由正式系统管理。"}
              </div>
              <Button
                onClick={async () => {
                  if (runtime) {
                    await runtime?.logout?.();
                    window.location.reload();
                  } else {
                    logout();
                  }
                }}
              >
                <SignOut />
                退出登录
              </Button>
            </>
          )}
        </section>
      </div>
    );
  }
  function Research() {
    return (
      <div className="page research">
        <Heading
          eyebrow="OFFLINE RESEARCH · ISOLATED WORKSPACE"
          title="工况离线标注"
          desc="盲标数据集 J001-20260909 · 窗口 24 / 24"
        >
          <Button onClick={exportData}>
            <DownloadSimple size={16} />
            导出标注
          </Button>
          <Button
            primary
            onClick={() => {
              if (!annotated) {
                setToast("请先完成全部时间区间覆盖");
                return;
              }
              setReveal(true);
            }}
          >
            {reveal ? "算法结果已揭示" : "完成盲标并揭示"}
          </Button>
        </Heading>
        <div className="annotation-bar">
          <Badge level={1}>{reveal ? "已揭示 · 原标注冻结" : "盲标模式"}</Badge>
          <span>覆盖率 {annotated ? "100%" : "83%"}</span>
          <span className="spacer" />
          <span className="muted">
            {reveal ? "修订将作为附加记录保留" : "算法结果在盲标完成前不可见"}
          </span>
        </div>
        <div className="annotation-grid">
          <section>
            <div className="annotation-chart">
              <MiniLegend series={groups[3].series} />
              <Plot series={groups[3].series} event={false} />
            </div>
            <div className="annotation-chart">
              <MiniLegend series={groups[2].series} />
              <Plot series={groups[2].series} event={false} />
            </div>
            <div className="segments">
              <button onClick={() => setToast("已选中区间 00:46—00:58")}>
                00:46—00:58　钻进
              </button>
              <button onClick={() => setToast("已选中区间 00:58—01:11")}>
                00:58—01:11　循环
              </button>
              <button className="unmarked" onClick={() => setAnnotated(true)}>
                01:11—01:16　{annotated ? "钻进" : "待标注"}
              </button>
            </div>
          </section>
          <aside className="section">
            <h2>{reveal ? "附加修订" : "区间标注"}</h2>
            <FormRow title="开始 / 结束">
              <span>01:11 — 01:16</span>
            </FormRow>
            <label className="field-label">
              工况
              <select>
                <option>钻进</option>
                <option>循环</option>
                <option>起钻</option>
                <option>下钻</option>
                <option>停泵</option>
              </select>
            </label>
            <label className="field-label">
              钻柱运动
              <select>
                <option>下行</option>
                <option>静止</option>
                <option>上行</option>
              </select>
            </label>
            <label className="field-label">
              置信度
              <select>
                <option>高</option>
                <option>中</option>
                <option>低</option>
              </select>
            </label>
            <label className="field-label">
              备注
              <textarea placeholder="记录判断依据" />
            </label>
            <Button
              primary
              onClick={() => {
                setAnnotated(true);
                setToast(reveal ? "附加修订已保存" : "区间已保存，覆盖率 100%");
              }}
            >
              保存区间
            </Button>
            <p className="muted">离线标注独立于现场报警与处置记录。</p>
          </aside>
        </div>
      </div>
    );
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
          {["overview", "alarms", "wells", "settings"].includes(page) ? (
            <span className="overview-context">
              {
                {
                  overview: "多井作业",
                  alarms: "多井事件",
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
                {p === "alarms" && pendingCount > 0 && (
                  <span className="nav-count">{pendingCount}</span>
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
        <div className="modal-backdrop">
          <div role="dialog" aria-modal="true" className="modal">
            <button
              aria-label="关闭"
              className="close"
              onClick={() => setModal(null)}
            >
              <X size={20} />
            </button>
            <h2>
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
            <p className="muted">
              {modal === "ack"
                ? "人工确认将记录账户与时间，事件仍保持活动状态。"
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
                {modal === "ack" ? "备注（选填）" : "说明"}
                <textarea
                  placeholder="输入说明"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
            )}
            <div className="actions">
              <Button onClick={() => setModal(null)}>取消</Button>
              <Button
                primary
                onClick={async () => {
                  try {
                    if (modal === "ack" || modal === "false") {
                      if (runtime) {
                        // 合并事件按组确认：组内所有未确认告警逐条提交。
                        const members = (
                          activeEventRecord?.[7]?.__members?.length
                            ? activeEventRecord[7].__members
                            : [activeEventRecord?.[7]]
                        ).filter(Boolean);
                        const targets = members.filter(
                          (member) =>
                            member.warningId != null && !member.acknowledged,
                        );
                        if (!targets.length)
                          throw new Error("当前事件缺少可确认的告警编号");
                        const action =
                          modal === "false" ? "false-positive" : "acknowledge";
                        for (const member of targets) {
                          await runtime?.acknowledgeWarningEvent?.(
                            member.warningId,
                            note,
                            action,
                          );
                        }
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
                      if (note) setNotes([...notes, note]);
                    } else if (modal === "reset") {
                      runtime?.handleReset?.();
                    }
                    setModal(null);
                    setNote("");
                    setToast(runtime ? "操作已保存" : "已保存本次演示操作");
                  } catch (error) {
                    setToast(
                      error instanceof Error ? error.message : "操作保存失败",
                    );
                  }
                }}
              >
                确认{modal === "ack" ? "已知悉" : "保存"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
