import React from 'react';
import { stageClock, formatValue, formatSigned, buildEvidenceComparisonRows } from './eventMeasurements.js';
export { buildParameterProgression, buildEventStages, stageClock } from './eventMeasurements.js';

export function EvidenceComparisonCards({ comparisons = [], trend = [] }) {
  const rows = React.useMemo(() => buildEvidenceComparisonRows(comparisons, trend), [comparisons, trend]);
  if (!rows.length) return <p className="inline-note">该记录未保存可对照的判定统计量，下方仅显示实测曲线。</p>;
  return <section className="evidence-comparisons" aria-label="判定依据与实测对照">
    <div className="evidence-title"><h2>判定依据与实测对照</h2><span className="muted">统计值与单个测点分别展示</span></div>
    {rows.map(row => <article className="param-card" key={row.key}>
      <div className="param-card-head"><b>{row.parameter}</b><span>{row.retained ? '保留证据' : '本次观测'} · {row.observationClock}</span></div>
      <dl className="comparison-values">
        <div><dt>参考值 · {row.referenceLabel}</dt><dd>{formatValue({}, row.referenceValue)} <small>{row.unit}</small></dd><p>{row.referenceWindow}</p></div>
        <div><dt>判定用值 · {row.observedLabel}</dt><dd>{formatValue({}, row.observedValue)} <small>{row.unit}</small></dd><p>{row.observedWindow}</p></div>
        <div><dt>{row.basis === 'post_stop_window' ? '超出判定阈值' : '相对参考差值'}</dt><dd>{formatSigned({}, row.change)} <small>{row.deltaUnit}</small></dd><p>按上述统计口径比较</p></div>
        <div><dt>同刻测点 · {row.rawLabel}</dt><dd>{formatValue({}, row.rawValue)} <small>{row.unit}</small></dd><p>{row.rawValue == null ? '当前分段无同量测点' : '与统计用值独立核对'}</p></div>
      </dl>
    </article>)}
  </section>;
}

export function ParameterProgressionCards({ progression = [] }) {
  if (!progression.length) return <div className="inline-note">暂无可比较的参数测点</div>;
  return <div className="param-progression">{progression.map(item => {
    const c = item.channel;
    return <section className="param-card" key={c.key} aria-label={`${c.label}窗口测量统计`}>
      <div className="param-card-head"><b>{c.label}</b><span className="param-card-unit">{c.unit}</span></div>
      <dl className="param-card-values">
        <div><dt>首次测量 · {item.first.clock}</dt><dd>{formatValue(c, item.baseline)}</dd></div>
        <div><dt>末次测量 · {item.lastPoint?.clock || '—'}</dt><dd>{formatValue(c, item.last)}</dd></div>
        <div><dt>首末测点净变</dt><dd>{formatSigned(c, item.net)} <small>{c.deltaUnit}</small></dd></div>
        <div><dt>实测范围</dt><dd>{formatValue(c, item.minimum)}–{formatValue(c, item.maximum)}</dd></div>
      </dl>
      {item.gaps > 0 && <p className="muted micro">存在 {item.gaps} 处测点间隔超过 30 秒，分段显示变化。</p>}
      {item.phases.length > 0 && <details className="param-phase-details"><summary>分段变化 · {item.phases.length} 段</summary><table className="param-phase-table"><thead><tr><th>测量时段</th><th>变化量</th><th>平均变化率</th></tr></thead>
        <tbody>{item.phases.map((phase, index) => <tr key={index}>
          <td>{phase.startClock}–{phase.endClock}</td><td>{formatSigned(c, phase.delta)} {c.deltaUnit}</td>
          <td>{formatSigned(c, phase.ratePerMin)} {c.deltaUnit}/min</td>
        </tr>)}</tbody></table></details>}
    </section>;
  })}</div>;
}

export function EventStagesList({ stages = [], limit = 12 }) {
  if (!stages.length) return <div className="inline-note">暂无事件状态记录</div>;
  return <div className="timeline">{stages.slice(0, limit).map(stage => <p key={stage.key}>
    <b>{stageClock(stage.time)}</b><span>{stage.text}{stage.level !== null ? ` · L${stage.level}` : ''}</span>
  </p>)}</div>;
}
