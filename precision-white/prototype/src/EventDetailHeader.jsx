import React from 'react';
import { ArrowLeft, Clock, CheckCircle, Check } from '@phosphor-icons/react';

const levelNames = ['无告警', '观察', '预警', '告警', '高风险'];
export function EventDetailHeader({ title, well, eventId, currentLevel, peakLevel, status, duration, depth, acknowledged, manualStatus, canAcknowledge, onBack, onReplay, onAcknowledge }) {
  return <>
    <div className="event-breadcrumb">
      <button className="back" onClick={onBack}><ArrowLeft size={15}/>报警与事件</button>
      <span className="event-reference" title={eventId}>事件编号 <code>{eventId || '—'}</code></span>
    </div>
    <div className="event-detail-heading">
      <div className="event-detail-title"><div className="eyebrow">{well} <span>/</span> 事件详情</div><h1>{title}</h1></div>
      <div className="actions">
        <button onClick={onReplay}><Clock size={16}/>回放事件</button>
        <button className="primary" disabled={acknowledged || !canAcknowledge} title={!canAcknowledge ? '事件记录暂不可提交复核' : undefined} onClick={onAcknowledge}>
          {acknowledged ? <Check size={16}/> : <CheckCircle size={16}/>}{acknowledged ? '已人工确认' : '确认已知悉'}
        </button>
      </div>
    </div>
    <dl className="event-summary-strip" aria-label="事件关键状态">
      <div><dt>当前告警</dt><dd><span className={`badge l${currentLevel}`}>L{currentLevel} {levelNames[currentLevel]}</span><span className="event-lifecycle">{status}</span></dd></div>
      <div><dt>历史最高</dt><dd><span className={`badge l${peakLevel}`}>L{peakLevel} {levelNames[peakLevel]}</span></dd></div>
      <div><dt>事件历时</dt><dd>{duration}</dd></div>
      <div><dt>人工确认</dt><dd className={acknowledged ? 'event-reviewed' : ''}>{acknowledged ? '已确认' : manualStatus}</dd></div>
      <div><dt>事件测量井深</dt><dd>{depth} <small>m</small></dd></div>
    </dl>
  </>;
}
