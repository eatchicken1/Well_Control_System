import { themeChart } from "./theme";
import React, { useState, useEffect, useRef } from "react";
import * as echarts from "echarts";
import {
  Clock,
  Play,
  Pause,
  Waveform,
  Cylinder,
  ArrowRight,
  ArrowLeft,
  ArrowUp,
  MagnifyingGlass,
  X,
  SlidersHorizontal,
  CheckCircle,
  FlowArrow,
  Drop,
} from "@phosphor-icons/react";
import { liveWells } from "./wellData";
import "./hydraulic.css";
import mudPumpAsset from "../public/hydraulic/mud-pump-transparent.png";
import casingAsset from "../public/casing-realistic.png";
import shaleShakerAsset from "../public/hydraulic/shale-shaker.png";

function PipeConnections({ stopped }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = echarts.init(ref.current, null, { renderer: "svg" });
    const draw = () => {
      const width = ref.current.clientWidth;
      const station = ref.current.parentElement;
      const bounds = station.getBoundingClientRect();
      const anchors = [
        ".tank-station",
        ".pump-station",
        ".pressure-station",
        ".return-station",
      ].map((s) => {
        const box = station.querySelector(s).getBoundingClientRect();
        return {
          left: ((box.left - bounds.left) / width) * 100,
          right: ((box.right - bounds.left) / width) * 100,
        };
      });
      // 箭头紧贴循环线：短段 + 线端箭头，线宽与循环线一致，不再加粗。
      const arrows = anchors.slice(0, -1).map((a, i) => {
        const x = (a.right + anchors[i + 1].left) / 2;
        return [
          [x - 1.4, 50],
          [x + 0.6, 50],
        ];
      });
      const paths = [
        [
          [4, 50],
          [97, 50],
          [97, 84],
          [4, 84],
          [4, 52],
        ],
        ...arrows,
        [
          [57, 84],
          [54.6, 84],
        ],
        [
          [4, 64],
          [4, 58.6],
        ],
      ];
      const pipeOption = themeChart({
          animation: false,
          grid: { left: 0, right: 0, top: 0, bottom: 0 },
          xAxis: { min: 0, max: 100, show: false },
          yAxis: { min: 0, max: 100, inverse: true, show: false },
          series: paths.map((coords, i) => ({
            type: "lines",
            coordinateSystem: "cartesian2d",
            polyline: i === 0,
            data: [{ coords }],
            silent: true,
            symbol: i === 0 ? "none" : ["none", "arrow"],
            symbolSize: 5,
            lineStyle: {
              color: stopped ? "#93a0ae" : i === 0 ? "#8294aa" : "#4f79b6",
              width: 1.05,
              opacity: 1,
            },
            z: i === 0 ? 0 : 2,
          })),
        });
      try {
        c.setOption(pipeOption, { notMerge: true });
      } catch (error) {
        console.error("循环示意渲染失败：", error);
      }
    };
    draw();
    const observer = new ResizeObserver(() => {
      c.resize();
      draw();
    });
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      c.dispose();
    };
  }, [stopped]);
  return <div ref={ref} className="pipe-connections" aria-hidden="true" />;
}
function formatDepth(value) {
  if (value == null || value === "") return "—";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric).toLocaleString("zh-CN") : "—";
}
function Reading({ label, value, unit, attention = false }) {
  return (
    <div className={"hydro-reading" + (attention ? " attention" : "")}>
      <span>{label}</span>
      <strong>
        {value == null ? "—" : Number(value).toFixed(1)}
        <small>{unit}</small>
      </strong>
    </div>
  );
}
const processLabels = ["循环池", "泵入", "井内循环", "退出"];

function Circuit({ well: w }) {
  const stopped = /停泵/.test(w.operation);
  return (
    <div
      className={"circuit " + (stopped ? "stopped" : "")}
      aria-label={w.id + " 循环参数"}
    >
      <PipeConnections stopped={stopped} />
      <div className="process-station tank-station">
        <Cylinder
          className="tank-icon"
          weight="duotone"
          size={52}
          aria-label="循环池"
        />
        <div className="station-data">
          <Reading
            label="总池体积"
            value={w.pit}
            unit="m³"
            attention={w.level >= 2}
          />
          <div className={"pit-delta " + (w.level >= 2 ? "amber" : "")}>
            <span>
              {w.delta > 0 ? <ArrowUp size={13} /> : null}
              {w.delta > 0 ? "+" : ""}
              {w.delta == null || !Number.isFinite(Number(w.delta)) ? "—" : Number(w.delta).toFixed(1)} m³
            </span>
            <small> / 30 分钟</small>
          </div>
        </div>
      </div>
      <div className="process-station pump-station">
        <img
          className="pump-asset"
          src={mudPumpAsset}
          alt="泥浆泵"
        />
        <Reading label="入口流量" value={w.inlet} unit="L/s" />
        {stopped && <span className="stopped-label">停泵工况</span>}
      </div>
      <div className="process-station pressure-station">
        <div className="well-asset-frame">
          <img src={casingAsset} alt="井内循环结构示意" />
        </div>
        <div className="station-data">
          <Reading
            label="立管压力"
            value={w.pressure}
            unit="MPa"
            attention={w.level === 1}
          />
          <Reading label="套管压力" value={w.casing} unit="MPa" />
        </div>
      </div>
      <div className="process-station return-station">
        <div className="return-readings">
          <Reading label="出口流量" value={w.outlet} unit={w.outletUnit ?? "%"} />
          <Reading label="全烃" value={w.gas} unit="%" />
        </div>
        <div className="return-instruments" aria-hidden="true">
          <FlowArrow size={24} />
          <Drop size={20} />
        </div>
        <div className="shaker">
          <img src={shaleShakerAsset} alt="固控设备" />
          <span>固控后回池</span>
        </div>
      </div>
    </div>
  );
}
export default function HydraulicOverview({
  wells = liveWells,
  ack,
  onMonitor,
  onReplay,
  onEvent,
  onManage,
  enabled,
  onToggle,
  stamp,
}) {
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [page, setPage] = useState(0),
    [size, setSize] = useState(4);
  const filtered = wells.filter(
    (w) =>
      (w.id + w.region).toLowerCase().includes(search.trim().toLowerCase()) &&
      (filter === "all" ||
        (filter === "alarm" && w.level >= 2) ||
        (filter === "observe" && w.level === 1)),
  );
  const count = Math.max(1, Math.ceil(filtered.length / size));
  useEffect(() => setPage(0), [search, filter, size]);
  const visible = filtered.slice(page * size, (page + 1) * size);
  const singleWell = visible.length === 1;
  const showFilters = wells.length > 1 || search || filter !== "all";
  return (
    <main className={"hydraulic-overview" + (singleWell ? " single-well" : "")}>
      <div className="hydraulic-toolbar">
        <div className="overview-heading">
          <h1>循环监测总览</h1>
          <span>{wells.length === 1 ? "当前监测 1 口井" : "各井独立循环 · 实时监测"}</span>
        </div>
        {showFilters && <>
        <div className="hydraulic-filters" aria-label="井状态筛选">
          <button
            className={filter === "all" ? "selected" : ""}
            onClick={() => setFilter("all")}
          >
            全部 <b>{wells.length}</b>
          </button>
          <button
            className={filter === "alarm" ? "selected" : ""}
            onClick={() => setFilter("alarm")}
          >
            预警{" "}
            <b className="amber">
              {wells.filter((w) => w.level >= 2).length}
            </b>
          </button>
          <button
            className={filter === "observe" ? "selected" : ""}
            onClick={() => setFilter("observe")}
          >
            观察 <b>{wells.filter((w) => w.level === 1).length}</b>
          </button>
        </div>
        <label className="hydraulic-search">
          <MagnifyingGlass size={16} />
          <input
            aria-label="搜索监测井"
            placeholder="搜索井名、区域"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button aria-label="清除搜索" onClick={() => setSearch("")}>
              <X size={13} />
            </button>
          )}
        </label>
        </>}
        <button className="manage-wells" onClick={onManage}>
          <SlidersHorizontal size={16} />
          管理监测井
        </button>
      </div>
      <div className="hydraulic-scroll">
        {!singleWell && <div className="hydraulic-columns">
          <span>井 / 工况</span>
          <div>
            {processLabels.map((label, i) => (
              <span key={label}>
                <small>0{i + 1}</small>
                {label}
              </span>
            ))}
          </div>
          <span>状态与操作</span>
        </div>}
        <div className="hydraulic-rows">
          {visible.map((w) => (
            <section
              className={
                "hydraulic-row level-" +
                w.level +
                (!enabled[w.wellId || w.id] ? " monitoring-paused" : "")
              }
              key={w.id}
            >
              <div className="hydraulic-well">
                <div className="hydraulic-well-title">
                  {singleWell && <small className="single-well-eyebrow">当前监测井</small>}
                  <h2>{w.id}</h2>
                </div>
                <div className="well-operation">
                  <span className={"badge l" + w.level}>
                    {w.level == null ? "等待数据" : ["L0 正常", "L1 观察", "L2 预警", "L3 高预警", "L4 确认"][
                      Math.min(w.level, 4)
                    ]}
                  </span>
                  <b>{w.operation}</b>
                </div>
                <span className="well-region">{w.region}</span>
                <dl>
                  <dt>井深</dt>
                  <dd>
                    {formatDepth(w.depth)} <small>m</small>
                  </dd>
                  <dt>钻头</dt>
                  <dd>
                    {formatDepth(w.bit)} <small>m</small>
                  </dd>
                </dl>
              </div>
              {singleWell ? (
                <div className="single-circuit-panel">
                  <div className="single-circuit-heading">
                    <h3>循环流程</h3>
                    <span>{enabled[w.wellId || w.id] ? (w.hasSample === false ? "监测中 · 等待首点" : "实时循环参数") : (w.hasSample === false ? (w.hasStarted ? "已暂停 · 暂无末值" : "未启动 · 等待数据") : "监测已暂停 · 保留末值")}</span>
                  </div>
                  <div className="single-circuit-columns" aria-hidden="true">
                    {processLabels.map((label, i) => <span key={label}><small>0{i + 1}</small>{label}</span>)}
                  </div>
                  <Circuit well={w} />
                </div>
              ) : <Circuit well={w} />}
              <div className={"hydraulic-event event-level-" + w.level}>
                {singleWell && <h3 className="single-event-heading">状态与操作</h3>}
                <div className="event-summary">
                  <span className={"event-level-label l" + w.level}>
                    {w.hasKnownIncident ? "存在活动事件" : w.level == null ? "等待数据" : ["状态正常", "趋势观察", "需要处置"][Math.min(w.level, 2)]}
                  </span>
                  <strong className={w.level >= 2 ? "amber" : ""}>
                    {w.reason}
                  </strong>
                  <p className={w.level >= 2 ? "amber" : "muted"}>
                    {w.alertNote
                      ? w.alertNote
                      : w.level >= 2
                        ? (ack ? "已确认" : "未确认") + " · 01:10 触发"
                        : w.level === 1
                          ? "观察中 · 01:06 起"
                          : w.operation === "停泵"
                            ? "停泵工况"
                            : "持续监测"}
                  </p>
                </div>
                {(w.level >= 2 || w.hasKnownIncident) && (
                  <button
                    className="primary overview-event-action"
                    onClick={() => onEvent(w.wellId || w.id)}
                  >
                    进入事件处置 <ArrowRight size={14} />
                  </button>
                )}
                <div className="well-entry-actions">
                  <button
                    onClick={() => onMonitor(w.wellId || w.id)}
                    aria-label={w.id + " 实时监测"}
                  >
                    <Waveform size={14} />
                    <span>实时监测</span>
                    <ArrowRight size={12} />
                  </button>
                  <button
                    onClick={() => onReplay(w.wellId || w.id)}
                    aria-label={w.id + " 历史回放"}
                  >
                    <Clock size={14} />
                    <span>历史回放</span>
                    <ArrowRight size={12} />
                  </button>
                </div>
                <div className="event-footer">
                  <span
                    className={
                      enabled[w.wellId || w.id] ? "monitor-running" : "monitor-paused"
                    }
                  >
                    {enabled[w.wellId || w.id] ? (w.hasSample === false ? "等待首点" : "监测中") : (w.hasSample === false && !w.hasStarted ? "未启动" : "已暂停")}
                  </span>
                  <small title={w.backendState || ""}>
                    {w.backendState || (enabled[w.wellId || w.id] ? w.updated : w.hasSample === false ? "等待数据" : "保留末值")}
                  </small>
                  <button
                    onClick={() => onToggle(w.wellId || w.id)}
                    aria-label={
                      w.id + (enabled[w.wellId || w.id] ? " 暂停监测" : " 开始监测")
                    }
                  >
                    {enabled[w.wellId || w.id] ? <Pause size={12} /> : <Play size={12} />}{" "}
                    {enabled[w.wellId || w.id] ? "暂停" : "开始"}
                  </button>
                </div>
              </div>
            </section>
          ))}
          {!visible.length && (
            <div className="hydraulic-empty">
              <MagnifyingGlass size={28} />
              <h2>没有匹配的监测井</h2>
              <p>调整井名或状态筛选后重试。</p>
              <button
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
              >
                显示全部监测井
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="hydraulic-status">
        <span>
          <CheckCircle size={15} weight="fill" />
          已展示 {wells.length} 口井
          <span className="muted">
            {" "}
            · 监测中 {wells.filter((w) => enabled[w.wellId || w.id]).length} /{" "}
            {wells.length}
          </span>
        </span>
        {wells.length > 1 && <div className="hydraulic-pagination">
          <span>
            显示 {filtered.length ? page * size + 1 : 0}–
            {Math.min((page + 1) * size, filtered.length)} / {filtered.length}{" "}
            口
          </span>
          <select
            aria-label="每页监测井数"
            value={size}
            onChange={(e) => setSize(+e.target.value)}
          >
            <option value={4}>4 口 / 页</option>
            <option value={8}>8 口 / 页</option>
          </select>
          <button
            aria-label="上一页监测井"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            <ArrowLeft size={13} />
          </button>
          <button
            aria-label="下一页监测井"
            disabled={page >= count - 1}
            onClick={() => setPage((p) => p + 1)}
          >
            <ArrowRight size={13} />
          </button>
        </div>}
        <small>{stamp && !stamp.includes("--") ? stamp : "等待数据接入"}</small>
      </div>
    </main>
  );
}
