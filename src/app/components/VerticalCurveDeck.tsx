import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BackendLevel, FlowDataPoint, PressureDataPoint, ThresholdSettings } from '../context/WellControlContext';
import { outletDisplayLabel, outletDisplayUnit } from '../lib/telemetryContract';
import { parseSourceDateMs } from '../lib/sourceTime';
import { useIsDarkMode } from '../hooks/useChartTheme';

interface VerticalCurveDeckProps {
  flowData: FlowDataPoint[];
  pressureData: PressureDataPoint[];
  thresholds: ThresholdSettings;
  wellDepth?: number;
  currentDepth?: number | null;
  outletSemantic?: string;
  outletUnit?: string;
  isStopped?: boolean;
  compact?: boolean;
  fillViewport?: boolean;
}

interface CurvePoint {
  time: string;
  timestampMs?: number;
  depth: number;
  bitDepth: number;
  level: BackendLevel;
  eventId?: string | null;
  values: Record<string, number | null>;
}

interface TrackCurve {
  key: string;
  label: string;
  unit: string;
  color: string;
  range: [number, number];
  baseline?: number;
  warning?: number;
  critical?: number;
}

interface TrackConfig {
  title: string;
  subtitle?: string;
  width?: string;
  curves: TrackCurve[];
}

interface TrackHover {
  x: number;
  y: number;
  index: number;
  clientX: number;
  clientY: number;
}

interface AdaptiveRangeOptions {
  paddingRatio?: number;
  minSpan?: number;
  clampMin?: number;
  clampMax?: number;
  referenceValues?: Array<number | undefined>;
}

const AXIS_WIDTH = 108;
const MOBILE_AXIS_WIDTH = 94;
const MAX_RENDER_POINTS = 1800;
const PAD = { top: 10, right: 10, bottom: 12, left: 10 };
const COMPACT_PAD = { top: 8, right: 8, bottom: 8, left: 8 };
const MOBILE_PAD = { top: 7, right: 6, bottom: 7, left: 6 };

const CANVAS_PALETTE = {
  light: {
    bg: '#f6fafc',
    plot: '#fbfdff',
    header: '#eef4f7',
    divider: '#b9c8d4',
    title: '#1f2f46',
    empty: '#64748b',
    grid: 'rgba(148, 163, 184, 0.22)',
    gridMajor: 'rgba(100, 116, 139, 0.24)',
    ruler: '#cbd7e1',
    rulerMajor: '#64748b',
    rulerMinor: '#cbd7e1',
    axisText: '#475569',
    depth: '#0f766e',
    cursor: 'rgba(15, 23, 42, 0.36)',
    pointStroke: '#ffffff',
    underlay: 'transparent',
  },
  dark: {
    bg: '#081120',
    plot: '#081120',
    header: '#111827',
    divider: '#334155',
    title: '#e2e8f0',
    empty: '#64748b',
    grid: 'rgba(148, 163, 184, 0.12)',
    gridMajor: 'rgba(148, 163, 184, 0.18)',
    ruler: '#475569',
    rulerMajor: '#64748b',
    rulerMinor: '#334155',
    axisText: '#94a3b8',
    depth: '#5eead4',
    cursor: 'rgba(226, 232, 240, 0.24)',
    pointStroke: '#020617',
    underlay: 'transparent',
  },
};

function finite(value: unknown, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function fmt(value: number, digits = 1) {
  if (!Number.isFinite(value)) return '--';
  if (Math.abs(value) >= 100) return value.toFixed(0);
  return value.toFixed(digits).replace(/\.?0+$/, '');
}

function fmtWithUnit(value: number, digits: number, unit: string) {
  const formatted = fmt(value, digits);
  return formatted === '--' ? formatted : `${formatted} ${unit}`;
}

function fmtDepth(value: number) {
  return Number.isFinite(value) ? value.toFixed(0) : '--';
}

function fmtDepthWithUnit(value: number) {
  const formatted = fmtDepth(value);
  return formatted === '--' ? formatted : `${formatted}m`;
}

function timeLabel(value: string) {
  const parts = value.split(':');
  return parts.length >= 3 ? `${parts[0]}:${parts[1]}:${parts[2]}` : value;
}

function rangeTicks(range?: [number, number]) {
  if (!range) return [];
  const [min, max] = range;
  return [min, (min + max) / 2, max];
}

function TrackHeader({ config, isAxis, latest }: { config: TrackConfig; isAxis?: boolean; latest?: CurvePoint }) {
  const primaryCurve = config.curves[0];
  const accentColor = isAxis ? '#0f766e' : primaryCurve?.color || '#64748b';

  return (
    <div className={`vertical-lane-header ${isAxis ? 'vertical-lane-header-axis' : ''}`} style={{ borderTopColor: accentColor }}>
      <div className="vertical-lane-title" title={config.title}>{config.title}</div>
      {isAxis ? (
        <div className="vertical-axis-caption">时间向下 · 井深 / 钻头深度</div>
      ) : (
        <div className="vertical-curve-key-list">
          {config.curves.map((curve) => {
            const ticks = rangeTicks(curve.range);
            return (
              <div className="vertical-curve-key" key={curve.key} style={{ borderLeftColor: curve.color }}>
                <div className="vertical-curve-key-main">
                  <span className="vertical-curve-key-name" title={curve.label}>{curve.label}</span>
                  <strong style={{ color: curve.color }}>{latest ? (latest.values[curve.key] !== null && latest.values[curve.key] !== undefined ? fmt(latest.values[curve.key] as number) : '--') : '--'}</strong>
                  <span className="vertical-curve-key-unit" style={{ color: curve.color }}>{curve.unit}</span>
                </div>
                <div className="vertical-lane-scale" aria-hidden="true">
                  {ticks.map((tick, index) => <span key={index}>{fmt(tick)}</span>)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function niceStep(roughStep: number) {
  if (!Number.isFinite(roughStep) || roughStep <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;

  if (normalized <= 1) return magnitude;
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 2.5) return 2.5 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

function niceRange(values: (number | null | undefined)[], fallback: [number, number], options: AdaptiveRangeOptions = {}): [number, number] {
  const finiteValues = values.filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
  if (finiteValues.length === 0) return fallback;

  let min = Math.min(...finiteValues);
  let max = Math.max(...finiteValues);
  let span = max - min;
  const midpoint = (min + max) / 2;
  const baseMinSpan = options.minSpan ?? Math.max(Math.abs(midpoint) * 0.15, (fallback[1] - fallback[0]) * 0.05, 1);

  if (span < baseMinSpan) {
    const halfSpan = baseMinSpan / 2;
    min = midpoint - halfSpan;
    max = midpoint + halfSpan;
    span = max - min;
  }

  const referenceWindow = Math.max(span, baseMinSpan);
  (options.referenceValues ?? []).forEach((value) => {
    if (value === undefined || !Number.isFinite(value)) return;
    if (value < min - referenceWindow || value > max + referenceWindow) return;
    min = Math.min(min, value);
    max = Math.max(max, value);
  });

  span = Math.max(max - min, baseMinSpan);
  const pad = span * (options.paddingRatio ?? 0.18);
  let paddedMin = min - pad;
  let paddedMax = max + pad;

  if (Number.isFinite(options.clampMin)) paddedMin = Math.max(options.clampMin as number, paddedMin);
  if (Number.isFinite(options.clampMax)) paddedMax = Math.min(options.clampMax as number, paddedMax);
  if (paddedMax - paddedMin < baseMinSpan) {
    const center = (paddedMin + paddedMax) / 2;
    const halfSpan = baseMinSpan / 2;
    paddedMin = center - halfSpan;
    paddedMax = center + halfSpan;
    if (Number.isFinite(options.clampMin)) paddedMin = Math.max(options.clampMin as number, paddedMin);
    if (Number.isFinite(options.clampMax)) paddedMax = Math.min(options.clampMax as number, paddedMax);
  }

  const step = niceStep((paddedMax - paddedMin) / 2);
  const niceMin = Math.floor(paddedMin / step) * step;
  const niceMax = Math.ceil(paddedMax / step) * step;
  return niceMax > niceMin ? [niceMin, niceMax] : fallback;
}

function useNarrowViewport() {
  const [isNarrow, setIsNarrow] = useState(false);

  useEffect(() => {
    const update = () => setIsNarrow(window.innerWidth < 640);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return isNarrow;
}

function buildTrackData(flowData: FlowDataPoint[], pressureData: PressureDataPoint[], wellDepth = 3200, currentDepth: number | null = 3200): CurvePoint[] {
  const maxLength = Math.max(flowData.length, pressureData.length);
  if (maxLength === 0) return [];
  const currentBitDepth = Number.isFinite(currentDepth) ? currentDepth as number : wellDepth;
  return Array.from({ length: maxLength }).map((_, index) => {
    const flow = flowData[Math.max(0, index - (maxLength - flowData.length))];
    const pressure = pressureData[Math.max(0, index - (maxLength - pressureData.length))];
    const flowIn = flow?.flowIn ?? null;
    const flowOut = flow?.flowOut ?? null;
    const pitVolume = flow?.pitVolume ?? null;
    const casingPressure = pressure?.casingPressure ?? null;
    const drillPipePressure = pressure?.drillPipePressure ?? null;
    const spp = pressure?.spp ?? null;
    const totalSpm = flow?.totalSpm ?? null;
    const totalGas = flow?.totalGas ?? null;
    const hookLoad = flow?.hookLoad ?? null;
    const wob = flow?.wob ?? null;
    const rop = flow?.rop ?? null;
    const rpm = flow?.rpm ?? null;
    const torque = flow?.torque ?? null;
    const bitDepth = finite(flow?.bitDepth, currentBitDepth);
    const frameWellDepth = finite(flow?.wellDepth, wellDepth);
    const level = (flow?.backendLevel ?? pressure?.backendLevel ?? 0) as BackendLevel;

    return {
      time: flow?.time || pressure?.time || '',
      timestampMs: flow?.timestampMs ?? pressure?.timestampMs,
      depth: frameWellDepth,
      bitDepth,
      level,
      eventId: flow?.eventId ?? pressure?.eventId ?? null,
      values: {
        flowIn,
        flowOut,
        pitVolume,
        casingPressure,
        drillPipePressure,
        spp,
        totalSpm,
        totalGas,
        hookLoad,
        wob,
        rop,
        rpm,
        torque,
      },
    };
  });
}

function curvePointPriority(point: CurvePoint, previous?: CurvePoint) {
  const eventWeight = point.level >= 4 ? 1_000_000 : point.level >= 2 ? 500_000 : point.eventId ? 100_000 : 0;
  if (!previous) return eventWeight;
  const changeWeight = Object.keys(point.values).reduce((sum, key) => {
    const current = point.values[key];
    const prior = previous.values[key];
    return (current !== null && current !== undefined && Number.isFinite(current) &&
            prior !== null && prior !== undefined && Number.isFinite(prior))
      ? sum + Math.abs(current - prior) : sum;
  }, 0);
  return eventWeight + changeWeight;
}

function downsampleCurvePoints(points: CurvePoint[], maxPoints = MAX_RENDER_POINTS) {
  if (points.length <= maxPoints) return points;
  if (maxPoints < 3) return points.slice(-maxPoints);

  const sampled: CurvePoint[] = [points[0]];
  const bucketCount = maxPoints - 2;
  const bucketSize = (points.length - 2) / bucketCount;

  for (let bucket = 0; bucket < bucketCount; bucket += 1) {
    const start = Math.max(1, Math.floor(1 + bucket * bucketSize));
    const end = Math.min(points.length - 1, Math.floor(1 + (bucket + 1) * bucketSize));
    let bestIndex = start;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (let index = start; index < end; index += 1) {
      const score = curvePointPriority(points[index], points[index - 1]);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }

    const bestPoint = points[bestIndex];
    if (bestPoint && sampled[sampled.length - 1] !== bestPoint) sampled.push(bestPoint);
  }

  const lastPoint = points[points.length - 1];
  if (sampled[sampled.length - 1] !== lastPoint) sampled.push(lastPoint);
  return sampled;
}

interface FrameLevelBand {
  startIndex: number;
  endIndex: number;
  startTimeMs?: number;
  endTimeMs?: number;
}

function curvePointTimeMs(point: CurvePoint) {
  if (Number.isFinite(point.timestampMs)) return Number(point.timestampMs);
  return parseSourceDateMs(point.time) ?? Number.NaN;
}

/**
 * Build mutually exclusive runs from frame-level levels. We intentionally do
 * not bridge over another level: a L1→L2 transition must never be painted as
 * one continuous L1 band underneath the L2 band.
 */
function buildFrameLevelBands(points: CurvePoint[], level: number): FrameLevelBand[] {
  const bands: FrameLevelBand[] = [];
  let startIndex = -1;
  let endIndex = -1;
  points.forEach((point, index) => {
    if (point.level === level) {
      if (startIndex < 0) startIndex = index;
      endIndex = index;
      return;
    }
    if (startIndex >= 0) {
      bands.push({
        startIndex,
        endIndex,
        startTimeMs: curvePointTimeMs(points[startIndex]),
        endTimeMs: curvePointTimeMs(points[endIndex]),
      });
      startIndex = -1;
      endIndex = -1;
    }
  });
  if (startIndex >= 0) {
    bands.push({
      startIndex,
      endIndex,
      startTimeMs: curvePointTimeMs(points[startIndex]),
      endTimeMs: curvePointTimeMs(points[endIndex]),
    });
  }
  return bands;
}

function projectFrameBandToRenderedPoints(band: FrameLevelBand, sourcePoints: CurvePoint[], renderedPoints: CurvePoint[]) {
  const renderedTimes = renderedPoints.map(curvePointTimeMs);
  if (Number.isFinite(band.startTimeMs) && Number.isFinite(band.endTimeMs) && renderedTimes.some(Number.isFinite)) {
    let start = renderedTimes.findIndex((time) => Number.isFinite(time) && time >= (band.startTimeMs as number));
    let end = renderedTimes.findLastIndex((time) => Number.isFinite(time) && time <= (band.endTimeMs as number));
    if (start < 0) start = 0;
    if (end < 0) end = renderedPoints.length - 1;
    return { start: Math.max(0, start), end: Math.max(start, Math.min(renderedPoints.length - 1, end)) };
  }

  const sourceLast = Math.max(1, sourcePoints.length - 1);
  const renderedLast = Math.max(1, renderedPoints.length - 1);
  return {
    start: Math.round((band.startIndex / sourceLast) * renderedLast),
    end: Math.round((band.endIndex / sourceLast) * renderedLast),
  };
}

function VerticalTrack({
  config,
  points,
  backgroundPoints,
  showAxis,
  isDark,
  compact = false,
  mobileDense = false,
  fillViewport = false,
}: {
  config: TrackConfig;
  points: CurvePoint[];
  backgroundPoints: CurvePoint[];
  showAxis?: boolean;
  isDark: boolean;
  compact?: boolean;
  mobileDense?: boolean;
  fillViewport?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sizeTick, setSizeTick] = useState(0);
  const [hover, setHover] = useState<TrackHover | null>(null);
  const isAxis = config.curves.length === 0;
  const palette = isDark ? CANVAS_PALETTE.dark : CANVAS_PALETTE.light;
  const pad = mobileDense ? MOBILE_PAD : compact ? COMPACT_PAD : PAD;

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!parent || typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setSizeTick((tick) => tick + 1));
    });
    observer.observe(parent);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const scaledW = Math.max(1, Math.round(w * dpr));
    const scaledH = Math.max(1, Math.round(h * dpr));
    canvas.width = scaledW;
    canvas.height = scaledH;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(scaledW / w, scaledH / h);
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = palette.plot;
    ctx.fillRect(0, 0, w, h);

    if (points.length < 2) {
      ctx.fillStyle = palette.empty;
      ctx.font = `${mobileDense ? '800 10px' : '800 12px'} 'Noto Sans SC Variable', 'Noto Sans SC', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('等待数据', w / 2, h / 2);
      return;
    }

    const plotX = pad.left;
    const plotY = pad.top;
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;
    const yForIndex = (index: number) => plotY + (index / (points.length - 1)) * plotH;
    const latest = points[points.length - 1];

    const levelBands: Record<1 | 2 | 3 | 4, { fill: string; edge: string }> = {
      1: { fill: isDark ? 'rgba(250, 204, 21, 0.08)' : 'rgba(253, 230, 138, 0.10)', edge: isDark ? 'rgba(250, 204, 21, 0.45)' : 'rgba(202, 138, 4, 0.42)' },
      2: { fill: isDark ? 'rgba(251, 146, 60, 0.18)' : 'rgba(251, 146, 60, 0.22)', edge: isDark ? 'rgba(251, 146, 60, 0.68)' : 'rgba(234, 88, 12, 0.64)' },
      3: { fill: isDark ? 'rgba(248, 113, 113, 0.20)' : 'rgba(248, 113, 113, 0.24)', edge: isDark ? 'rgba(248, 113, 113, 0.74)' : 'rgba(220, 38, 38, 0.68)' },
      4: { fill: isDark ? 'rgba(190, 24, 93, 0.24)' : 'rgba(190, 24, 93, 0.18)', edge: isDark ? 'rgba(244, 63, 94, 0.84)' : 'rgba(190, 24, 93, 0.76)' },
    };
    (Object.keys(levelBands).map(Number) as Array<1 | 2 | 3 | 4>).forEach((level) => {
      const colors = levelBands[level];
      buildFrameLevelBands(backgroundPoints, level).forEach((band) => {
        const projected = projectFrameBandToRenderedPoints(band, backgroundPoints, points);
        const y1 = yForIndex(projected.start);
        const y2 = yForIndex(Math.min(points.length - 1, projected.end + 1));
        const height = Math.max(2, y2 - y1);
        ctx.fillStyle = colors.fill;
        ctx.fillRect(plotX, y1, plotW, height);
        ctx.strokeStyle = colors.edge;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(plotX, y1 + 0.5);
        ctx.lineTo(plotX + plotW, y1 + 0.5);
        ctx.stroke();
      });
    });

    ctx.lineWidth = 0.7;
    for (let i = 0; i <= 6; i += 1) {
      const y = plotY + (plotH * i) / 6;
      ctx.strokeStyle = i % 3 === 0 ? palette.gridMajor : palette.grid;
      ctx.beginPath();
      ctx.moveTo(plotX, y);
      ctx.lineTo(plotX + plotW, y);
      ctx.stroke();
    }
    for (let i = 0; i <= 4; i += 1) {
      const x = plotX + (plotW * i) / 4;
      ctx.strokeStyle = i % 2 === 0 ? palette.gridMajor : palette.grid;
      ctx.beginPath();
      ctx.moveTo(x, plotY);
      ctx.lineTo(x, plotY + plotH);
      ctx.stroke();
    }

    config.curves.forEach((curve, curveIndex) => {
      const [min, max] = curve.range;
      const inRange = (value?: number) => Number.isFinite(value) && (value as number) >= min && (value as number) <= max;
      const xForValue = (value: number) => {
        const clamped = Math.max(min, Math.min(max, value));
        return plotX + ((clamped - min) / (max - min)) * plotW;
      };

      if (inRange(curve.baseline)) {
        const baseX = xForValue(curve.baseline as number);
        ctx.strokeStyle = curve.color;
        ctx.globalAlpha = 0.3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(baseX, plotY);
        ctx.lineTo(baseX, plotY + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      if (inRange(curve.warning)) {
        const warnX = xForValue(curve.warning as number);
        ctx.strokeStyle = '#f59e0b';
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(warnX, plotY);
        ctx.lineTo(warnX, plotY + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      if (inRange(curve.critical)) {
        const critX = xForValue(curve.critical as number);
        ctx.strokeStyle = '#dc2626';
        ctx.globalAlpha = 0.56;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(critX, plotY);
        ctx.lineTo(critX, plotY + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let drawing = false;
      points.forEach((point, index) => {
        const val = point.values[curve.key];
        if (val === null || val === undefined || !Number.isFinite(val)) {
          drawing = false;
          return;
        }
        const x = xForValue(val);
        const y = yForIndex(index);
        if (!drawing) {
          ctx.moveTo(x, y);
          drawing = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.strokeStyle = curve.color;
      ctx.lineWidth = curveIndex === 0 ? 2.15 : 1.8;
      ctx.stroke();

      const latestVal = latest.values[curve.key];
      if (latestVal !== null && latestVal !== undefined && Number.isFinite(latestVal)) {
        const latestX = xForValue(latestVal);
        const latestY = yForIndex(points.length - 1);
        ctx.fillStyle = curve.color;
        ctx.beginPath();
        ctx.arc(latestX, latestY, curveIndex === 0 ? 3.5 : 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = palette.pointStroke;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    });

    const cursorY = yForIndex(points.length - 1);
    ctx.strokeStyle = palette.cursor;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, cursorY);
    ctx.lineTo(w, cursorY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (showAxis) {
      const labelHeight = mobileDense ? 38 : 44;
      const minGap = mobileDense ? 52 : 58;
      const rulerX = w - 10;
      const labelW = Math.max(72, w - 24);
      const tickIndices = [0, 0.25, 0.5, 0.75, 1].map((ratio) =>
        Math.min(points.length - 1, Math.round((points.length - 1) * ratio)),
      );
      const latestIndex = points.length - 1;
      const latestTickY = yForIndex(latestIndex);
      const latestLabelY = Math.min(plotY + plotH - labelHeight - 4, Math.max(plotY + 4, latestTickY - labelHeight / 2));
      const placed: number[] = [];

      ctx.strokeStyle = palette.ruler;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rulerX, plotY);
      ctx.lineTo(rulerX, plotY + plotH);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      tickIndices.forEach((index) => {
        const point = points[index];
        const tickY = yForIndex(index);
        const y = Math.min(plotY + plotH - labelHeight - 4, Math.max(plotY + 4, tickY - labelHeight / 2));
        const isLatest = index === latestIndex;
        // Reserve the bottom label for the newest sample. On short panels the
        // 75% tick can otherwise claim the same vertical slot and the final
        // timestamp disappears entirely.
        if (!isLatest && (Math.abs(latestLabelY - y) < minGap || placed.some((previousY) => Math.abs(previousY - y) < minGap))) return;
        placed.push(y);

        ctx.strokeStyle = palette.rulerMinor;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(rulerX - 8, tickY);
        ctx.lineTo(rulerX, tickY);
        ctx.stroke();

        ctx.fillStyle = palette.axisText;
        ctx.font = `${mobileDense ? '8.5px' : '9.5px'} 'JetBrains Mono', monospace`;
        ctx.fillText(timeLabel(point.time) || '--:--', 14, y + 5);
        ctx.fillStyle = palette.depth;
        ctx.font = `700 ${mobileDense ? '8.5px' : '9.5px'} 'JetBrains Mono', monospace`;
        ctx.fillText(`井深 ${fmtDepthWithUnit(point.depth)}`, 14, y + (mobileDense ? 17 : 19));
        ctx.fillStyle = palette.axisText;
        ctx.font = `700 ${mobileDense ? '8px' : '9px'} 'JetBrains Mono', monospace`;
        ctx.fillText(`钻头 ${fmtDepthWithUnit(point.bitDepth)}`, 14, y + (mobileDense ? 27 : 31));
      });
    }
  }, [backgroundPoints, config, points, showAxis, palette, compact, mobileDense, pad, sizeTick]);

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || points.length < 1) return;
    const rect = canvas.getBoundingClientRect();
    const y = event.clientY - rect.top;
    const plotH = Math.max(1, rect.height - pad.top - pad.bottom);
    const ratio = Math.max(0, Math.min(1, (y - pad.top) / plotH));
    const index = Math.round(ratio * Math.max(0, points.length - 1));
    setHover({ x: event.clientX - rect.left, y: event.clientY - rect.top, clientX: event.clientX, clientY: event.clientY, index });
  };

  const hoverPoint = hover ? points[hover.index] : null;
  const tooltipX = hover ? Math.min(hover.clientX + 12, window.innerWidth - 190) : 0;
  const tooltipY = hover ? Math.min(hover.clientY + 12, window.innerHeight - 150) : 0;

  const latest = points.at(-1);
  const flexValue = fillViewport
    ? isAxis
      ? `0 0 ${mobileDense ? 76 : 92}px`
      : '1 1 0px'
    : config.width || '1 1 122px';
  const basisMatch = /(\d+(?:\.\d+)?)px$/.exec(flexValue);
  const basisWidth = basisMatch ? Number(basisMatch[1]) : 122;
  const laneMinWidth = fillViewport
    ? isAxis
      ? mobileDense ? 76 : 92
      : mobileDense ? 60 : 88
    : isAxis
      ? mobileDense ? MOBILE_AXIS_WIDTH : AXIS_WIDTH
      : mobileDense ? Math.max(104, basisWidth) : Math.max(118, basisWidth);

  return (
    <div
      className="vertical-lane h-full overflow-hidden"
      data-axis={isAxis ? 'true' : undefined}
      style={{ flex: flexValue, minWidth: `${laneMinWidth}px` }}
    >
      <TrackHeader config={config} isAxis={isAxis} latest={latest} />
      <div className="vertical-lane-canvas relative">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          role="img"
          aria-label={`${isAxis ? '时间井深轴' : config.title}，当前样本 ${points.length} 条`}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHover(null)}
        />
        {hoverPoint ? createPortal(
          <div className="vertical-lane-tooltip vertical-lane-tooltip-fixed" style={{ left: tooltipX, top: tooltipY }}>
            <div className="font-semibold">{timeLabel(hoverPoint.time)}</div>
            {isAxis ? (
              <>
                <div>井深 {fmtDepthWithUnit(hoverPoint.depth)}</div>
                <div>钻头 {fmtDepthWithUnit(hoverPoint.bitDepth)}</div>
              </>
            ) : config.curves.map((curve) => (
              <div key={curve.key} className="flex items-center justify-between gap-3">
                <span>{curve.label}</span>
                <span className="tabular-nums">{hoverPoint.values[curve.key] !== null && hoverPoint.values[curve.key] !== undefined ? fmtWithUnit(hoverPoint.values[curve.key] as number, 1, curve.unit) : '--'}</span>
              </div>
            ))}
          </div>,
          document.body,
        ) : null}
      </div>
    </div>
  );
}

function AxisLane({ points, compact, mobileDense }: { points: CurvePoint[]; compact?: boolean; mobileDense?: boolean }) {
  const isDark = useIsDarkMode();
  return (
    <VerticalTrack
      config={{
        title: '时间/井深',
        width: mobileDense ? `0 0 ${MOBILE_AXIS_WIDTH}px` : `0 0 ${AXIS_WIDTH}px`,
        curves: [],
      }}
      points={points}
      backgroundPoints={points}
      isDark={isDark}
      showAxis
      compact={compact}
      mobileDense={mobileDense}
      fillViewport
    />
  );
}

export function VerticalCurveDeck({
  flowData,
  pressureData,
  thresholds,
  wellDepth,
  currentDepth,
  outletSemantic,
  outletUnit,
  isStopped = false,
  compact = false,
  fillViewport = false,
}: VerticalCurveDeckProps) {
  const isDark = useIsDarkMode();
  const mobileDense = useNarrowViewport() && compact;
  const fillTracks = fillViewport && !mobileDense;
  const points = useMemo(() => buildTrackData(flowData, pressureData, wellDepth ?? currentDepth ?? 3200, currentDepth), [flowData, pressureData, wellDepth, currentDepth]);
  const renderPoints = useMemo(() => downsampleCurvePoints(points), [points]);
  const pitVolumeValues = points.map((point) => point.values.pitVolume);
  const flowValues = points.flatMap((point) => [point.values.flowIn, point.values.flowOut]);
  const casingValues = points.map((point) => point.values.casingPressure);
  const sppValues = points.map((point) => point.values.spp);
  const spmValues = points.map((point) => point.values.totalSpm);
  const gasValues = points.map((point) => point.values.totalGas);
  const hookValues = points.map((point) => point.values.hookLoad);
  const wobValues = points.map((point) => point.values.wob);
  const ropValues = points.map((point) => point.values.rop);
  const rpmValues = points.map((point) => point.values.rpm);
  const torqueValues = points.map((point) => point.values.torque);

  const tracks: TrackConfig[] = [
    {
      title: '流量',
      width: '1.15 1 150px',
      curves: [
        { key: 'flowOut', label: outletDisplayLabel(outletSemantic), unit: outletDisplayUnit(outletSemantic, outletUnit), color: '#dc2626', range: niceRange(flowValues, [0, 100], { clampMin: 0 }) },
        { key: 'flowIn', label: '入口流量', unit: 'L/s', color: '#2563eb', range: niceRange(flowValues, [0, 100], { clampMin: 0 }) },
      ],
    },
    {
      title: '池体积',
      width: '1 1 136px',
      curves: [
        { key: 'pitVolume', label: '总池体积', unit: 'm3', color: '#0891b2', range: niceRange(pitVolumeValues, [0, 160], { paddingRatio: 0.08, minSpan: 2, clampMin: 0 }) },
      ],
    },
    {
      title: '压力',
      width: '1 1 142px',
      curves: [
        { key: 'spp', label: '立压', unit: 'MPa', color: '#0f766e', range: niceRange(sppValues, [0, 25], { clampMin: 0 }) },
        { key: 'casingPressure', label: '套压', unit: 'MPa', color: '#ea580c', range: niceRange(casingValues, [0, thresholds.casingPressureWarning + 0.8], { clampMin: 0, referenceValues: [thresholds.casingPressureWarning] }), warning: thresholds.casingPressureWarning },
      ],
    },
    {
      title: '钻进载荷',
      width: '1.08 1 148px',
      curves: [
        { key: 'hookLoad', label: '大钩负荷', unit: 'kN', color: '#475569', range: niceRange(hookValues, [180, 340], { clampMin: 0 }) },
        { key: 'wob', label: '钻压', unit: 'kN', color: '#16a34a', range: niceRange(wobValues, [0, 180], { clampMin: 0 }) },
      ],
    },
    {
      title: '钻进参数',
      width: '1.12 1 154px',
      curves: [
        { key: 'rop', label: '机械钻速', unit: 'm/min', color: '#65a30d', range: niceRange(ropValues, [0, 30], { clampMin: 0, minSpan: 1 }) },
        { key: 'rpm', label: '转盘转速', unit: 'rpm', color: '#ca8a04', range: niceRange(rpmValues, [0, 120], { clampMin: 0, minSpan: 5 }) },
        { key: 'torque', label: '扭矩', unit: 'kN·m', color: '#d97706', range: niceRange(torqueValues, [0, 40], { clampMin: 0, minSpan: 2 }) },
      ],
    },
    {
      title: '泵冲',
      width: '0.78 1 104px',
      curves: [
        { key: 'totalSpm', label: '总泵冲', unit: 'spm', color: '#7c3aed', range: niceRange(spmValues, [0, 96], { clampMin: 0, minSpan: 5 }) },
      ],
    },
    {
      title: '气测',
      width: '0.84 1 108px',
      curves: [
        { key: 'totalGas', label: '全烃', unit: '%', color: '#16a34a', range: niceRange(gasValues, [0, 3.6], { clampMin: 0, referenceValues: [1.5, 2.8] }), warning: 1.5, critical: 2.8 },
      ],
    },
  ];

  const displayTracks = mobileDense
    ? tracks
      .filter((track) => ['流量', '池体积', '压力', '钻进载荷', '钻进参数', '泵冲', '气测'].includes(track.title))
      .map((track) => ({ ...track, width: '0 0 128px' }))
    : tracks.map((track) => (fillViewport ? { ...track, width: '1 1 0px' } : track));

  return (
    <div
      className="vertical-curve-deck relative flex h-full min-h-[360px] flex-col overflow-hidden rounded-md border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950"
      data-fill-viewport={fillTracks ? 'true' : undefined}
    >
      <div className={`vertical-curve-body flex min-h-0 flex-1 overflow-y-hidden ${fillTracks ? 'overflow-x-hidden' : 'overflow-x-auto'}`}>
        <AxisLane points={renderPoints} compact={compact} mobileDense={mobileDense} />
        {displayTracks.map((track) => (
          <VerticalTrack
            key={track.title}
            config={track}
            points={renderPoints}
            backgroundPoints={points}
            isDark={isDark}
            compact={compact}
            mobileDense={mobileDense}
            fillViewport={fillTracks}
          />
        ))}
      </div>
      {points.length < 2 && (
        <div
          className="pointer-events-none absolute inset-x-4 bottom-4 rounded-md border border-slate-300 bg-white/96 p-3 text-slate-700 shadow-lg shadow-slate-900/10 backdrop-blur dark:border-slate-700 dark:bg-slate-950/90 dark:text-slate-200"
          role="status"
          aria-live="polite"
        >
          <div className="text-sm">{isStopped ? '监测已停' : '等待采样'}</div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isStopped ? '当前井已手动停止监测；保留历史点位，重新启动后继续刷新趋势曲线。' : '启动监测并收到至少 2 条样本后生成趋势曲线。'}
          </div>
        </div>
      )}
    </div>
  );
}
