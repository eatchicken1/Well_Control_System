import React, { useState, useEffect, useMemo, useRef } from "react";
import * as echarts from "echarts";
import { toPng } from "html-to-image";
import wellboreIllustration from "../public/wellbore-illustration.png";
import {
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
const groups = [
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
        name: "出口代理",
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
const designGroups = groups;
const tLabel = (t) => {
  const n = 46 + Math.round(t);
  return `${n >= 60 ? "01" : "00"}:${String(n % 60).padStart(2, "0")}`;
};
function samples(s, seed = 0) {
  if (s.points?.length) return s.points;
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
    current?.operationDetail ||
    current?.operationCategory ||
    current?.condition ||
    runtime?.selectedWellView?.cycleInfo?.shortLabel ||
    "工况待识别"
  );
};
const displayTime = (value, includeSeconds = true) => {
  if (!value) return "--:--:--";
  const text = String(value);
  const match = text.match(/(\d{2}:\d{2})(:\d{2})?/);
  if (match) return includeSeconds ? match[1] + (match[2] || ":00") : match[1];
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;
  return parsed.toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: includeSeconds ? "2-digit" : undefined,
  });
};
const isEventEnded = (alert) =>
  /ended|resolved|closed|completed/i.test(
    alert?.lifecycleStatus || alert?.eventState || "",
  );
const baselineValue = (channel, value, outletUnit = "%") => {
  if (!Number.isFinite(Number(value))) return "—";
  const numeric = Number(value);
  switch (channel) {
    case "standpipe_pressure":
    case "casing_pressure":
      return `${(numeric / 1_000_000).toFixed(3)} MPa`;
    case "outlet_flow":
      return outletUnit === "%"
        ? `${numeric.toFixed(2)} %`
        : `${(numeric * 1_000).toFixed(3)} L/s`;
    case "outlet_density":
      return `${(numeric / 1_000).toFixed(3)} g/cm³`;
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
  return [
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
}
function Plot({
  series = groups[0].series,
  vertical = false,
  event = true,
  range = 30,
  compact = false,
  reference = false,
  cursor = null,
}) {
  const ref = useRef(null);
  useEffect(() => {
    let chart = echarts.init(ref.current, null, { renderer: "svg" });
    let options = {
      animation: false,
      textStyle: {
        fontFamily: "Segoe UI, Microsoft YaHei, sans-serif",
        fontSize: 10,
        color: "#728196",
      },
      grid: vertical
        ? { left: 10, right: 10, top: 0, bottom: 0 }
        : { left: 48, right: series.length > 1 ? 50 : 20, top: 20, bottom: 32 },
      tooltip: {
        trigger: "axis",
        confine: true,
        backgroundColor: "#fff",
        borderColor: "#d9dfe6",
        textStyle: { fontSize: 12, color: ink },
        formatter: (ps) =>
          `<b>${tLabel(vertical ? ps[0].value[1] : ps[0].value[0])} CST</b><br/>` +
          ps
            .map(
              (p) =>
                `${p.marker}${p.seriesName} &nbsp; ${Number(vertical ? p.value[0] : p.value[1]).toFixed(1)} ${series[p.seriesIndex].unit}`,
            )
            .join("<br/>"),
      },
      xAxis: vertical
        ? series.map((s, i) => ({
            type: "value",
            min: s.range[0],
            max: s.range[1],
            show: i === 0,
            axisLabel: { show: false },
            axisTick: { show: false },
            axisLine: { show: false },
            splitNumber: 4,
            splitLine: {
              show: i === 0,
              lineStyle: { color: "#e8edf2", width: 0.8 },
            },
            minorTick: { show: false, splitNumber: 5 },
            minorSplitLine: {
              show: i === 0,
              lineStyle: { color: "#f3f5f7", width: 0.5 },
            },
          }))
        : {
            type: "value",
            min: 30 - range,
            max: 30,
            interval: range / 6,
            axisLabel: { formatter: tLabel },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { show: false },
          },
      yAxis: vertical
        ? {
            type: "value",
            min: 30 - range,
            max: 30,
            inverse: true,
            interval: range / 6,
            axisLabel: { show: false },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: "#dee5ec", width: 0.8 } },
            minorTick: { show: false, splitNumber: 5 },
            minorSplitLine: {
              show: true,
              lineStyle: { color: "#f3f5f7", width: 0.5 },
            },
          }
        : series.map((s, i) => ({
            type: "value",
            min: s.range[0],
            max: s.range[1],
            show: true,
            position: i === 0 ? "left" : "right",
            interval: (s.range[1] - s.range[0]) / 4,
            name: s.unit,
            nameTextStyle: { fontSize: 10, color: s.color },
            axisLabel: { fontSize: 10, color: s.color },
            splitNumber: 4,
            splitLine: { show: i === 0, lineStyle: { color: "#e9edf2" } },
            axisLine: { show: false },
          })),
      series: series.map((s, i) => ({
        name: s.name,
        type: "line",
        data: samples(s, i).map((p) => (vertical ? p : [p[1], p[0]])),
        xAxisIndex: vertical ? i : 0,
        yAxisIndex: vertical ? 0 : i,
        showSymbol: false,
        lineStyle: {
          color: s.color,
          width: compact ? 1.6 : 1.9,
          type: s.dash ? "dashed" : "solid",
        },
        itemStyle: { color: s.color },
        clip: true,
        markLine:
          (event || reference) && i === 0
            ? {
                silent: true,
                symbol: "none",
                label: { show: false },
                lineStyle: { color: "#b87a22", type: "dashed", width: 1 },
                data: [
                  reference
                    ? { yAxis: s.base }
                    : vertical
                      ? { yAxis: 24 }
                      : { xAxis: 24 },
                ],
              }
            : undefined,
      })),
    };
    chart.setOption(options);
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [vertical, range, series, compact, event, reference, cursor]);
  return <div className="plot" ref={ref} />;
}
function Trajectory({ items }) {
  const ref = useRef(null);
  useEffect(() => {
    const source = items === undefined
      ? [
          { measuredDepthM: 2600, inclinationDeg: 18.6, azimuthDeg: 112.4 },
          { measuredDepthM: 2650, inclinationDeg: 19.2, azimuthDeg: 113.1 },
          { measuredDepthM: 2700, inclinationDeg: 20.1, azimuthDeg: 113.8 },
          { measuredDepthM: 2750, inclinationDeg: 20.6, azimuthDeg: 114.2 },
          { measuredDepthM: 2814, inclinationDeg: 21, azimuthDeg: 114.7 },
        ]
      : items;
    const depths = source.length ? source.map((row) => finite(row.measuredDepthM)) : [0];
    const inclinations = source.length ? source.map((row) => finite(row.inclinationDeg)) : [0];
    const azimuths = source.length ? source.map((row) => finite(row.azimuthDeg)) : [0];
    const c = echarts.init(ref.current, null, { renderer: "svg" });
    c.setOption({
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
          max: Math.max(30, ...inclinations.map((value) => Math.ceil(value / 5) * 5)),
          name: "井斜 / °",
          nameLocation: "middle",
          nameGap: 25,
          position: "top",
          axisLabel: { color: "#195bd7", fontSize: 10 },
          splitLine: { lineStyle: { color: "#e5ebf1" } },
          axisLine: { show: false },
        },
        {
          type: "value",
          min: Math.floor(Math.min(...azimuths, 0) / 10) * 10,
          max: Math.max(10, Math.ceil(Math.max(...azimuths) / 10) * 10),
          name: "方位 / °",
          nameLocation: "middle",
          nameGap: 25,
          axisLabel: { color: "#8053b2", fontSize: 10 },
          splitLine: { show: false },
          axisLine: { show: false },
        },
      ],
      yAxis: {
        type: "value",
        min: Math.min(...depths),
        max: Math.max(...depths),
        inverse: true,
        name: "MD / m",
        axisLabel: { fontSize: 10, color: "#71879c" },
        splitLine: { lineStyle: { color: "#e5ebf1" } },
      },
      series: [
        {
          name: "井斜",
          type: "line",
          xAxisIndex: 0,
          data: source.map((row) => [finite(row.inclinationDeg), finite(row.measuredDepthM)]),
          symbolSize: 5,
          lineStyle: { color: "#195bd7", width: 2 },
          itemStyle: { color: "#195bd7" },
        },
        {
          name: "方位",
          type: "line",
          xAxisIndex: 1,
          data: source.map((row) => [finite(row.azimuthDeg), finite(row.measuredDepthM)]),
          symbolSize: 5,
          lineStyle: { color: "#8053b2", type: "dashed", width: 2 },
          itemStyle: { color: "#8053b2" },
        },
      ],
    });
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
function MiniLegend({ series }) {
  return (
    <div className="legend">
      {series.map((s) => (
        <span key={s.name} style={{ color: s.color }}>
          <i style={{ borderTopStyle: s.dash ? "dashed" : "solid" }} />
          {s.name}
          <b>{s.v}</b>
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
export function PrecisionLogin({
  username,
  password,
  submitting = false,
  error = "",
  onUsernameChange,
  onPasswordChange,
  onSubmit,
}) {
  return (
    <div className="login">
      <div className="login-brand">
        <b>WCS<span>井控监测</span></b>
        <h1>让趋势始终<br />处于视线中心。</h1>
        <p>WELL CONTROL MONITORING SYSTEM</p>
        <div className="login-trend">
          <Plot series={designGroups[1].series} event={false} />
        </div>
        <span className="muted">作业监测 / 事件追踪 / 工程资料</span>
      </div>
      <form onSubmit={onSubmit}>
        <div className="eyebrow">OPERATOR ACCESS</div>
        <h2>登录工作站</h2>
        <p className="muted">连接到井控监测工作空间</p>
        <label className="field-label">
          账户
          <input required value={username} onChange={(event) => onUsernameChange(event.target.value)} autoComplete="username" />
        </label>
        <label className="field-label">
          密码
          <input required type="password" value={password} onChange={(event) => onPasswordChange(event.target.value)} autoComplete="current-password" />
        </label>
        {error && <p role="alert" className="login-error-text">{error}</p>}
        <Button primary type="submit" disabled={submitting}>
          {submitting ? "正在登录" : "进入监测"} <ArrowRight size={17} />
        </Button>
        <p className="muted micro">使用系统账户访问实时数据服务</p>
      </form>
    </div>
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
  const [page, setPage] = useState(
    initialPage || location.hash.slice(1) || "monitoring",
  );
  const [tools, setTools] = useState(false);
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState(null);
  const [acknowledgedEventIds, setAcknowledgedEventIds] = useState(
    () => new Set(),
  );
  const [range, setRange] = useState(30);
  const [follow, setFollow] = useState(true);
  const [alarmFilter, setAlarmFilter] = useState("全部事件");
  const [tab, setTab] = useState("概览");
  const [query, setQuery] = useState("");
  const [well, setWell] = useState(runtime?.selectedWellId || "");
  const [selectedEventId, setSelectedEventId] = useState(initialEventId);
  const [note, setNote] = useState("");
  const [notes, setNotes] = useState([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [play, setPlay] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [annotated, setAnnotated] = useState(false);
  const [selection, setSelection] = useState(
    availableGroups.map((g) => g.name),
  );
  const [replayPos, setReplayPos] = useState(24);
  const [chartGroups, setChartGroups] = useState(availableGroups);
  function go(p) {
    location.hash = p;
    setPage(p);
    setTools(false);
    setTab(
      p === "engineering" ? "井身结构" : p === "settings" ? "数据连接" : "概览",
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
        ? "井身结构"
        : page === "settings"
          ? "数据连接"
          : "概览",
    );
  }, [page]);
  useEffect(() => {
    if (runtime) return undefined;
    const capture = async (e) => {
      if (e.altKey && e.shiftKey && e.code === "KeyS") {
        e.preventDefault();
        setToast("正在导出画面");
        await document.fonts.ready;
        const element = document.querySelector(".app");
        const png = await toPng(element, {
          pixelRatio: 2,
          backgroundColor: "#ffffff",
          cacheBust: false,
          filter: (n) => !n.classList?.contains("toast"),
        });
        const name =
          page +
          "-" +
          (page === "engineering" || page === "settings" || page === "event"
            ? [
                "概览",
                "证据与参数",
                "处置记录",
                "井身结构",
                "测斜轨迹",
                "BHA 组合",
                "数据关联",
                "数据连接",
                "报警提示",
                "账户安全",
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
  }, [page, runtime, tab]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 2800);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    if (!play) return;
    const id = setInterval(
      () => setReplayPos((p) => (p >= 30 ? 0 : p + 0.1)),
      500,
    );
    return () => clearInterval(id);
  }, [play]);
  useEffect(() => {
    setChartGroups(groups.filter((group) => selection.includes(group.name)));
  }, [groups, selection]);
  useEffect(() => {
    if (runtime?.selectedWellId) setWell(runtime.selectedWellId);
  }, [runtime?.selectedWellId]);
  function exportData() {
    const rows = runtime?.selectedWellView?.flowHistory || runtime?.flowHistory || [];
    const selected = selectedRuntimeWell(runtime);
    const content = [
      "时间,井号,入口流量_L/s,出口通道,总池体积_m3,算法级别",
      ...rows.map((row) =>
        [row.time || "", selected?.wellName || selected?.wellId || "", row.flowIn ?? "", row.flowOut ?? "", row.pitVolume ?? "", `L${row.backendLevel ?? 0}`].join(","),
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
  }
  const isMonitor = page === "monitoring" || page === "history";
  const navActive = page === "event" ? "alarms" : page;
  const eventList = runtime
    ? (runtime.alerts || []).map((alert) => [
        displayTime(alert.time),
        alert.wellName || alert.wellId || "当前井",
        finite(alert.backendLevel, 0),
        alert.title || alert.message || "监测事件",
        alert.description || alert.primaryParameter || "后端检测事件",
        isEventEnded(alert) ? "已结束" : "活动中",
        alert.acknowledged ||
        acknowledgedEventIds.has(alert.warningId ?? alert.id)
          ? "已确认"
          : finite(alert.backendLevel, 0) >= 2
            ? "未确认"
            : "无需确认",
        alert,
      ])
    : [
        [
          "01:10:00",
          "J001",
          2,
          "池体积持续增加",
          "+4.1 m³ · 6 min",
          "活动中",
          acknowledgedEventIds.has("design") ? "已确认" : "未确认",
        ],
      ];
  const wells = runtime
    ? (runtime.wells || []).map((item) => {
        const state = runtime.wellRuntimeStates?.[item.wellId];
        const level = finite(state?.backendLevel, 0);
        return [
          item.wellName || item.wellId,
          [item.blockName || item.block, item.targetLayer]
            .filter(Boolean)
            .join(" · ") || "工程资料待补充",
          finite(item.depthMaxM ?? item.depth, 0),
          state?.monitoringMode === "historyReplay"
            ? "历史回放"
            : state?.isRunning
              ? "监测中"
              : "待启动",
          level,
          state?.lastRecordAt ? "已更新" : "等待数据",
          item,
        ];
      })
    : [["J001", "川南 · 龙马溪组", 2814, "钻进", 2, "1 秒前"]];
  const selectedWell = selectedRuntimeWell(runtime);
  const current = runtime?.selectedWellView?.currentData || runtime?.currentData || {};
  const currentDepth = finite(current.wellDepth ?? runtime?.selectedWellView?.latestWellDepth ?? selectedWell?.depthMaxM ?? selectedWell?.depth, 0);
  const currentTime = runtime?.selectedWellView?.currentSampleTime || runtime?.currentSampleTime || "";
  const selectedRuntimeState = runtime?.wellRuntimeStates?.[runtime?.selectedWellId];
  const selectedEvent =
    eventList.find((event) =>
      [
        event[7]?.id,
        event[7]?.warningId,
        event[7]?.backendEventId,
      ].some((candidate) =>
        candidate != null &&
        selectedEventId != null &&
        String(candidate) === String(selectedEventId),
      ),
    ) ||
    eventList.find((event) => event[7]?.wellId === runtime?.selectedWellId) ||
    eventList[0] ||
    null;
  const eventAcknowledged = selectedEvent?.[6] === "已确认";
  const selectedWellEvents = eventList.filter(
    (event) =>
      !runtime ||
      event[7]?.wellId === runtime.selectedWellId ||
      (!event[7]?.wellId &&
        event[1] === (selectedWell?.wellName || selectedWell?.wellId)),
  );
  const activeAlert =
    selectedWellEvents.find((event) => event[5] !== "已结束" && event[2] >= 2) ||
    selectedWellEvents[0] ||
    null;
  const pendingCount = eventList.filter((event) => event[6] === "未确认").length;
  const activeCount = eventList.filter((event) => event[5] !== "已结束" && event[2] >= 2).length;
  const endedCount = eventList.filter((event) => event[5] === "已结束").length;
  const watchCount = eventList.filter((event) => event[2] === 1).length;
  const overviewWells = runtime
    ? wells.filter((item) => runtime.monitoredWellIds?.includes(item[6]?.wellId))
    : wells;
  const overviewWellIds = new Set(
    overviewWells.map((item) => item[6]?.wellId).filter(Boolean),
  );
  const overviewEvents = eventList.filter(
    (event) => !runtime || overviewWellIds.has(event[7]?.wellId),
  );
  const overviewAlert =
    overviewEvents.find((event) => event[5] !== "已结束" && event[2] >= 2) ||
    null;
  const overviewPendingCount = overviewEvents.filter(
    (event) => event[6] === "未确认",
  ).length;
  function chooseEvent(event, navigate = false) {
    setSelectedEventId(event?.[7]?.id ?? null);
    const eventWellId = event?.[7]?.wellId;
    if (eventWellId && eventWellId !== runtime?.selectedWellId) {
      runtime?.selectWell?.(eventWellId);
      setWell(eventWellId);
    }
    if (navigate) go("event");
  }
  function Monitor() {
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
          <div className="vr" />
          <Button small onClick={() => setFollow(!follow)}>
            {follow ? <Pause size={14} /> : <Play size={14} />}{" "}
            {page === "history"
              ? "窗口末值"
              : follow
                ? "实时跟随"
                : "跟随已暂停"}
          </Button>
          <span className="spacer" />
          {page === "history" ? (
            <>
              <Button small onClick={() => setPlay(!play)}>
                {play ? <Pause /> : <Play />}
                {play ? "暂停回放" : "播放"} 1×
              </Button>
              <Button small onClick={exportData}>
                <DownloadSimple />
                导出
              </Button>
            </>
          ) : (
            <>
              <span className="muted micro">各通道独立量程 · 时间同步</span>
              <Button
                small
                onClick={() => document.documentElement.requestFullscreen?.()}
              >
                <ArrowsOut size={16} />
                全屏
              </Button>
            </>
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
          onMouseMove={(e) => {
            const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
            e.currentTarget.style.setProperty("--cursor-y", y + "px");
            e.currentTarget.dataset.cursor = y > 118 ? "on" : "off";
          }}
          onMouseLeave={(e) => (e.currentTarget.dataset.cursor = "off")}
        >
          <div className="axis-lane">
            <div className="channel-head">
              <b>时间 / 井深</b>
              <span className="en">TIME / DEPTH</span>
              <div className="axis-caption">
                CST <span>m</span>
              </div>
            </div>
            <div className="time-axis">
              {Array.from({ length: 7 }, (_, i) => (
                <div key={i} style={{ top: `${(i / 6) * 100}%` }}>
                  <span>{tLabel(30 - range + (i * range) / 6)}</span>
                  <span>
                    {Math.round(2784 + (30 - range + (i * range) / 6))}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {chartGroups.map((g) => (
            <section className="channel" key={g.name}>
              <div className="channel-head">
                <div className="channel-title">
                  <b>{g.name}</b>
                  <span className="en">{g.sub}</span>
                </div>
                {g.series.map((s) => (
                  <div
                    className="signal"
                    key={s.name}
                    style={{ color: s.color }}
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
                        {s.v.toFixed(
                          s.unit === "kN" || s.unit === "rpm" ? 0 : 1,
                        )}{" "}
                        <small>{s.unit}</small>
                      </strong>
                    </div>
                    <div className="scale">
                      <span>{s.range[0]}</span>
                      <span>{(s.range[0] + s.range[1]) / 2}</span>
                      <span>{s.range[1]}</span>
                    </div>
                  </div>
                ))}
              </div>
              <Plot series={g.series} vertical range={range} />
            </section>
          ))}
          <aside className="event-track">
            <div className="channel-head">
              <b>事件标记</b>
              <span className="en">EVENTS</span>
              <span className="muted micro">与曲线时间对齐</span>
            </div>
            <div className="event-track-body">
              {selectedWellEvents.slice(0, 3).map((event, index) => (
                <button
                  key={event[7]?.id || `${event[0]}-${event[3]}`}
                  style={{ top: `${Math.min(82, 28 + index * 25)}%` }}
                  className={`marker ${event[2] >= 2 ? "warning" : ""}`}
                  onClick={() => {
                    chooseEvent(event, true);
                  }}
                >
                  <span>{displayTime(event[0], false)}</span>
                  <Badge level={event[2]} />
                  <p>{event[3]} <ArrowRight size={13} /></p>
                </button>
              ))}
            </div>
          </aside>
        </div>
        {page === "history" && (
          <div className="playback">
            <Button small onClick={() => setPlay(!play)}>
              {play ? <Pause /> : <Play />}
            </Button>
            <span>2026-09-10</span>
            <input
              aria-label="回放位置"
              type="range"
              min="0"
              max="30"
              step="0.1"
              value={replayPos}
              onChange={(e) => setReplayPos(+e.target.value)}
            />
            <b>{tLabel(replayPos)}:00</b>
            <span className="muted">01:16:00</span>
          </div>
        )}
        {activeAlert && <div className="alarm-strip">
          <Warning size={20} weight="fill" />
          <b>L{activeAlert[2]} {activeAlert[2] >= 3 ? "高报警" : "预警"}</b>
          <span>{activeAlert[3]}</span>
          <strong>{activeAlert[4]}</strong>
          <span className="sep">{activeAlert[6]}</span>
          <button onClick={() => chooseEvent(activeAlert, true)}>
            查看事件 <ArrowRight size={16} />
          </button>
          <span className="spacer" />
          <span className="muted micro">数据时间 · {displayTime(currentTime)} CST</span>
        </div>}
      </>
    );
  }
  function Overview() {
    return (
      <div className="page overview">
        <Heading
          eyebrow="OPERATIONS OVERVIEW"
          title="多井作业总览"
          desc={`${overviewWells.filter((item) => item[6] ? runtime?.wellRuntimeStates?.[item[6].wellId]?.isRunning : true).length} 口井在线 · ${overviewPendingCount} 项预警待确认`}
        >
          <Button onClick={() => go("wells")}>
            <Plus size={15} />
            管理监测井
          </Button>
        </Heading>
        <div className="overview-ribbon">
          <span>
            <Broadcast size={17} />
            实时接入 {overviewWells.filter((item) => item[6] ? runtime?.wellRuntimeStates?.[item[6].wellId]?.isRunning : true).length} / {overviewWells.length}
          </span>
          {overviewAlert && <span>
            <Badge level={overviewAlert[2]} />
            {overviewAlert[1]} {overviewAlert[3]}
          </span>}
          {overviewAlert && <button onClick={() => chooseEvent(overviewAlert, true)}>
            进入事件 <ArrowRight size={15} />
          </button>}
          <span className="spacer" />
          <span className="muted">更新于 {displayTime(currentTime)}</span>
        </div>
        <div className="well-grid">
          {overviewWells.map((w, i) => (
            <section className="well-panel" key={w[0]}>
              <div className="well-title">
                <div>
                  <button
                    className="well-link"
                    onClick={() => {
                      setWell(w[6]?.wellId || w[0]);
                      if (w[6]?.wellId) runtime?.selectWell?.(w[6].wellId);
                      go("monitoring");
                    }}
                  >
                    {w[0]} <ArrowRight size={17} />
                  </button>
                  <p>{w[1]}</p>
                </div>
                <Badge level={w[4]} />
              </div>
              <div className="well-metrics">
                <span>
                  井深{" "}
                  <b>
                    {w[2].toLocaleString()} <small>m</small>
                  </b>
                </span>
                <span>
                  工况 <b>{w[3]}</b>
                </span>
                <span>
                  总池体积{" "}
                  <b>
                    {w[6]?.wellId === runtime?.selectedWellId && current.pitVolume != null ? finite(current.pitVolume).toFixed(1) : "--"}{" "}
                    <small>m³</small>
                  </b>
                </span>
              </div>
              <MiniLegend
                series={
                  w[6]?.wellId === runtime?.selectedWellId
                    ? groups[1].series
                    : [
                        {
                          ...groups[2].series[0],
                          v: 0,
                          base: 0,
                          points: [[0, 0], [0, 30]],
                        },
                      ]
                }
              />
              <div className="well-chart">
                <Plot
                  series={
                    w[6]?.wellId === runtime?.selectedWellId
                      ? groups[1].series
                      : [
                          {
                            ...groups[2].series[0],
                            v: 0,
                            base: 0,
                            points: [[0, 0], [0, 30]],
                          },
                        ]
                  }
                  event={i === 0}
                  compact
                />
              </div>
              <div className="well-bottom">
                <span className={i === 0 ? "amber" : "muted"}>
                  {(() => {
                    const alert = eventList.find((event) => event[7]?.wellId === w[6]?.wellId && event[5] !== "已结束");
                    return alert ? `${displayTime(alert[0], false)}  ${alert[3]} · ${alert[6]}` : "当前无活动报警";
                  })()}
                </span>
                <span className="muted">{w[5]}</span>
              </div>
            </section>
          ))}
          {!overviewWells.length && (
            <div className="empty overview-empty">
              <Broadcast size={30} />
              <span>尚未选择总览监测井</span>
              <Button onClick={() => go("wells")}>前往井档案选择</Button>
            </div>
          )}
        </div>
      </div>
    );
  }
  function Alarms() {
    const filtered = eventList.filter((e) =>
      alarmFilter === "观察队列"
        ? e[2] === 1
        : alarmFilter === "未确认"
          ? e[6] === "未确认"
          : alarmFilter === "已结束"
            ? e[5] === "已结束"
            : e[2] >= 2,
    );
    return (
      <div className="page">
        <Heading eyebrow="EVENT WORKSPACE" title="报警与事件">
          <Button onClick={exportData}>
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
        <div className="alarm-workspace">
          <div className="event-list">
            {filtered
              .filter((e) => (e[1] + e[3]).includes(query))
              .map((e) => (
                <button
                  className={`event-row ${selectedEvent === e ? "selected" : ""}`}
                  key={e[7]?.id || `${e[0]}-${e[1]}-${e[3]}`}
                  onClick={() => chooseEvent(e)}
                >
                  <div className="event-row-time">
                    {e[0]}
                    <small>
                      {e[7]?.date || ""}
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
                <CheckCircle size={32} />
                当前无待处理事件
              </div>
            )}
            <div className="list-note">
              L0 正常与 L1 观察不计入正式报警。算法级别与人工确认分别记录。
            </div>
          </div>
          {selectedEvent && <aside className="event-preview">
            <div className="eyebrow">SELECTED EVENT · {selectedEvent[1]}</div>
            <h2>{selectedEvent[3]}</h2>
            <p>
              <Badge level={selectedEvent[2]} />{" "}
              <span className="amber">{selectedEvent[6] === "未确认" ? "待人工确认" : selectedEvent[6]}</span>
            </p>
            <div className="preview-number">
              {selectedEvent[4]}
            </div>
            <p className="muted">后端事件检测结果</p>
            <div className="preview-chart">
              <Plot series={groups[1].series} />
            </div>
            <dl>
              <dt>首次触发</dt>
              <dd>{selectedEvent[0]} CST</dd>
              <dt>持续时间</dt>
              <dd>{selectedEvent[5] === "已结束" ? "事件已结束" : "持续监测中"}</dd>
              <dt>最新状态</dt>
              <dd>{selectedEvent[5]}</dd>
            </dl>
            <Button primary onClick={() => go("event")}>
              查看证据与处置 <ArrowRight size={16} />
            </Button>
          </aside>}
        </div>
      </div>
    );
  }
  function Event() {
    const event = selectedEvent || ["--:--:--", selectedWell?.wellName || "当前井", 0, "暂无活动事件", "", "已结束", "无需确认", null];
    const pitReference = runtime?.selectedWellView?.backendDetection?.baselineSnapshot?.channels?.find(
      (channel) => channel.channel === "total_pit_volume",
    )?.expectedSiValue;
    const lifecycle = (runtime?.lifecycleNodes || []).filter(
      (node) => !event[7]?.backendEventId || node.eventId === event[7].backendEventId,
    );
    return (
      <div className="page event-page">
        <button className="back" onClick={() => go("alarms")}>
          <ArrowLeft size={15} />
          报警与事件
        </button>
        <Heading eyebrow={`EVENT ${event[1]} · ${event[7]?.backendEventId || event[7]?.warningId || "--"}`} title={event[3]}>
          <Badge level={event[2]} />
          <span className="muted">{event[5]}</span>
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
          触发 {event[0]} <span>{event[5]}</span>
          <span>{runtimeOperation(runtime)} · 井深 {currentDepth ? currentDepth.toLocaleString() : "--"} m</span>
          <span>算法级别 L{event[2]}</span>
          <span>人工状态：{eventAcknowledged ? "已确认" : event[6]}</span>
        </div>
        <Tabs
          items={["概览", "证据与参数", "处置记录"]}
          value={tab}
          onChange={setTab}
        />
        {tab === "处置记录" ? (
          <div className="two-col">
            <section className="section">
              <h2>处置时间线</h2>
              <div className="log">
                <b>{event[0]}</b>
                <div>
                  系统触发 L{event[2]} 事件<p>{event[3]}</p>
                </div>
              </div>
              {eventAcknowledged && (
                <div className="log">
                  <b>{displayTime(currentTime)}</b>
                  <div>
                    值班工程师 · 已确认知悉<p>事件仍为活动中，继续监测。</p>
                  </div>
                </div>
              )}
              {notes.map((n, i) => (
                <div className="log" key={i}>
                  <b>{displayTime(currentTime)}</b>
                  <div>
                    值班工程师<p>{n}</p>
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
                    setToast("处置记录已添加到当前工作区");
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
                <span className="muted">最近 30 分钟 · 虚线为触发时刻</span>
              </div>
              <div className="evidence-plot">
                <MiniLegend series={groups[1].series} />
                <Plot series={groups[1].series} />
              </div>
              <div className="evidence-plot">
                <MiniLegend series={groups[0].series} />
                <Plot series={groups[0].series} />
              </div>
              {tab === "证据与参数" && (
                <div className="inline-note">
                  出口数据为代理开度（%），与入口流量（L/s）分别使用独立量程；不计算物理流量差。
                </div>
              )}
            </section>
            <aside className="evidence-side">
              <div className="eyebrow">EVIDENCE SUMMARY</div>
              <h2>变化从哪里开始</h2>
              <div className="evidence-kpi">
                <span>总池体积</span>
                <strong>
                  {current.pitVolume == null ? "—" : finite(current.pitVolume).toFixed(1)} <small>m³</small>
                </strong>
                <p className="amber">
                  {current.pitGain == null ? event[4] : `较参考值 ${finite(current.pitGain) >= 0 ? "+" : ""}${finite(current.pitGain).toFixed(1)} m³`}
                </p>
              </div>
              <dl>
                <dt>事件前参考值</dt>
                <dd>{pitReference == null ? "—" : `${finite(pitReference).toFixed(1)} m³`}</dd>
                <dt>{current.outletSemantic === "ValveOpeningProxy" ? "出口代理" : "出口流量"}</dt>
                <dd>{current.flowOut == null ? "—" : `${finite(current.flowOut).toFixed(1)} ${current.outletUnit || "%"}`}</dd>
                <dt>入口流量</dt>
                <dd>{current.flowIn == null ? "—" : `${finite(current.flowIn).toFixed(1)} L/s`}</dd>
                <dt>数据连续性</dt>
                <dd>完整</dd>
              </dl>
              <h3>证据演进</h3>
              <div className="timeline">
                {lifecycle.slice(-4).map((node) => (
                  <p key={`${node.eventId}-${node.timestamp}-${node.publicLevel}`} className={node.publicLevel >= 2 ? "amber" : ""}>
                    <b>{displayTime(node.timestamp, false)}</b>
                    {node.eventName || node.reason || `进入 L${node.publicLevel}`}
                  </p>
                ))}
                {!lifecycle.length && (
                  <p><b>{event[0]}</b>{event[3]}</p>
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
            ["outlet_flow", "出口代理", 42.5, 38.1, 128, true, false],
            ["total_pit_volume", "总池体积", 102.1, 98, 128, true, false],
            ["drilling_load", "钻压", 229, 207, 86, true, false],
            ["rotary_speed", "转速", 165, 155, 122, true, false],
            ["torque", "扭矩", 6.1, null, 0, false, true],
          ].map(([channel, label, currentSiValue, expectedSiValue, supportingSampleCount, ready, frozen]) => ({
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
          })),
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
    return (
      <div className="page">
        <Heading
          eyebrow="REFERENCE & QUALITY"
          title="工况参考基线"
          desc={`${selectedWell?.wellName || selectedWell?.wellId || "当前井"} · ${runtimeOperation(runtime)} · 参考值与实时趋势对照`}
        >
          <Button onClick={() => setModal("reset")}>
            <ArrowCounterClockwise size={16} />
            重置参考
          </Button>
        </Heading>
        <Stats
          items={[
            ["当前状态", baseline?.ready ? "已就绪" : baseline?.warmup ? "积累中" : "未就绪", ""],
            ["有效参考通道", `${baseline?.readyChannelCount || 0} / ${baseline?.channelCount || 0}`, ""],
            ["有效样本", sampleCount.toString(), "个"],
            ["隔离通道", String(baseline?.frozenChannelCount || 0), "个"],
          ]}
        />
        <div className="two-col wide-left">
          <section className="section">
            <div className="evidence-title">
              <h2>压力参考窗口 · 当前后端参考</h2>
              <span className="muted">最近 30 分钟</span>
            </div>
            <MiniLegend series={groups[2].series.slice(0, 1)} />
            <div className="baseline-chart">
              <Plot
                series={[{ ...groups[2].series[0], range: [18, 26] }]}
                event={false}
                reference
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
                {baselineChannels.map((channel) => ([
                  channel.label || channel.channel,
                  baselineValue(channel.channel, channel.currentSiValue, current.outletUnit),
                  baselineValue(channel.channel, channel.expectedSiValue, current.outletUnit),
                  `${Math.max(finite(channel.supportingSampleCount), finite(channel.activeSampleCount), finite(channel.candidateSampleCount))} · ${baselineState(channel)}`,
                ])).map((r) => (
                  <tr key={r[0]}>
                    {r.map((c, i) => (
                      <td key={i} className={c.includes("隔离") ? "amber" : ""}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
                {runtime && !baselineChannels.length && (
                  <tr><td colSpan={4} className="muted">后端尚未形成参考基线</td></tr>
                )}
              </tbody>
            </table>
          </section>
          <aside className="section">
            <h2>参考如何更新</h2>
            <dl>
              <dt>参考来源</dt>
              <dd>{baseline?.source || "后端参考库"}</dd>
              <dt>工况</dt>
              <dd>{runtimeOperation(runtime)}</dd>
              <dt>最小样本</dt>
              <dd>{baseline?.minimumReferenceSamples || 0} 个</dd>
              <dt>最短积累时间</dt>
              <dd>{baseline?.minimumReferenceExposureSeconds ? `${Math.round(baseline.minimumReferenceExposureSeconds / 60)} min` : "—"}</dd>
              <dt>最近更新时间</dt>
              <dd>{displayTime(baseline?.lastUpdatedAt)}</dd>
            </dl>
            <div className="inline-note">
              异常片段暂停写入参考库，恢复稳定后继续更新。
            </div>
            <h3>数据质量</h3>
            <div className="quality">
              <CheckCircle />{baseline?.readyChannelCount || 0} 个通道可用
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
          <span className="muted">{wells.length} 口井 · {runtime?.monitoredWellIds?.length || 0} 口已加入总览</span>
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
                <tr key={w[0]}>
                  <td>
                    <b>{w[0]}</b>
                    <small>{w[1]}</small>
                  </td>
                  <td>
                    {w[2].toLocaleString()} <span className="muted">m</span>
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
                    <span className="online">●</span> rt_00000{i + 1}
                    <small>数据连续 · {w[5]}</small>
                  </td>
                  <td>
                    <Badge level={w[4]} />
                  </td>
                  <td>
                    <label className="overview-check">
                      <input
                        type="checkbox"
                        checked={runtime?.monitoredWellIds?.includes(w[6]?.wellId) || false}
                        onChange={() => runtime?.toggleMonitoredWell?.(w[6]?.wellId)}
                      />
                      <span>{runtime?.monitoredWellIds?.includes(w[6]?.wellId) ? "已展示" : "未展示"}</span>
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
                      工程资料 <ArrowRight size={15} />
                    </Button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        <div className="directory-bottom">
          <div>
            <h2>从工程背景理解曲线</h2>
            <p>关联井身、地层与钻具组合，在同一工作空间查看。</p>
            <Button onClick={() => go("engineering")}>
              打开 J001 工程资料 <ArrowRight size={16} />
            </Button>
          </div>
          <dl>
            <dt>井身结构</dt>
            <dd>套管 / 裸眼段</dd>
            <dt>测斜轨迹</dt>
            <dd>井深 / 井斜 / 方位</dd>
            <dt>BHA</dt>
            <dd>组件 / 尺寸 / 深度区间</dd>
          </dl>
        </div>
      </div>
    );
  }
  function Engineering() {
    const selected = ["井身结构", "测斜轨迹", "BHA 组合", "数据关联"].includes(
      tab,
    )
      ? tab
      : "井身结构";
    const profile = runtime?.wellboreProfile;
    const engineeringRows =
      selected === "测斜轨迹"
        ? (profile?.trajectory || []).map((row) => [
            finite(row.measuredDepthM).toLocaleString(),
            row.inclinationDeg == null ? "—" : finite(row.inclinationDeg).toFixed(2),
            row.azimuthDeg == null ? "—" : finite(row.azimuthDeg).toFixed(2),
          ])
        : selected === "BHA 组合"
          ? (profile?.bhaComponents || []).map((row) => [
              row.componentName || "—",
              row.lengthM == null ? "—" : finite(row.lengthM).toFixed(2),
              row.outerDiameterMm == null ? "—" : finite(row.outerDiameterMm).toFixed(1),
            ])
          : (profile?.sections || []).map((row) => [
              row.casingName || row.wellboreName || "—",
              row.bottomDepthM == null ? "—" : finite(row.bottomDepthM).toLocaleString(),
              row.holeSizeMm == null ? "—" : finite(row.holeSizeMm).toFixed(1),
            ]);
    const engineeringDepth = finite(
      profile?.registeredDepthMax ?? currentDepth,
      0,
    );
    return (
      <div className="page">
        <button className="back" onClick={() => go("wells")}>
          <ArrowLeft size={15} />
          井档案
        </button>
        <Heading eyebrow="WELL ENGINEERING" title={`${well} · 工程资料`}>
          <Button onClick={() => setModal("engineering")}>
            <PencilSimple size={16} />
            编辑资料
          </Button>
          <Button onClick={exportData}>
            <DownloadSimple size={16} />
            导出
          </Button>
        </Heading>
        <Tabs
          items={["井身结构", "测斜轨迹", "BHA 组合", "数据关联"]}
          value={selected}
          onChange={setTab}
        />
        <div className="engineering-grid">
          <section className="engineering-figure">
            <div className="evidence-title">
              <h2>
                {selected === "测斜轨迹"
                  ? "末段测斜 · 井斜与方位"
                  : "井筒工程剖面"}
              </h2>
              <span className="muted">示意 · 非等比例</span>
            </div>
            {selected === "测斜轨迹" ? (
              <Trajectory items={runtime ? profile?.trajectory || [] : undefined} />
            ) : (
              <img
                src={wellboreIllustration}
                alt="井筒结构示意，非等比例"
              />
            )}
            <div className="figure-footer">
              <span>
                井深 <b>{engineeringDepth ? engineeringDepth.toLocaleString() : "—"} m</b>
              </span>
              <span>
                钻头位置 <b>{current.bitDepth == null ? "—" : finite(current.bitDepth).toLocaleString()} m</b>
              </span>
            </div>
          </section>
          <section className="section">
            <h2>{selected}</h2>
            {selected === "数据关联" ? (
              <>
                <FormRow title="实时数据表">
                  <input readOnly value={selectedWell?.realtimeTableName || "未关联"} />
                </FormRow>
                <FormRow title="出口数据口径">
                  <select>
                    <option>代理开度 · %</option>
                    <option>实测流量 · L/s</option>
                  </select>
                </FormRow>
                <Button
                  primary
                  onClick={() => setToast("数据关联已保存")}
                >
                  保存关联
                </Button>
              </>
            ) : (
              <table>
                <thead>
                  <tr>
                    {(selected === "测斜轨迹"
                      ? ["测深 m", "井斜 °", "方位 °"]
                      : selected === "BHA 组合"
                        ? ["组件", "长度 m", "外径 mm"]
                        : ["井段", "底深 m", "尺寸 mm"]
                    ).map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(runtime
                    ? engineeringRows
                    : selected === "测斜轨迹"
                      ? [
                        ["2,600", "18.6", "112.4"],
                        ["2,650", "19.2", "113.1"],
                        ["2,700", "20.1", "113.8"],
                        ["2,750", "20.6", "114.2"],
                        ["2,814", "21.0", "114.7"],
                      ]
                    : selected === "BHA 组合"
                      ? [
                          ["PDC 钻头", "0.35", "215.9"],
                          ["螺杆钻具", "8.40", "172.0"],
                          ["无磁钻铤", "9.20", "165.1"],
                          ["MWD", "7.10", "165.1"],
                          ["加重钻杆", "90.00", "127.0"],
                        ]
                      : [
                          ["导管", "50", "508.0"],
                          ["表层套管", "500", "339.7"],
                          ["技术套管", "2,200", "244.5"],
                          ["当前裸眼", "2,814", "215.9"],
                        ]
                  ).map((r, i) => (
                    <tr key={i}>
                      {r.map((x, j) => (
                        <td key={j}>{x}</td>
                      ))}
                    </tr>
                  ))}
                  {runtime && !engineeringRows.length && (
                    <tr>
                      <td colSpan={3} className="muted">当前井暂无此类工程资料</td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            <div className="inline-note">
              资料版本 03 · 2026-09-09 16:40 更新
              <br />
              工程图用于结构对照，不表示实时侵入位置。
            </div>
            <Button onClick={() => go("wellbore")}>
              查看井筒状态 <ArrowRight size={16} />
            </Button>
          </section>
        </div>
      </div>
    );
  }
  function Wellbore() {
    const event = activeAlert || selectedEvent;
    const bitDepth = current.bitDepth == null
      ? runtime?.selectedWellView?.latestBitDepth
      : current.bitDepth;
    return (
      <div className="page">
        <Heading
          eyebrow="WELLBORE CONTEXT"
          title="井筒状态"
          desc={`${selectedWell?.wellName || selectedWell?.wellId || "当前井"} · ${runtimeOperation(runtime)} · 数据时间 ${displayTime(currentTime)} CST`}
        >
          <Button onClick={() => go("monitoring")}>
            返回主监测 <ArrowRight size={16} />
          </Button>
        </Heading>
        <div className="wellbore-layout">
          <section className="engineering-figure">
            <div className="evidence-title">
              <h2>结构与钻头位置</h2>
              <span className="muted">工程示意</span>
            </div>
            <img src={wellboreIllustration} alt="井筒结构示意图" />
            <p className="figure-note">
              状态由地面监测信号推断，图中未标注实时侵入位置。
            </p>
          </section>
          <section className="section">
            <Badge level={event?.[2] || 0} />
            <h2>{event?.[3] || "当前无活动报警"}</h2>
            <Stats
              items={[
                ["井深", currentDepth ? currentDepth.toLocaleString() : "—", "m"],
                ["钻头位置", bitDepth == null ? "—" : finite(bitDepth).toLocaleString(), "m"],
              ]}
            />
            <MiniLegend series={groups[1].series} />
            <div className="wellbore-chart">
              <Plot series={groups[1].series} />
            </div>
            <dl>
              <dt>总池体积</dt>
              <dd>{current.pitVolume == null ? "—" : `${finite(current.pitVolume).toFixed(1)} m³`}</dd>
              <dt>立管压力</dt>
              <dd>{current.spp == null ? "—" : `${finite(current.spp).toFixed(2)} MPa`}</dd>
              <dt>{current.outletSemantic === "ValveOpeningProxy" ? "出口代理" : "出口流量"}</dt>
              <dd>{current.flowOut == null ? "—" : `${finite(current.flowOut).toFixed(1)} ${current.outletUnit || "%"}`}</dd>
            </dl>
            <Button primary disabled={!event} onClick={() => go("event")}>
              查看关联事件 <ArrowRight size={16} />
            </Button>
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
    const next = groups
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
    go("monitoring");
  }
  function Display() {
    return (
      <div className="page">
        <Heading
          eyebrow="MONITORING PREFERENCES"
          title="监测显示设置"
          desc="J001 · 仅调整显示，不修改报警算法判定阈值。"
        >
          <Button onClick={() => go("monitoring")}>取消</Button>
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
                      <span style={{ color: s.color }}>{s.name}</span>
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
            <FormRow title="最新数据在下方">
              <Toggle />
            </FormRow>
            <FormRow title="显示事件标记">
              <Toggle />
            </FormRow>
            <FormRow title="细网格">
              <Toggle />
            </FormRow>
            <FormRow title="时间游标联动">
              <Toggle />
            </FormRow>
            <h3>参考线</h3>
            <label className="field-label">
              池体积显示参考值（m³）
              <input defaultValue="98.0" />
            </label>
            <div className="inline-note">
              参考线用于视觉对照。数据缺失显示断线，并保留最后有效时间。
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
                  defaultValue={runtime?.realtimeEndpoint || ""}
                  onBlur={(event) => runtime?.updateRealtimeEndpoint?.(event.target.value)}
                />
              </FormRow>
              <FormRow title="连接状态" desc="最近测试 01:15:58">
                <span className="online">{runtime?.dataSourceState?.status === "connected" ? "连接正常" : runtime?.dataSourceState?.message || "等待连接"}</span>
                <Button
                  onClick={() => setToast(runtime?.dataSourceState?.status === "connected" ? "实时数据服务连接正常" : "实时数据服务当前未连接")}
                >
                  测试连接
                </Button>
              </FormRow>
              <FormRow
                title="出口数据口径"
                desc="默认解释方式，可由单井关联覆盖"
              >
                <select
                  defaultValue={
                    current.outletSemantic === "ValveOpeningProxy"
                      ? "ValveOpeningProxy"
                      : "TrueVolumetricFlow"
                  }
                  onChange={async (event) => {
                    try {
                      await runtime?.saveOutletSignalSemantic?.(event.target.value);
                      setToast("出口数据口径已保存");
                    } catch (error) {
                      setToast(error instanceof Error ? error.message : "出口数据口径保存失败");
                    }
                  }}
                >
                  <option value="ValveOpeningProxy">代理开度 · %</option>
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
                <b>{runtime?.user?.displayName || runtime?.user?.username || "当前账户"}</b>
              </FormRow>
              <FormRow title="当前密码">
                <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="输入当前密码" />
              </FormRow>
              <FormRow title="新密码">
                <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="输入新密码" />
              </FormRow>
              <FormRow title="确认新密码">
                <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="再次输入新密码" />
              </FormRow>
              <Button onClick={async () => { await runtime?.logout?.(); location.assign("/login"); }}>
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
  function Login() {
    return (
      <div className="login">
        <div className="login-brand">
          <b>
            WCS<span>井控监测</span>
          </b>
          <h1>
            让趋势始终
            <br />
            处于视线中心。
          </h1>
          <p>WELL CONTROL MONITORING SYSTEM</p>
          <div className="login-trend">
            <Plot series={groups[1].series} event={false} />
          </div>
          <span className="muted">作业监测 / 事件追踪 / 工程资料</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go("monitoring");
          }}
        >
          <div className="eyebrow">OPERATOR ACCESS</div>
          <h2>登录工作站</h2>
          <p className="muted">连接到井控监测工作空间</p>
          <label className="field-label">
            账户
            <input required defaultValue="值班工程师" autoComplete="username" />
          </label>
          <label className="field-label">
            密码
            <input
              required
              type="password"
              defaultValue="demo1234"
              autoComplete="current-password"
            />
          </label>
          <Button primary type="submit">
            进入监测 <ArrowRight size={17} />
          </Button>
          <p className="muted micro">使用系统账户访问实时数据服务</p>
        </form>
      </div>
    );
  }
  return (
    <div className={`app ${isMonitor ? "monitor-app" : ""}`}>
      {page !== "login" && (
        <header>
          <button className="brand" onClick={() => go("overview")}>
            WCS<span>井控</span>
          </button>
          <div className="vr" />
          <select
            aria-label="当前井"
            className="well-select"
            value={well}
            onChange={(e) => {
              setWell(e.target.value);
              runtime?.selectWell?.(e.target.value);
              setToast("已切换监测井");
            }}
          >
            {wells.map((w) => (
              <option key={w[6]?.wellId || w[0]} value={w[6]?.wellId || w[0]}>{w[0]}</option>
            ))}
          </select>
          <span className="drilling">{runtimeOperation(runtime)}</span>
          <span className="header-depth">
            井深 <b>{currentDepth ? currentDepth.toLocaleString() : "--"}</b> m
          </span>
          <span className="live">
            <span />
            {page === "history" ? "历史数据" : selectedRuntimeState?.isRunning ? `数据更新 ${displayTime(currentTime)}` : "数据接入暂停"}
          </span>
          <nav>
            {["overview", "monitoring", "alarms", "history"].map((p) => (
              <button
                key={p}
                className={navActive === p ? "active" : ""}
                onClick={() => go(p)}
              >
                {pageNames[p]}
                {p === "alarms" && pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}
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
                    "display",
                    "settings",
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
                  {[
                    "wells",
                    "baseline",
                    "wellbore",
                    "display",
                    "settings",
                    "research",
                  ].map((p) => (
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
            className="user-button"
            aria-label="系统设置"
            onClick={() => go("settings")}
          >
            <GearSix size={19} />
          </button>
        </header>
      )}
      {page === "login"
        ? Login()
        : isMonitor
          ? Monitor()
          : page === "overview"
            ? Overview()
            : page === "alarms"
              ? Alarms()
              : page === "event"
                ? Event()
                : page === "baseline"
                  ? Baseline()
                  : page === "wells"
                    ? Wells()
                    : page === "engineering"
                      ? Engineering()
                      : page === "wellbore"
                        ? Wellbore()
                        : page === "display"
                          ? Display()
                          : page === "settings"
                            ? Settings()
                            : page === "research"
                              ? Research()
                              : Overview()}
      {!isMonitor && (
        <footer>
          <span>WCS / 井控监测系统</span>
          <span>{selectedWell?.wellName || selectedWell?.wellId || "井控作业工作区"}</span>
          <span>{displayTime(currentTime)} CST</span>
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
                  ? "当前工况参考将重新积累，报警判定会继续使用后端算法状态。"
                  : "填写内容后保存到当前工作区。"}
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
                      const warningId = selectedEvent?.[7]?.warningId;

                      if (!warningId) throw new Error("当前事件缺少可确认的告警编号");
                      await runtime?.acknowledgeWarningEvent?.(
                        warningId,
                        note,
                        modal === "false" ? "false-positive" : "acknowledge",
                      );
                      setAcknowledgedEventIds((currentIds) => {
                        const nextIds = new Set(currentIds);
                        nextIds.add(warningId || "design");
                        return nextIds;
                      });
                      if (note) setNotes([...notes, note]);
                    } else if (modal === "reset") {
                      runtime?.handleReset?.();
                    }
                    setModal(null);
                    setNote("");
                    setToast("操作已保存");
                  } catch (error) {
                    setToast(error instanceof Error ? error.message : "操作保存失败");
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
