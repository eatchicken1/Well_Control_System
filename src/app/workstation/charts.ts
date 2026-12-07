import type { EChartsOption } from 'echarts';
import { formatScale } from './curveScales';
import { baseline, clock, limit, signals, type Bounds, type Frame, type Palette, type Signal, type TimeWindow } from './model';

export const percent = (window: TimeWindow, time: number) => window.start === window.end ? 100
  : (time - window.start) * 100 / (window.end - window.start);

export function track(window: TimeWindow, keys: Signal[], scales: Partial<Record<Signal, Bounds>>, palette: Palette, legend = signals): EChartsOption {
  return {
    animation: false,
    grid: { top: 0, bottom: 0, left: 6, right: 6 },
    xAxis: keys.map(key => {
      const bounds = scales[key] ?? limit(window, key);
      return { type: 'value', min: bounds[0], max: bounds[1],
        axisLabel: { show: false }, axisTick: { show: false }, axisLine: { show: false },
        splitLine: { show: false } };
    }),
    yAxis: { type: 'value', inverse: true, min: 0, max: 100,
      axisLabel: { show: false }, axisTick: { show: false }, axisLine: { show: false },
      splitLine: { show: false } },
    series: keys.map((key, index) => {
      const points: [number | null, number][] = [];
      for (const [i, row] of window.rows.entries()) {
        const prior = window.rows[i - 1];
        if (prior && row.at - prior.at > 30_000) points.push([null, percent(window, (prior.at + row.at) / 2)]);
        points.push([row.values[key], percent(window, row.at)]);
      }
      return { id: key, name: legend[key].label, type: 'line', xAxisIndex: index,
        data: points, connectNulls: false, showSymbol: false, silent: true,
        lineStyle: { color: legend[key].color[palette === 'dark' ? 1 : 0], type: index ? 'dashed' : 'solid', width: index ? 1.25 : 1.55 } };
    }),
  };
}

export function responseTrend(rows: Frame[], palette: Palette, key: 'spp' | 'poolRaw'): EChartsOption {
  const dark = palette === 'dark';
  const axisText = dark ? '#b4c4d1' : '#4b5e6b';
  const points = (value: (row: Frame) => number | null) => rows.flatMap((row, index) => {
    const prior = rows[index - 1];
    return prior && row.at - prior.at > 30_000
      ? [[(row.at + prior.at) / 2, null], [row.at, value(row)]]
      : [[row.at, value(row)]];
  });
  return {
    animation: false,
    grid: { left: 43, right: 12, top: 10, bottom: 22 },
    xAxis: { type: 'time', min: rows.length > 1 ? rows[0]?.at : undefined, max: rows.length > 1 ? rows.at(-1)?.at : undefined,
      axisLabel: { fontSize: 12, color: axisText, formatter: (value: number) => clock(value), hideOverlap: true, showMinLabel: false, showMaxLabel: false },
      axisTick: { show: false }, axisLine: { show: true, lineStyle: { color: dark ? '#3c5364' : '#cbd7df' } } },
    yAxis: { type: 'value', scale: true, splitNumber: 3, axisLabel: { color: axisText, fontSize: 12, formatter: formatScale },
      splitLine: { lineStyle: { color: dark ? '#354a59' : '#d6e0e7' } } },
    tooltip: { trigger: 'axis', backgroundColor: dark ? '#203342' : '#fcfdfe',
      borderColor: dark ? '#3d5362' : '#cbd7df', textStyle: { color: axisText, fontSize: 12 },
      axisPointer: { type: 'line', label: { formatter: params => clock(Number(params.value)) } } },
    series: [
      { name: signals[key].label, type: 'line', showSymbol: rows.length === 1, connectNulls: false,
        data: points(row => row.values[key]), lineStyle: { color: signals[key].color[dark ? 1 : 0], width: 1.8 } },
      ...(key === 'spp' && rows.some(row => baseline(row) !== null) ? [{
        name: '同工况参考', type: 'line' as const, showSymbol: false, connectNulls: false,
        data: points(baseline),
        lineStyle: { type: 'dashed' as const, color: dark ? '#e6b580' : '#91663e', width: 1.3 },
      }] : []),
    ],
  };
}
