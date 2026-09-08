// src/app/lib/monitoringEventStream.test.ts
import assert from "node:assert/strict";
import test from "node:test";

// src/app/lib/operatorEventPresentation.ts
var UNSPECIFIED_SENSOR_PARAMETER = "\u7ACB\u538B\u3001\u51FA\u53E3\u6D41\u91CF\u6216\u603B\u6C60\u4F53\u79EF\u6D4B\u91CF\u5F02\u5E38";
var SIGNAL_LABELS = [
  ["PitIncreaseResidual", "\u603B\u6C60\u4F53\u79EF\u6301\u7EED\u589E\u52A0"],
  ["PitDecreaseResidual", "\u603B\u6C60\u4F53\u79EF\u6301\u7EED\u51CF\u5C11"],
  ["OutletIncreaseResidual", "\u51FA\u53E3\u6D41\u91CF\u6301\u7EED\u5347\u9AD8"],
  ["OutletDecreaseResidual", "\u51FA\u53E3\u6D41\u91CF\u6301\u7EED\u964D\u4F4E"],
  ["PressureDropResidual", "\u7ACB\u538B\u4F4E\u4E8E\u540C\u5DE5\u51B5\u53C2\u8003"],
  ["PressureRiseResidual", "\u7ACB\u538B\u9AD8\u4E8E\u540C\u5DE5\u51B5\u53C2\u8003"],
  ["CasingPressureRiseResidual", "\u5957\u538B\u6301\u7EED\u5347\u9AD8"],
  ["DensityDropResidual", "\u51FA\u53E3\u94BB\u4E95\u6DB2\u5BC6\u5EA6\u4F4E\u4E8E\u53C2\u8003"],
  ["DensityRiseResidual", "\u51FA\u53E3\u94BB\u4E95\u6DB2\u5BC6\u5EA6\u9AD8\u4E8E\u53C2\u8003"],
  ["GasDelayedRise", "\u5168\u70C3\u6301\u7EED\u5347\u9AD8"],
  ["PumpConsistencyFailure", "\u505C\u6CF5\u540E\u51FA\u53E3\u6D41\u91CF\u4ECD\u672A\u8870\u51CF"],
  ["MechanicalResponse", "\u626D\u77E9\u6216\u60AC\u91CD\u5F02\u5E38\u53D8\u5316"],
  ["SensorFault", UNSPECIFIED_SENSOR_PARAMETER],
  ["MechanicalTransientEvidence", "\u673A\u68B0\u53C2\u6570\u51FA\u73B0\u77ED\u65F6\u53D8\u5316"],
  ["SurfaceOperationEvidence", "\u5730\u9762\u4F5C\u4E1A\u72B6\u6001\u53D1\u751F\u53D8\u5316"],
  ["SensorFaultEvidence", UNSPECIFIED_SENSOR_PARAMETER],
  ["HydraulicContradiction", "\u53C2\u6570\u53D8\u5316\u9700\u8981\u73B0\u573A\u590D\u6838"],
  ["standpipe_pressure", "\u7ACB\u538B\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["pressure_drop", "\u7ACB\u538B\u4F4E\u4E8E\u540C\u5DE5\u51B5\u53C2\u8003"],
  ["pressure_rise", "\u7ACB\u538B\u9AD8\u4E8E\u540C\u5DE5\u51B5\u53C2\u8003"],
  ["spp_drop", "\u7ACB\u538B\u4F4E\u4E8E\u540C\u5DE5\u51B5\u53C2\u8003"],
  ["spp", "\u7ACB\u538B\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["casing_pressure", "\u5957\u538B\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["casing_pressure_rise", "\u5957\u538B\u6301\u7EED\u5347\u9AD8"],
  ["flow", "\u51FA\u53E3\u6D41\u91CF\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["return_response", "\u51FA\u53E3\u6D41\u91CF\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["flow_out", "\u51FA\u53E3\u6D41\u91CF\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["outlet_flow", "\u51FA\u53E3\u6D41\u91CF\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["inlet_flow", "\u5165\u53E3\u6D41\u91CF\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["pit_volume", "\u603B\u6C60\u4F53\u79EF\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["pit_gain", "\u603B\u6C60\u4F53\u79EF\u6301\u7EED\u589E\u52A0"],
  ["pit", "\u603B\u6C60\u4F53\u79EF\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["pool_delta", "\u6C60\u4F53\u79EF\u589E\u91CF\u51FA\u73B0\u5F02\u5E38"],
  ["pool_delta_abs", "\u6C60\u4F53\u79EF\u589E\u91CF\u51FA\u73B0\u5F02\u5E38"],
  ["pool_window_increase", "\u603B\u6C60\u4F53\u79EF\u7A97\u53E3\u589E\u91CF"],
  ["total_gas", "\u5168\u70C3\u6301\u7EED\u5347\u9AD8"],
  ["gas", "\u5168\u70C3\u51FA\u73B0\u5F02\u5E38\u53D8\u5316"],
  ["gas_support", "\u6C14\u6D4B\u5347\u9AD8"],
  ["baseline_invalid", "\u5F53\u524D\u5DE5\u51B5\u53C2\u8003\u6682\u4E0D\u53EF\u7528"],
  ["baseline_warmup", "\u5F53\u524D\u5DE5\u51B5\u53C2\u8003\u4ECD\u5728\u5EFA\u7ACB"],
  ["displacement_adjustment", "\u6392\u91CF\u53D8\u5316\u6B63\u5728\u5F71\u54CD\u5F53\u524D\u8BFB\u6570"],
  ["non_drilling_gate_closed", "\u5F53\u524D\u975E\u94BB\u8FDB\u5DE5\u51B5\uFF0C\u6682\u4E0D\u4F5C\u5F3A\u7ED3\u8BBA"],
  ["outlet_degraded", "\u51FA\u53E3\u6D41\u91CF\u6D4B\u91CF\u53EF\u4FE1\u5EA6\u4E0D\u8DB3"],
  ["post_stop_drilling_review", "\u505C\u6CF5\u540E\u9700\u8981\u590D\u6838\u94BB\u8FDB\u72B6\u6001"],
  ["post_stop_pool_pressure_l2", "\u505C\u6CF5\u540E\u6C60\u91CF\u548C\u538B\u529B\u540C\u65F6\u5F02\u5E38"]
];
function object(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function read(source, keys) {
  if (!source) return void 0;
  for (const key of keys) {
    const value = source[key];
    if (value !== void 0 && value !== null && String(value).trim() !== "") return value;
  }
  return void 0;
}
function level(value) {
  const numeric = Math.round(Number(value));
  return Number.isFinite(numeric) && numeric >= 0 && numeric <= 4 ? numeric : 0;
}
function labels(value) {
  const values = Array.isArray(value) ? value : String(value || "").split(/[,、;；]/g);
  return values.map((item) => label(String(item || "").trim())).filter(Boolean).filter((item, index, all) => all.indexOf(item) === index);
}
function channelLabel(value) {
  const text = value.toLowerCase();
  if (/inlet|qin|入口流量/.test(text)) return "\u5165\u53E3\u6D41\u91CF\u5F02\u5E38\u53D8\u5316";
  if (/standpipe|spp|立压|立管压力/.test(text)) return "\u7ACB\u538B\u5F02\u5E38\u53D8\u5316";
  if (/casing|套压/.test(text)) return "\u5957\u538B\u5F02\u5E38\u53D8\u5316";
  if (/pit|pool|tank|池体积|池量/.test(text)) return "\u603B\u6C60\u4F53\u79EF\u5F02\u5E38\u53D8\u5316";
  if (/outlet|flow_out|flow|返出|出口流量/.test(text)) return "\u51FA\u53E3\u6D41\u91CF\u5F02\u5E38\u53D8\u5316";
  if (/density|mud_weight|密度/.test(text)) return "\u51FA\u53E3\u94BB\u4E95\u6DB2\u5BC6\u5EA6\u5F02\u5E38\u53D8\u5316";
  if (/gas|c1|全烃|气测/.test(text)) return "\u5168\u70C3\u5F02\u5E38\u53D8\u5316";
  if (/torque|扭矩/.test(text)) return "\u626D\u77E9\u5F02\u5E38\u53D8\u5316";
  if (/hook[_ ]?load|hookload|悬重/.test(text)) return "\u60AC\u91CD\u5F02\u5E38\u53D8\u5316";
  if (/pump|spm|泵冲/.test(text)) return "\u6CF5\u51B2\u5F02\u5E38\u53D8\u5316";
  return "";
}
function unavailableChannelLabels(source, nested) {
  const quality = object(read(rootOrNested(source, nested), ["dataQuality", "data_quality", "coverage"]));
  const channels = read(quality, ["missingChannels", "missing_channels", "staleChannels", "stale_channels"]);
  const values = Array.isArray(channels) ? channels : String(channels || "").split(/[,、;；]/g);
  return values.map((item) => channelLabel(String(item || "").trim())).filter(Boolean).filter((item, index, all) => all.indexOf(item) === index);
}
function rootOrNested(root, nested) {
  return object(read(root, ["dataQuality", "data_quality"])) || nested;
}
function label(value) {
  if (!value) return "";
  if (/关键测量信号异常|监测参数偏离|待现场复核|^参数异常$|^异常$/i.test(value.trim())) return "";
  if (/出口挡板开度|出口信号|出口流量信号/.test(value)) return "\u51FA\u53E3\u6D41\u91CF\u51FA\u73B0\u5F02\u5E38\u53D8\u5316";
  const physicalChannel = channelLabel(value);
  if (/sensorfault/i.test(value) && physicalChannel) return physicalChannel;
  const matched = SIGNAL_LABELS.find(([key]) => value.toLowerCase().includes(key.toLowerCase()));
  if (matched) return matched[1];
  if (physicalChannel) return physicalChannel;
  if (/unknownproxy|candidate|certificate|evidence|residual|hydrauliccontradiction/i.test(value)) return "";
  return value.replace(/返出响应/g, "\u51FA\u53E3\u6D41\u91CF\u54CD\u5E94").replace(/返出/g, "\u51FA\u53E3\u6D41\u91CF").replace(/出口挡板开度/g, "\u51FA\u53E3\u6D41\u91CF").replace(/出口流量信号/g, "\u51FA\u53E3\u6D41\u91CF").replace(/出口信号/g, "\u51FA\u53E3\u6D41\u91CF").replace(/立管压力/g, "\u7ACB\u538B").trim();
}
function isTechnical(value) {
  return /Residual|UnknownProxy|candidate|certificate|Evidence|Qin|Qout|SPP|_[a-z]/i.test(value);
}
function genericTitle(value) {
  const text = value.trim();
  return !text || /^L[0-4]\s*(异常|预警|告警|观察|确认)?$/i.test(text) || /^L[0-4]\s*[:：-]?\s*事件$/i.test(text) || /^L[0-4]\s*[:：-]?\s*(关键测量信号异常|监测参数偏离|参数异常|异常)$/i.test(text);
}
var FABRICATED_DESCRIPTION_PATTERN = /关键测量信号异常|监测参数偏离|待现场复核|^发现.*。请查看当前测量值/;
function normalizeOperatorText(value) {
  return String(value || "").trim().replace(/返出响应/g, "\u51FA\u53E3\u6D41\u91CF\u54CD\u5E94").replace(/返出/g, "\u51FA\u53E3\u6D41\u91CF").replace(/出口挡板开度/g, "\u51FA\u53E3\u6D41\u91CF").replace(/出口流量信号/g, "\u51FA\u53E3\u6D41\u91CF").replace(/出口信号/g, "\u51FA\u53E3\u6D41\u91CF").replace(/立管压力/g, "\u7ACB\u538B");
}
function stripEmbeddedLevel(text) {
  return text.replace(/^L[0-4]\s*[：:、.\-—]\s*/, "").trim();
}
function safeDescription(value, parameters) {
  const normalizedText = normalizeOperatorText(value);
  if (normalizedText && !isTechnical(normalizedText) && !FABRICATED_DESCRIPTION_PATTERN.test(normalizedText)) return normalizedText;
  const subject = parameters.join("\u3001") || UNSPECIFIED_SENSOR_PARAMETER;
  return `\u53D1\u73B0${subject}\u3002\u8BF7\u67E5\u770B\u5F53\u524D\u6D4B\u91CF\u503C\uFF0C\u5E76\u7ED3\u5408\u6CF5\u51B2\u3001\u4F5C\u4E1A\u72B6\u6001\u548C\u73B0\u573A\u6DB2\u4F4D\u590D\u6838\u3002`;
}
function operatorEventPresentation(source, suppliedLevel) {
  const root = object(source);
  const warning = object(read(root, ["warning", "Warning"]));
  const nested = object(read(root, ["eventPresentation", "event_presentation", "presentation"])) || object(read(warning, ["presentation", "eventPresentation", "event_presentation"]));
  const evidence = object(read(root, ["evidence", "hardEvidence", "hard_evidence"])) || object(read(nested, ["evidence", "hardEvidence", "hard_evidence"]));
  const evidenceAtoms = read(evidence, ["atoms"]) ?? read(root, ["evidenceAtoms", "evidence_atoms"]);
  const evidenceParameters = Array.isArray(evidenceAtoms) ? evidenceAtoms.map((item) => object(item)).map((item) => channelLabel(String(read(item, ["channel", "Channel", "reason", "Reason"]) || ""))).filter(Boolean) : [];
  const qualityParameters = unavailableChannelLabels(root, nested);
  const eventLevel = level(suppliedLevel ?? read(root, ["publicLevel", "public_level", "currentLevel", "current_level"]) ?? read(warning, ["level"]));
  const rawParameters = labels(
    read(nested, ["abnormalParameters", "abnormal_parameters"]) ?? read(root, ["abnormalParameters", "abnormal_parameters", "activeSignals", "active_signals"]) ?? read(warning, ["activeSignals", "active_signals"])
  ).concat(evidenceParameters, qualityParameters).filter((item, index, all) => all.indexOf(item) === index);
  const parameters = rawParameters.includes(UNSPECIFIED_SENSOR_PARAMETER) && rawParameters.some((item) => item !== UNSPECIFIED_SENSOR_PARAMETER) ? rawParameters.filter((item) => item !== UNSPECIFIED_SENSOR_PARAMETER) : rawParameters;
  const suppliedPrimary = label(String(
    read(nested, ["primaryParameter", "primary_parameter"]) ?? read(root, ["primaryParameter", "primary_parameter", "primarySignal", "primary_signal"]) ?? parameters[0] ?? UNSPECIFIED_SENSOR_PARAMETER
  ));
  if (eventLevel === 0) {
    const suppliedTitleRaw = normalizeOperatorText(read(nested, ["title"]) ?? read(root, ["eventTitle", "event_title", "title"]) ?? "");
    const suppliedUsable = suppliedTitleRaw && !genericTitle(suppliedTitleRaw) && !isTechnical(suppliedTitleRaw) && !FABRICATED_DESCRIPTION_PATTERN.test(suppliedTitleRaw);
    const rawDescription2 = normalizeOperatorText(
      read(nested, ["description", "physicalDescription", "physical_description"]) ?? read(root, ["physicalDescription", "physical_description", "description", "reason", "message"]) ?? read(warning, ["reason"]) ?? ""
    );
    const descriptionUsable = rawDescription2 && !isTechnical(rawDescription2) && !FABRICATED_DESCRIPTION_PATTERN.test(rawDescription2);
    return {
      title: suppliedUsable ? stripEmbeddedLevel(suppliedTitleRaw) : "\u5F53\u524D\u672A\u53D1\u73B0\u9700\u63D0\u793A\u7684\u53C2\u6570\u5F02\u5E38",
      description: descriptionUsable ? rawDescription2 : "\u6301\u7EED\u76D1\u6D4B\u4E2D\uFF0C\u5F53\u524D\u672A\u53D1\u73B0\u9700\u63D0\u793A\u7684\u53C2\u6570\u5F02\u5E38\u3002",
      primaryParameter: "",
      abnormalParameters: [],
      physicalFacts: labels(read(nested, ["physicalFacts", "physical_facts"]) ?? read(root, ["physicalFacts", "physical_facts"]))
    };
  }
  const primary = suppliedPrimary === UNSPECIFIED_SENSOR_PARAMETER && parameters.some((item) => item !== UNSPECIFIED_SENSOR_PARAMETER) ? parameters.find((item) => item !== UNSPECIFIED_SENSOR_PARAMETER) : suppliedPrimary || parameters[0] || UNSPECIFIED_SENSOR_PARAMETER;
  const normalizedParameters = [primary, ...parameters].filter(Boolean).filter((item, index, all) => all.indexOf(item) === index);
  const suppliedTitle = safeDescription(read(nested, ["title"]) ?? read(root, ["eventTitle", "event_title", "title"]), []).trim();
  const title = stripEmbeddedLevel(
    !genericTitle(suppliedTitle) && !isTechnical(suppliedTitle) ? suppliedTitle : normalizedParameters.slice(0, 3).join("\u3001") || UNSPECIFIED_SENSOR_PARAMETER
  );
  const facts = labels(read(nested, ["physicalFacts", "physical_facts"]) ?? read(root, ["physicalFacts", "physical_facts"]));
  const rawDescription = read(nested, ["description", "physicalDescription", "physical_description"]) ?? read(root, ["physicalDescription", "physical_description", "description", "reason", "message"]) ?? read(warning, ["reason"]);
  const description = safeDescription(rawDescription, normalizedParameters);
  return {
    title,
    description: description === `\u53D1\u73B0${UNSPECIFIED_SENSOR_PARAMETER}\u3002\u8BF7\u67E5\u770B\u5F53\u524D\u6D4B\u91CF\u503C\uFF0C\u5E76\u7ED3\u5408\u6CF5\u51B2\u3001\u4F5C\u4E1A\u72B6\u6001\u548C\u73B0\u573A\u6DB2\u4F4D\u590D\u6838\u3002` && qualityParameters.length > 0 ? `\u5F53\u524D${qualityParameters.join("\u3001")}\u6570\u636E\u7F3A\u5931\u3001\u65AD\u7EBF\u6216\u4E0D\u7A33\u5B9A\uFF0C\u65E0\u6CD5\u636E\u6B64\u5224\u65AD\u4E95\u4E0B\u53D8\u5316\uFF1B\u8BF7\u5148\u6838\u5BF9\u5BF9\u5E94\u4F20\u611F\u5668\u548C\u91C7\u96C6\u94FE\u8DEF\u3002` : description,
    primaryParameter: primary,
    abnormalParameters: normalizedParameters,
    physicalFacts: facts
  };
}
var GENERIC_SENSOR_SENTENCE = /立压、出口流量或总池体积测量异常/;
function operatorObservationPresentation(source) {
  const presentation = operatorEventPresentation(source, 1);
  const titleIsGeneric = !presentation.title || presentation.title.startsWith("\u53D1\u73B0") || GENERIC_SENSOR_SENTENCE.test(presentation.title) || presentation.title === "\u5F53\u524D\u672A\u53D1\u73B0\u9700\u63D0\u793A\u7684\u53C2\u6570\u5F02\u5E38";
  const parameters = presentation.abnormalParameters.filter((item) => !GENERIC_SENSOR_SENTENCE.test(item));
  const message = !titleIsGeneric ? stripEmbeddedLevel(presentation.title) : parameters.length > 0 ? `\u89C2\u5BDF:${parameters.slice(0, 2).join("\u3001")}` : "\u53C2\u6570\u8F7B\u5FAE\u504F\u79BB\uFF0C\u6301\u7EED\u89C2\u5BDF";
  const description = FABRICATED_DESCRIPTION_PATTERN.test(presentation.description) ? "" : presentation.description;
  return { message, description, parameters };
}

// src/app/lib/sourceTime.ts
var SOURCE_TIME_OFFSET_MINUTES = 8 * 60;
var SOURCE_TIME_OFFSET_MS = SOURCE_TIME_OFFSET_MINUTES * 60 * 1e3;
var EXPLICIT_OFFSET = /(?:z|[+-]\d{2}:?\d{2})$/i;
function sourceText(value) {
  const text = value.trim();
  if (!text || EXPLICIT_OFFSET.test(text)) return text;
  const normalized = text.replace(" ", "T");
  return `${normalized}+08:00`;
}
function parseSourceDate(value) {
  if (value === void 0 || value === null || value === "") return null;
  if (typeof value === "number") {
    const parsed2 = new Date(value);
    return Number.isFinite(parsed2.getTime()) ? parsed2 : null;
  }
  const text = sourceText(String(value));
  if (!text) return null;
  const parsed = new Date(text);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}
function parseSourceDateMs(value) {
  return parseSourceDate(value)?.getTime() ?? null;
}

// src/app/lib/monitoringEventStream.ts
var MIN_L1_OBSERVATION_SAMPLES = 2;
function safeLevel(value) {
  const level2 = Math.round(Number(value));
  return Number.isFinite(level2) && level2 >= 0 && level2 <= 4 ? level2 : 0;
}
function parseTimestamp(date, time, fallback = Number.NaN) {
  const rawTime = String(time || "").trim();
  if (!rawTime) return fallback;
  const direct = parseSourceDateMs(rawTime);
  if (direct !== null) return direct;
  const rawDate = String(date || "").trim().replaceAll("/", "-");
  const combined = rawDate ? parseSourceDateMs(`${rawDate} ${rawTime}`) : null;
  return combined ?? fallback;
}
function pointTimestamp(point, index) {
  if (Number.isFinite(point.timestampMs)) return Number(point.timestampMs);
  return parseTimestamp(void 0, point.time, index);
}
function durationMs(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(0, end - start);
}
function lifecycle(value, currentLevel) {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "closedunresolved") return "closedUnresolved";
  if (["resolved", "closed", "ended", "complete", "completed"].includes(normalized)) return "ended";
  if (["recovering", "recovered", "recovery", "cooldown", "cooling"].includes(normalized)) return "recovering";
  if (normalized === "hold") return "hold";
  if (normalized === "watch") return "watching";
  if (normalized === "open") return "active";
  return currentLevel >= 2 ? "active" : "ended";
}
function ackStatus(alert2) {
  const normalized = String(alert2.ackStatus || "").trim().toLowerCase();
  if (alert2.acknowledged || ["acknowledged", "acked", "confirmed"].includes(normalized)) return "acknowledged";
  return "unacknowledged";
}
function alertStartTimestamp(alert2, fallback) {
  return parseTimestamp(alert2.date, alert2.time, fallback);
}
function alertLastTimestamp(alert2, fallback) {
  return parseTimestamp(alert2.lastDate || alert2.date, alert2.lastTime || alert2.time, fallback);
}
function dateTimeLabel(date, time) {
  return date ? `${date} ${time || ""}`.trim() : String(time || "");
}
var L1_SPAN_RETENTION_MS = 10 * 60 * 1e3;
function projectL1ObservationWindows(flowHistory, anchors, wellKey) {
  const ordered = flowHistory.map((value, index) => ({ value, index, timestamp: pointTimestamp(value, index) })).sort((a, b) => a.timestamp - b.timestamp || a.index - b.index);
  const projected = [];
  const touchedAnchors = /* @__PURE__ */ new Set();
  const frozenTerminalAnchors = /* @__PURE__ */ new Set();
  let current = null;
  const close = (isActive) => {
    if (!current) return;
    if (current.sampleCount < MIN_L1_OBSERVATION_SAMPLES) {
      current = null;
      return;
    }
    const suffix = `${current.anchorKey}-${current.startTimestamp}`;
    const item = {
      id: `observation-${wellKey || "well"}-${suffix}`,
      kind: "observation",
      level: isActive ? 1 : 0,
      currentLevel: isActive ? 1 : 0,
      peakLevel: 1,
      // The first source frame is the canonical start. It is never replaced
      // by a later refresh; only lastTime/endTime advances with the span.
      startTime: current.startTime,
      endTime: current.lastTime,
      lastTime: current.lastTime,
      message: current.message,
      description: current.description,
      lifecycleStatus: isActive ? "active" : "ended",
      ackStatus: "not-required",
      // Duration is bucketed so a same-span refresh produces an identical
      // value for 30 seconds at a time — the row then skips re-rendering.
      duration: Math.floor(durationMs(current.startTimestamp, current.lastTimestamp) / 3e4) * 3e4,
      sampleCount: current.sampleCount,
      backendEventId: current.eventId,
      isActive,
      sortTimestamp: current.startTimestamp
    };
    anchors?.set(current.anchorKey, {
      firstTime: current.startTime,
      firstTimestamp: current.startTimestamp,
      lastTimestamp: current.lastTimestamp,
      lastItem: item
    });
    projected.push(item);
    current = null;
  };
  ordered.forEach(({ value, timestamp }, orderedIndex) => {
    const isL1 = safeLevel(value.backendLevel) === 1;
    const eventId = String(value.eventId || "").trim() || void 0;
    const eventChanged = Boolean(current && current.eventId && eventId && current.eventId !== eventId);
    if (!isL1 || eventChanged) close(false);
    if (!isL1) return;
    const anchorKey = `${eventId || "local"}`;
    const existingAnchor = anchors?.get(anchorKey);
    if (existingAnchor && !existingAnchor.lastItem.isActive) {
      if (!frozenTerminalAnchors.has(anchorKey)) {
        projected.push(existingAnchor.lastItem);
        frozenTerminalAnchors.add(anchorKey);
      }
      touchedAnchors.add(anchorKey);
      return;
    }
    if (!current) {
      const anchor = existingAnchor;
      const continuesSpan = anchor && timestamp - anchor.lastTimestamp <= 15e3;
      const presentation = operatorObservationPresentation({
        publicLevel: 1,
        eventTitle: value.eventTitle,
        physicalDescription: value.eventDescription,
        abnormalParameters: value.abnormalParameters
      });
      current = {
        eventId,
        anchorKey,
        startTime: continuesSpan ? anchor.firstTime : value.time,
        startTimestamp: continuesSpan ? anchor.firstTimestamp : timestamp,
        lastTime: value.time,
        lastTimestamp: timestamp,
        sampleCount: 1,
        message: presentation.message,
        description: presentation.description
      };
      touchedAnchors.add(anchorKey);
    } else {
      const presentation = operatorObservationPresentation({
        publicLevel: 1,
        eventTitle: value.eventTitle,
        physicalDescription: value.eventDescription,
        abnormalParameters: value.abnormalParameters
      });
      current.lastTime = value.time;
      current.lastTimestamp = timestamp;
      current.sampleCount += 1;
      current.eventId ||= eventId;
      if (presentation.message) current.message = presentation.message;
      if (presentation.description) current.description = presentation.description;
      touchedAnchors.add(current.anchorKey);
    }
    if (orderedIndex === ordered.length - 1) close(true);
  });
  close(false);
  if (anchors) {
    const present = new Set(projected.map((item) => item.id));
    const oldest = ordered.length ? ordered[0].timestamp : Number.NaN;
    [...anchors.entries()].forEach(([key, anchor]) => {
      if (!touchedAnchors.has(key)) {
        if (Number.isFinite(oldest) && anchor.lastTimestamp < oldest - L1_SPAN_RETENTION_MS) {
          anchors.delete(key);
          return;
        }
        const retentionExpired = Date.now() - anchor.lastTimestamp > L1_SPAN_RETENTION_MS;
        if (!retentionExpired && !present.has(anchor.lastItem.id)) {
          projected.push({
            ...anchor.lastItem,
            lifecycleStatus: "ended",
            isActive: false,
            currentLevel: 0,
            level: 0
          });
          present.add(anchor.lastItem.id);
        }
      }
    });
    projected.sort((a, b) => (a.sortTimestamp || 0) - (b.sortTimestamp || 0));
  }
  return projected;
}
var alarmProjectionCache = null;
function projectAlarmEvents(alerts) {
  if (alarmProjectionCache && alarmProjectionCache.source === alerts) return alarmProjectionCache.result;
  const groups = /* @__PURE__ */ new Map();
  alerts.forEach((alert2, index) => {
    const currentLevel = safeLevel(alert2.currentBackendLevel ?? alert2.backendLevel);
    const peakLevel = safeLevel(alert2.peakBackendLevel ?? alert2.backendLevel);
    if (Math.max(currentLevel, peakLevel) < 2) return;
    const observedSamples = Math.max(0, Math.round(Number(alert2.count) || 0));
    if (observedSamples < 2) return;
    const backendEventId = String(alert2.backendEventId || "").trim() || `local-${alert2.id}-${index}`;
    const group = groups.get(backendEventId) || [];
    group.push(alert2);
    groups.set(backendEventId, group);
  });
  const items = [...groups.entries()].map(([backendEventId, group], groupIndex) => {
    const ordered = group.map((alert2, index) => ({ alert: alert2, index, last: alertLastTimestamp(alert2, index) })).sort((a, b) => a.last - b.last || a.index - b.index);
    const latest = ordered.at(-1).alert;
    const clientPrefix = latest.wellId ? `${latest.wellId}:` : "";
    const detailEventId = String(latest.code || "").trim() || (clientPrefix && backendEventId.startsWith(clientPrefix) ? backendEventId.slice(clientPrefix.length) : backendEventId);
    const starts = group.map((alert2, index) => alertStartTimestamp(alert2, index));
    const lasts = group.map((alert2, index) => alertLastTimestamp(alert2, starts[index]));
    const startTimestamp = Math.min(...starts);
    const lastTimestamp = Math.max(...lasts);
    const latestCurrentLevel = safeLevel(latest.currentBackendLevel ?? latest.backendLevel);
    const peakLevel = group.reduce((peak, alert2) => Math.max(peak, safeLevel(alert2.peakBackendLevel ?? alert2.backendLevel), safeLevel(alert2.backendLevel)), 0);
    const normalizedLifecycle = lifecycle(latest.lifecycleStatus || latest.eventState, latestCurrentLevel);
    const isTerminal = normalizedLifecycle === "ended" || normalizedLifecycle === "closedUnresolved";
    const isActive = normalizedLifecycle === "active" || normalizedLifecycle === "hold";
    const currentLevel = isTerminal ? 0 : latestCurrentLevel;
    const presentation = operatorEventPresentation({
      publicLevel: latestCurrentLevel,
      eventTitle: latest.title,
      physicalDescription: latest.description,
      primaryParameter: latest.primaryParameter,
      activeSignals: latest.activeSignals
    }, latestCurrentLevel);
    const earliestAlert = group[starts.indexOf(startTimestamp)] || group[0];
    const canonicalStart = dateTimeLabel(earliestAlert.date, earliestAlert.time);
    const canonicalEnd = dateTimeLabel(latest.lastDate || latest.date, latest.lastTime || latest.time);
    return {
      id: `alarm-${backendEventId}`,
      kind: "alarm",
      level: currentLevel,
      currentLevel,
      peakLevel,
      startTime: canonicalStart,
      endTime: canonicalEnd,
      lastTime: canonicalEnd,
      message: presentation.title,
      description: presentation.description,
      lifecycleStatus: normalizedLifecycle,
      ackStatus: ackStatus(latest),
      duration: Math.floor(durationMs(startTimestamp, lastTimestamp) / 3e4) * 3e4,
      sampleCount: Math.max(1, ...group.map((alert2) => Number(alert2.count) || 1)),
      detailEventId,
      backendEventId,
      activeSignals: latest.activeSignals,
      isActive,
      sortTimestamp: startTimestamp + groupIndex * 0,
      sourceAlertId: latest.id
    };
  }).sort((a, b) => (a.sortTimestamp || 0) - (b.sortTimestamp || 0));
  const result = items;
  alarmProjectionCache = { source: alerts, result };
  return result;
}
function mergeMonitoringEvents(observations, alarms) {
  const alarmEventIds = new Set(alarms.map((item) => item.backendEventId).filter(Boolean));
  const uniqueObservations = /* @__PURE__ */ new Map();
  observations.forEach((item) => {
    if (item.backendEventId && alarmEventIds.has(item.backendEventId)) return;
    const key = item.backendEventId ? `backend:${item.backendEventId}` : item.id;
    const previous = uniqueObservations.get(key);
    if (!previous) {
      uniqueObservations.set(key, item);
      return;
    }
    uniqueObservations.set(key, {
      ...previous,
      endTime: item.endTime,
      lastTime: item.lastTime,
      duration: Math.max(previous.duration, item.duration),
      sampleCount: previous.sampleCount + item.sampleCount,
      lifecycleStatus: item.lifecycleStatus,
      isActive: item.isActive
    });
  });
  return [...uniqueObservations.values(), ...alarms].sort((a, b) => {
    const left = a.sortTimestamp ?? parseTimestamp(void 0, a.startTime, 0);
    const right = b.sortTimestamp ?? parseTimestamp(void 0, b.startTime, 0);
    return left - right || a.id.localeCompare(b.id);
  });
}
function selectRecentMonitoringEvents(items, limit = 8) {
  const safeLimit = Math.max(1, Math.round(limit));
  if (items.length <= safeLimit) return items;
  const selected = new Set(items.filter((item) => item.isActive).map((item) => item.id));
  for (let index = items.length - 1; index >= 0 && selected.size < safeLimit; index -= 1) {
    selected.add(items[index].id);
  }
  return items.filter((item) => selected.has(item.id));
}
function monitoringEventVisualTone(item) {
  if (item.kind === "observation" || !item.isActive) return "neutral";
  if (item.currentLevel >= 4) return "red";
  if (item.currentLevel === 3) return "orange";
  return "amber";
}
function monitoringEventDisplayLevel(item) {
  if (item.kind === "observation") return 1;
  return item.isActive ? item.currentLevel : item.peakLevel;
}
function updateFollowLatestForScroll(state, isAtBottom) {
  return isAtBottom ? { ...state, isFollowing: true, newEventCount: 0 } : { ...state, isFollowing: false };
}
function updateFollowLatestForItems(state, itemCount) {
  const added = Math.max(0, itemCount - state.itemCount);
  return {
    state: {
      isFollowing: state.isFollowing,
      newEventCount: state.isFollowing ? 0 : state.newEventCount + added,
      itemCount
    },
    shouldScroll: state.isFollowing && added > 0
  };
}
function restoreFollowLatest(state) {
  return { ...state, isFollowing: true, newEventCount: 0 };
}

// src/app/lib/monitoringEventStream.test.ts
function flow(time, backendLevel = 1, eventId = "observation-1") {
  return { time, backendLevel, eventId, flowIn: 0, flowOut: 0 };
}
function alert(overrides = {}) {
  return {
    id: 1,
    date: "2026-08-13",
    time: "10:02:00",
    lastDate: "2026-08-13",
    lastTime: "10:03:00",
    level: "warning",
    message: "\u51FA\u53E3\u6D41\u91CF\u6301\u7EED\u5F02\u5E38",
    acknowledged: false,
    backendEventId: "alarm-1",
    currentBackendLevel: 2,
    backendLevel: 2,
    peakBackendLevel: 2,
    formalEvalLevel: 2,
    peakFormalEvalLevel: 2,
    activeSignals: ["flow"],
    eventState: "active",
    pumpState: "Drilling",
    count: 3,
    ...overrides
  };
}
test("single L1 frame is not projected as an event", () => {
  assert.equal(projectL1ObservationWindows([flow("2026-08-13 10:00:00")]).length, 0);
});
test("L1IsNeutralObservation", () => {
  const [item] = projectL1ObservationWindows([
    flow("2026-08-13 10:00:00"),
    flow("2026-08-13 10:00:30")
  ]);
  assert.equal(item.kind, "observation");
  assert.equal(monitoringEventVisualTone(item), "neutral");
});
test("L1DoesNotEnterBackendAlertQueue", () => {
  assert.deepEqual(projectAlarmEvents([alert({ currentBackendLevel: 1, backendLevel: 1, peakBackendLevel: 1 })]), []);
});
test("BackendHoldStateKeepsTheIncidentLive", () => {
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 2,
    backendLevel: 2,
    peakBackendLevel: 2,
    eventState: "Hold",
    lifecycleStatus: "hold"
  })]);
  assert.equal(item.lifecycleStatus, "hold");
  assert.equal(item.isActive, true);
  assert.equal(item.currentLevel, 2);
});
test("ClosedUnresolvedIsTerminalNotActive", () => {
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 2,
    backendLevel: 2,
    peakBackendLevel: 3,
    eventState: "ClosedUnresolved",
    lifecycleStatus: "closedunresolved"
  })]);
  assert.equal(item.lifecycleStatus, "closedUnresolved");
  assert.equal(item.isActive, false);
  assert.equal(item.currentLevel, 0);
});
test("WatchStateMapsToObservationLifecycle", () => {
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 2,
    backendLevel: 2,
    peakBackendLevel: 2,
    eventState: "Watch",
    lifecycleStatus: "watch"
  })]);
  assert.equal(item.lifecycleStatus, "watching");
});
test("L1AndL2AppearInSameChronologicalStream", () => {
  const observations = projectL1ObservationWindows([
    flow("2026-08-13 10:00:00"),
    flow("2026-08-13 10:00:30"),
    flow("2026-08-13 10:01:00", 0)
  ]);
  const merged = mergeMonitoringEvents(observations, projectAlarmEvents([alert()]));
  assert.deepEqual(merged.map((item) => item.kind), ["observation", "alarm"]);
});
test("SameBackendEventIdProducesOneRow", () => {
  const projected = projectAlarmEvents([
    alert({ id: 1, lastTime: "10:03:00", currentBackendLevel: 2 }),
    alert({ id: 2, lastTime: "10:04:00", currentBackendLevel: 3, backendLevel: 3, peakBackendLevel: 3 })
  ]);
  assert.equal(projected.length, 1);
  assert.equal(projected[0].currentLevel, 3);
  assert.equal(projected[0].lastTime, "2026-08-13 10:04:00");
});
test("monitoring row keeps client merge identity separate from detail route id", () => {
  const [item] = projectAlarmEvents([alert({
    wellId: "J001",
    code: "rt_000004",
    backendEventId: "J001:rt_000004"
  })]);
  assert.equal(item.backendEventId, "J001:rt_000004");
  assert.equal(item.detailEventId, "rt_000004");
});
test("monitoring row can recover detail route id from a well-prefixed merge key", () => {
  const [item] = projectAlarmEvents([alert({
    wellId: "J001",
    code: void 0,
    backendEventId: "J001:rt_000005"
  })]);
  assert.equal(item.detailEventId, "rt_000005");
});
test("SameBackendEventIdProducesOneRow across L1 and L2 projections", () => {
  const observations = projectL1ObservationWindows([
    flow("2026-08-13 10:00:00", 1, "shared-event"),
    flow("2026-08-13 10:00:30", 1, "shared-event"),
    flow("2026-08-13 10:01:00", 0)
  ]);
  const alarms = projectAlarmEvents([alert({ backendEventId: "shared-event" })]);
  const merged = mergeMonitoringEvents(observations, alarms);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].kind, "alarm");
});
test("L2UsesAlarmVisualPriority", () => {
  const [item] = projectAlarmEvents([alert()]);
  assert.equal(item.kind, "alarm");
  assert.equal(monitoringEventVisualTone(item), "amber");
});
test("RecoveredL4DoesNotRemainFullRedActiveRow", () => {
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 0,
    backendLevel: 0,
    peakBackendLevel: 4,
    lifecycleStatus: "ended"
  })]);
  assert.equal(item.isActive, false);
  assert.equal(monitoringEventVisualTone(item), "neutral");
});
test("ended alarm normalizes current urgency while preserving peak", () => {
  const [item] = projectAlarmEvents([alert({
    currentBackendLevel: 4,
    backendLevel: 4,
    peakBackendLevel: 4,
    lifecycleStatus: "ended"
  })]);
  assert.equal(item.currentLevel, 0);
  assert.equal(item.peakLevel, 4);
  assert.equal(monitoringEventVisualTone(item), "neutral");
  assert.equal(monitoringEventDisplayLevel(item), 4);
});
test("PeakLevelIsPreservedSeparatelyFromCurrentLevel", () => {
  const [item] = projectAlarmEvents([alert({ currentBackendLevel: 2, backendLevel: 2, peakBackendLevel: 4 })]);
  assert.equal(item.currentLevel, 2);
  assert.equal(item.peakLevel, 4);
});
test("UserScrollPausesAutoFollow", () => {
  const next = updateFollowLatestForScroll({ isFollowing: true, newEventCount: 0, itemCount: 3 }, false);
  assert.equal(next.isFollowing, false);
});
test("NewEventsDoNotStealScrollPosition", () => {
  const result = updateFollowLatestForItems({ isFollowing: false, newEventCount: 0, itemCount: 3 }, 5);
  assert.equal(result.shouldScroll, false);
  assert.equal(result.state.newEventCount, 2);
});
test("FollowLatestRestoresAutoScroll", () => {
  const restored = restoreFollowLatest({ isFollowing: false, newEventCount: 4, itemCount: 8 });
  const result = updateFollowLatestForItems(restored, 9);
  assert.equal(restored.isFollowing, true);
  assert.equal(restored.newEventCount, 0);
  assert.equal(result.shouldScroll, true);
});
test("EmptyStateOnlyWhenNoObservationAndNoAlarm", () => {
  assert.equal(mergeMonitoringEvents([], []).length, 0);
  assert.equal(mergeMonitoringEvents(projectL1ObservationWindows([flow("2026-08-13 10:00:00")]), []).length, 0);
  assert.equal(mergeMonitoringEvents([], projectAlarmEvents([alert()])).length, 1);
});
test("L1DoesNotRequireAck", () => {
  const [item] = projectL1ObservationWindows([
    flow("2026-08-13 10:00:00"),
    flow("2026-08-13 10:00:30")
  ]);
  assert.equal(item.ackStatus, "not-required");
});
test("consecutive L1 frames form one span and non-L1 closes it", () => {
  const items = projectL1ObservationWindows([
    flow("2026-08-13 10:00:00"),
    flow("2026-08-13 10:00:30"),
    flow("2026-08-13 10:01:00", 0)
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0].sampleCount, 2);
  assert.equal(items[0].lifecycleStatus, "ended");
});
test("ended L1 span keeps its frame count when the chart window slides", () => {
  const anchors = /* @__PURE__ */ new Map();
  const firstWindow = projectL1ObservationWindows([
    flow("2026-08-13 10:00:00", 1, "terminal-observation"),
    flow("2026-08-13 10:00:30", 1, "terminal-observation"),
    flow("2026-08-13 10:01:00", 1, "terminal-observation"),
    flow("2026-08-13 10:01:30", 0)
  ], anchors, "J001");
  const slidWindow = projectL1ObservationWindows([
    flow("2026-08-13 10:00:30", 1, "terminal-observation"),
    flow("2026-08-13 10:01:00", 1, "terminal-observation"),
    flow("2026-08-13 10:01:30", 0),
    flow("2026-08-13 10:02:00", 0)
  ], anchors, "J001");
  assert.equal(firstWindow[0].lifecycleStatus, "ended");
  assert.equal(firstWindow[0].sampleCount, 3);
  assert.equal(slidWindow[0].lifecycleStatus, "ended");
  assert.equal(slidWindow[0].sampleCount, 3);
});
test("recent sidebar keeps active acknowledged incidents while older ended events are trimmed", () => {
  const ended = Array.from({ length: 9 }, (_, index) => ({
    id: `ended-${index}`,
    kind: "alarm",
    level: 0,
    currentLevel: 0,
    peakLevel: 2,
    startTime: `2026-08-13 10:${String(index).padStart(2, "0")}:00`,
    endTime: `2026-08-13 10:${String(index).padStart(2, "0")}:30`,
    lastTime: `2026-08-13 10:${String(index).padStart(2, "0")}:30`,
    message: `ended ${index}`,
    lifecycleStatus: "ended",
    ackStatus: "acknowledged",
    duration: 3e4,
    sampleCount: 2,
    isActive: false
  }));
  const active = {
    ...ended[0],
    id: "active-acknowledged",
    message: "active acknowledged",
    lifecycleStatus: "active",
    currentLevel: 2,
    level: 2,
    isActive: true
  };
  const visible = selectRecentMonitoringEvents([active, ...ended], 8);
  assert.equal(visible.length, 8);
  assert.equal(visible.some((item) => item.id === active.id), true);
  assert.equal(visible.some((item) => item.id === "ended-0"), false);
  assert.equal(visible.some((item) => item.id === "ended-8"), true);
});
test("visual tones encode L3 and active L4 independently of peak history", () => {
  const base = {
    id: "x",
    kind: "alarm",
    level: 3,
    currentLevel: 3,
    peakLevel: 4,
    startTime: "10:00:00",
    endTime: "10:01:00",
    lastTime: "10:01:00",
    message: "event",
    lifecycleStatus: "active",
    ackStatus: "unacknowledged",
    duration: 6e4,
    sampleCount: 2,
    isActive: true
  };
  assert.equal(monitoringEventVisualTone(base), "orange");
  assert.equal(monitoringEventVisualTone({ ...base, currentLevel: 4 }), "red");
});
