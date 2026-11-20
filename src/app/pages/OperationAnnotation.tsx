import { Download, Eye, FileInput, LockKeyhole, Save, Scissors, Upload, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CONFIDENCE_VALUES, EVIDENCE_QUALITY_VALUES, MANUAL_OPERATION_KINDS, MANUAL_STRING_MOTIONS, annotationsFromCsv, annotationsToCsv,
  canCreateBlindSegment, canMutateBlindTopology, canShowFutureNet, createBlindAnnotation, createRevealAuditEvent, effectiveAnnotation, isReviewRevealed, primaryBlindRecords, reviseAfterReveal,
  validateBlindDataset, validateBlindWindowCompletion,
  type BlindAnnotationInput, type BlindDataset, type BlindReviewWindow, type ManualAnnotation, type OverlayDataset, type OverlayFrame,
} from '../lib/operationAnnotationContract';
import { buildPolylineModel, frameAtTimestamp, transitionTimeline } from '../lib/operationAnnotationVisualization';

const panels = [
  { title: 'A · 深度', signals: ['measuredDepth', 'bitDepth'] }, { title: 'B · 大钩', signals: ['hookHeight', 'hookLoad'] },
  { title: 'C · 机械参数', signals: ['rpm', 'wob', 'torque', 'rop'] }, { title: 'D · 水力参数', signals: ['spp', 'qin'] },
  { title: 'E · 泵冲', signals: ['spm1', 'spm2', 'spm3', 'totalSpm'] },
] as const;
const signalLabels: Record<string, string> = { measuredDepth: '井深', bitDepth: '钻头深度', hookHeight: '大钩高度', hookLoad: '大钩载荷', rpm: '转速', wob: '钻压', torque: '扭矩', rop: '机械钻速', spp: '立管压力', qin: '入口流量', spm1: '泵冲 1', spm2: '泵冲 2', spm3: '泵冲 3', totalSpm: '总泵冲' };

const annotationLabels: Record<string, string> = {
  RotaryDrilling: '旋转钻进', SlideDrilling: '滑动钻进', Circulation: '循环', ReamingOrBackreaming: '划眼或倒划眼',
  TrippingIn: '下钻', TrippingOut: '起钻', Connection: '接单根', StaticObservation: '静态观察', OtherMechanical: '其他机械作业',
  Unknown: '未知', InsufficientTelemetry: '测点不足', Stationary: '静止', MovingTowardBottom: '向井底移动',
  MovingAwayFromBottom: '远离井底移动', MixedOrReversal: '混合运动或换向', Certain: '确定', Probable: '较可能',
  Ambiguous: '不确定', Sufficient: '充分', Limited: '有限', Insufficient: '不足',
};
const annotationLabel = (value: string) => annotationLabels[value] || value;
const completionIssueLabel = (issue: string) => {
  const [code, detail] = issue.split(':');
  const labels: Record<string, string> = { NO_TELEMETRY_BOUNDARY: '缺少实测时间边界', NO_BLIND_SEGMENTS: '尚无盲标区间', INVALID_TIMESTAMP: '区间时间无效', OUTSIDE_WINDOW: '区间超出窗口', ZERO_OR_NEGATIVE_LENGTH: '区间长度必须大于零', OVERLAP: '区间重叠', UNLABELED_GAP: '存在未标注间隙' };
  return `${labels[code] || code}${detail && detail !== 'WINDOW_END' ? `：${detail}` : ''}`;
};

type Draft = { start: string; end: string; operation: typeof MANUAL_OPERATION_KINDS[number]; motion: typeof MANUAL_STRING_MOTIONS[number]; confidence: typeof CONFIDENCE_VALUES[number]; quality: typeof EVIDENCE_QUALITY_VALUES[number]; notes: string; transitionStart: string; transitionEnd: string; revisionReason: string; editAnnotationId: string | null; };
type Range = { start: string; end: string };
const defaultDraft = (): Draft => ({ start: '', end: '', operation: 'Unknown', motion: 'Unknown', confidence: 'Ambiguous', quality: 'Limited', notes: '', transitionStart: '', transitionEnd: '', revisionReason: '', editAnnotationId: null });
const format = (value: number | null | undefined) => value == null ? '无可用数据' : value.toFixed(3);
function readFile(file: File) { return file.text(); }
function download(name: string, text: string, type = 'text/csv') { const url = URL.createObjectURL(new Blob([text], { type })); const node = document.createElement('a'); node.href = url; node.download = name; node.click(); URL.revokeObjectURL(url); }

function visibleFrames(review: BlindReviewWindow, zoom: Range | null) {
  if (!zoom) return review.frames;
  return review.frames.filter((frame) => frame.timestamp >= zoom.start && frame.timestamp <= zoom.end);
}

function TelemetryPanel({ review, signals, zoom, cursorTimestamp, onCursor, onRange }: { review: BlindReviewWindow; signals: readonly string[]; zoom: Range | null; cursorTimestamp: string | null; onCursor: (timestamp: string) => void; onRange: (range: Range) => void }) {
  const [dragStart, setDragStart] = useState<number | null>(null);
  const frames = visibleFrames(review, zoom);
  const pick = (clientX: number, rect: DOMRect) => {
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return frames[Math.min(frames.length - 1, Math.round(ratio * Math.max(0, frames.length - 1)))]?.timestamp || '';
  };
  return <section className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
    <div className="mb-2 flex items-center justify-between"><strong className="text-sm">{panels.find((panel) => panel.signals === signals)?.title}</strong><span className="text-[10px] text-slate-500">拖动选择区间并同步缩放</span></div>
    <div className="grid gap-2" onPointerMove={(event) => onCursor(pick(event.clientX, event.currentTarget.getBoundingClientRect()))} onPointerDown={(event) => setDragStart(event.clientX)} onPointerUp={(event) => { if (dragStart !== null) { const rect = event.currentTarget.getBoundingClientRect(); const a = pick(dragStart, rect); const b = pick(event.clientX, rect); if (a && b) onRange(a < b ? { start: a, end: b } : { start: b, end: a }); } setDragStart(null); }}>
      {signals.map((signal) => <Sparkline key={signal} frames={frames} signal={signal} cursorTimestamp={cursorTimestamp} />)}
    </div>
  </section>;
}

function Sparkline({ frames, signal, cursorTimestamp }: { frames: BlindReviewWindow['frames']; signal: string; cursorTimestamp: string | null }) {
  const review = { reviewId: 'visible', eventKey: 'visible', windowStart: frames[0]?.timestamp || '', windowEnd: frames.at(-1)?.timestamp || '', frames };
  const model = buildPolylineModel(review, signal); const hasMeasurements = model.segments.some((segment) => segment.length > 0); const span = model.max - model.min || 1;
  const x = (index: number) => (index / Math.max(1, frames.length - 1)) * 100;
  const y = (value: number) => 34 - ((value - model.min) / span) * 28;
  const path = model.segments.map((segment) => segment.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(point.index)} ${y(point.value)}`).join(' ')).join(' ');
  const cursorIndex = frames.findIndex((frame) => frame.timestamp === cursorTimestamp); const cursor = frameAtTimestamp(review, cursorTimestamp)?.signals[signal];
  return <div className="rounded border border-slate-100 bg-slate-50 px-2 py-1 dark:border-slate-800 dark:bg-slate-900">
    <div className="flex flex-wrap justify-between gap-x-2 text-[10px]"><span>{signalLabels[signal]} [{model.unit || '--'}] · {hasMeasurements ? `最小 ${format(model.min)} / 最大 ${format(model.max)}` : '无可用测点'}</span><span>{cursorTimestamp ? `${cursor?.available && cursor.value != null ? `${format(cursor.value)} ${cursor.unit || ''}` : '无可用数据'} @ ${cursorTimestamp}` : '悬停查看实测值'}</span></div>
    <svg viewBox="0 0 100 38" preserveAspectRatio="none" className="h-10 w-full" aria-label={`${signalLabels[signal]} 实测遥测数据`}>
      {model.missingIndexes.map((index) => <rect key={index} x={x(index) - .5} y="2" width={Math.max(1, 100 / Math.max(1, frames.length))} height="34" fill="#cbd5e1" opacity=".55" />)}
      <path d={path} fill="none" stroke="#0891b2" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
      {cursorIndex >= 0 ? <line x1={x(cursorIndex)} x2={x(cursorIndex)} y1="1" y2="37" stroke="#ea580c" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
    </svg>
  </div>;
}

function OverlayTimeline({ overlay, cursorTimestamp, showDerived, setShowDerived }: { overlay: NonNullable<OverlayDataset['reviewWindows'][number]>; cursorTimestamp: string | null; showDerived: boolean; setShowDerived: (value: boolean) => void }) {
  const fields = ['v1FineLabel', 'controlConfirmedFineLabel', 'anchoredCandidateFineLabel', 'anchoredConfirmedFineLabel', 'recordedActcod', 'pumpGateStatus', 'anchoredMotion'] as const;
  const transitions = useMemo(() => transitionTimeline<OverlayFrame>(overlay.frames, (frame) => frame.timestamp, [...fields]), [overlay]);
  const selected = overlay.frames.find((frame) => frame.timestamp === cursorTimestamp) ?? overlay.frames[0];
  return <section className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
    <strong>已揭示 · 对照时间线</strong><div className="mt-1 text-xs">当前时间: {selected?.timestamp || '无可用数据'}</div>
    <div className="mt-2 grid gap-2 md:grid-cols-2"><span>V1: {selected?.v1FineLabel}</span><span>StepDelta: {selected?.controlConfirmedFineLabel || '待确认'}</span><span>锚定候选: {selected?.anchoredCandidateFineLabel}</span><span>锚定确认: {selected?.anchoredConfirmedFineLabel || '待确认'}</span><span>现场记录 ACTCOD · {selected?.recordedActcodReferenceStatus || 'OFFLINE REFERENCE ONLY'}: {selected?.recordedActcod || '缺失'}</span><span>泵状态门控: {selected?.pumpGateStatus || '缺失'}</span><span>锚定钻具运动: {selected?.anchoredMotion}</span><span>运动判定依据: {selected?.motionConfirmationBasis}</span></div>
    <label className="mt-3 flex items-center gap-2 text-xs"><input type="checkbox" checked={showDerived} onChange={(event) => setShowDerived(event.target.checked)} />显示仅供离线分析的未来信息（不用于在线检测）</label>
    {showDerived ? <div className="mt-2 text-xs">未来钻头深度净变化 5/8/10/15/30/60 秒: {[selected?.futureNetBitDepth5s, selected?.futureNetBitDepth8s, selected?.futureNetBitDepth10s, selected?.futureNetBitDepth15s, selected?.futureNetBitDepth30s, selected?.futureNetBitDepth60s].map((value) => value == null ? '缺失' : `${value.toFixed(3)}m`).join(' / ')}</div> : null}
    <div className="mt-3 max-h-48 overflow-auto"><table className="w-full text-[10px]"><thead><tr className="text-left"><th>时间</th><th>V1</th><th>Step</th><th>锚定候选</th><th>锚定确认</th><th>现场 ACTCOD · 离线参考</th><th>PumpGate</th><th>钻具运动</th></tr></thead><tbody>{transitions.map((frame) => <tr key={frame.timestamp} className="border-t border-amber-200/70"><td>{frame.timestamp}</td><td>{frame.v1FineLabel}</td><td>{frame.controlConfirmedFineLabel || '待确认'}</td><td>{frame.anchoredCandidateFineLabel}</td><td>{frame.anchoredConfirmedFineLabel || '待确认'}</td><td>{frame.recordedActcod || '--'}</td><td>{frame.pumpGateStatus || '--'}</td><td>{frame.anchoredMotion}</td></tr>)}</tbody></table></div>
  </section>;
}

export default function OperationAnnotation() {
  const [dataset, setDataset] = useState<BlindDataset | null>(null); const [overlay, setOverlay] = useState<OverlayDataset | null>(null); const [records, setRecords] = useState<ManualAnnotation[]>([]);
  const [index, setIndex] = useState(0); const [revealedByReview, setRevealedByReview] = useState<Record<string, boolean>>({}); const [showDerived, setShowDerived] = useState(false); const [cursorTimestamp, setCursorTimestamp] = useState<string | null>(null); const [zoom, setZoom] = useState<Range | null>(null); const [draft, setDraft] = useState<Draft>(defaultDraft); const [annotatorId, setAnnotatorId] = useState(''); const [message, setMessage] = useState('请导入 v2 盲标数据集。');
  const review = dataset?.reviewWindows[index]; const primary = primaryBlindRecords(records).filter((record) => record.reviewId === review?.reviewId).sort((a, b) => a.segmentStart.localeCompare(b.segmentStart));
  const completion = review ? validateBlindWindowCompletion(review, records) : null; const revealed = !!review && (!!revealedByReview[review.reviewId] || isReviewRevealed(review.reviewId, records)); const currentOverlay = useMemo(() => overlay?.reviewWindows.find((item) => item.reviewId === review?.reviewId), [overlay, review?.reviewId]);
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const selectRange = (range: Range) => { setZoom(range); update('start', range.start); update('end', range.end); };
  const switchReview = (next: number) => { setIndex(next); setCursorTimestamp(null); setZoom(null); setShowDerived(false); setDraft(defaultDraft()); };
  const loadBlind = async (file?: File) => { if (!file) return; try { const parsed = validateBlindDataset(JSON.parse(await readFile(file))); setDataset(parsed); setOverlay(null); setRecords([]); setIndex(0); setRevealedByReview({}); setCursorTimestamp(null); setZoom(null); setShowDerived(false); setDraft(defaultDraft()); setMessage(`已加载 ${parsed.reviewWindows.length} 个盲标窗口；模型数据未加载。`); } catch (error) { setMessage(error instanceof Error ? error.message : '加载失败。'); } };
  const loadOverlay = async (file?: File) => { if (!file) return; if (!review || !completion?.complete) { setMessage('须完成整个盲标窗口且无未标注间隙，才能导入对照数据。'); return; } try { const parsed = JSON.parse(await readFile(file)) as OverlayDataset; if (!Array.isArray(parsed.reviewWindows)) throw new Error('对照数据格式无效。'); setOverlay(parsed); setMessage('对照数据已导入；点击揭示对照后显示。'); } catch (error) { setMessage(error instanceof Error ? error.message : '对照数据加载失败。'); } };
  const baseInput = (): BlindAnnotationInput | null => !review || !annotatorId.trim() || !draft.start || !draft.end ? null : ({ reviewId: review.reviewId, annotatorId: annotatorId.trim(), eventKey: review.eventKey, windowStart: review.windowStart, windowEnd: review.windowEnd, segmentStart: draft.start, segmentEnd: draft.end, manualOperationKind: draft.operation, manualStringMotion: draft.motion, confidence: draft.confidence, evidenceQuality: draft.quality, transitionIntervalStart: draft.transitionStart, transitionIntervalEnd: draft.transitionEnd, notes: draft.notes, sourceVersion: dataset?.sourceVersion || '', annotationVersion: dataset?.annotationVersion || '' });
  const save = () => {
    const input = baseInput(); if (!input || !review) { setMessage('请填写标注人，并从实测时间选择区间起点和终点。'); return; }
    const edited = draft.editAnnotationId ? primary.find((record) => record.annotationId === draft.editAnnotationId) : null;
    try {
      if (edited) {
        if (revealed) setRecords((current) => [...current, reviseAfterReveal(edited, input, draft.revisionReason)]);
        else setRecords((current) => current.map((record) => record.annotationId === edited.annotationId ? createBlindAnnotation(input, edited.annotationId, edited.createdAt) : record));
        setMessage(revealed ? '已追加揭示后修订；原始盲标记录未修改。' : '盲标区间已修改。');
      } else {
        if (!canCreateBlindSegment(revealed)) { setMessage('揭示后区间结构已冻结，不能新增揭示前盲标。'); return; }
        setRecords((current) => [...current, createBlindAnnotation(input)]); setMessage('盲标区间已保存；请继续覆盖整个窗口。');
      }
      setDraft(defaultDraft());
    } catch (error) { setMessage(error instanceof Error ? error.message : '保存失败。'); }
  };
  const edit = (original: ManualAnnotation) => { const current = effectiveAnnotation(original, records); setDraft({ start: current.segmentStart, end: current.segmentEnd, operation: current.manualOperationKind, motion: current.manualStringMotion, confidence: current.confidence, quality: current.evidenceQuality, notes: current.notes, transitionStart: current.transitionIntervalStart, transitionEnd: current.transitionIntervalEnd, revisionReason: '', editAnnotationId: original.annotationId }); };
  const remove = (record: ManualAnnotation) => { if (!canMutateBlindTopology(revealed)) { setMessage('揭示后不能删除盲标，请通过修订记录复核结果。'); return; } setRecords((current) => current.filter((item) => item.annotationId !== record.annotationId && item.originalAnnotationId !== record.annotationId)); };
  const split = (record: ManualAnnotation) => { if (!canMutateBlindTopology(revealed) || !review) { setMessage('揭示后不能拆分盲标区间。'); return; } const candidates = review.frames.filter((frame) => frame.timestamp > record.segmentStart && frame.timestamp < record.segmentEnd); const middle = candidates[Math.floor(candidates.length / 2)]?.timestamp; if (!middle) { setMessage('没有可用于拆分的实测时间点。'); return; } const left = createBlindAnnotation({ ...record, segmentEnd: middle }, record.annotationId, record.createdAt); const right = createBlindAnnotation({ ...record, segmentStart: middle }); setRecords((current) => current.filter((item) => item.annotationId !== record.annotationId).concat(left, right)); };
  const mergeWithNext = (record: ManualAnnotation, next: ManualAnnotation | undefined) => { if (!canMutateBlindTopology(revealed)) { setMessage('揭示后不能合并盲标区间。'); return; } if (!next || record.segmentEnd !== next.segmentStart || record.manualOperationKind !== next.manualOperationKind || record.manualStringMotion !== next.manualStringMotion) { setMessage('只能合并边界相接且工况、钻具运动相同的区间。'); return; } const merged = createBlindAnnotation({ ...record, segmentEnd: next.segmentEnd }, record.annotationId, record.createdAt); setRecords((current) => current.filter((item) => item.annotationId !== record.annotationId && item.annotationId !== next.annotationId).concat(merged)); };
  const importAnnotations = async (file?: File) => { if (!file) return; try { const imported = annotationsFromCsv(await readFile(file)); setRecords(imported); setRevealedByReview(Object.fromEntries(imported.filter((record) => record.recordType === 'PostRevealRevision' || record.recordType === 'RevealAuditEvent').map((record) => [record.reviewId, true]))); setMessage('v2 标注 CSV 已导入；已有揭示或修订记录的窗口保持冻结。'); } catch (error) { setMessage(error instanceof Error ? error.message : '标注 CSV 导入失败。'); } };
  return <main className="blind-annotation-workspace mx-auto max-w-[1600px] space-y-4 p-4 md:p-6">
    <header className="rounded-lg border border-violet-300 bg-violet-50 p-4 text-violet-950 dark:border-violet-800 dark:bg-violet-950/30 dark:text-violet-100"><div className="flex flex-wrap items-center gap-2"><LockKeyhole className="h-5 w-5" /><strong>离线研究 · 人工标注</strong><span className="rounded bg-violet-700 px-2 py-0.5 text-xs text-white">不参与报警</span></div><p className="mt-1 text-sm">离线人工标注记录；不读写正式检测服务。数据保留在当前页面会话，请导出 CSV 后重新导入以继续。</p></header>
    <section className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950"><label className="ops-button-secondary flex cursor-pointer items-center gap-2 px-3 py-2 text-sm"><FileInput className="h-4 w-4" />导入盲标数据集 v2<input className="hidden" type="file" accept="application/json" onChange={(event) => void loadBlind(event.target.files?.[0])} /></label><label className="ops-button-secondary flex cursor-pointer items-center gap-2 px-3 py-2 text-sm"><Upload className="h-4 w-4" />导入标注 CSV v2<input className="hidden" type="file" accept="text/csv" onChange={(event) => void importAnnotations(event.target.files?.[0])} /></label><button type="button" className="ops-button-secondary flex items-center gap-2 px-3 py-2 text-sm" onClick={() => download('operation_annotation_primary_v2.csv', annotationsToCsv(records, true))} disabled={!primaryBlindRecords(records).length}><Download className="h-4 w-4" />导出原始盲标 CSV</button><button type="button" className="ops-button-secondary flex items-center gap-2 px-3 py-2 text-sm" onClick={() => download('operation_annotation_audit_v2.csv', annotationsToCsv(records))} disabled={!records.length}><Download className="h-4 w-4" />导出修订审计 CSV</button><input value={annotatorId} onChange={(event) => setAnnotatorId(event.target.value)} placeholder="标注人" aria-label="标注人" className="rounded border border-slate-300 px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" /><span className="text-xs text-slate-500">{message}</span></section>
    {!review ? <div className="rounded-md border border-dashed border-slate-300 p-10 text-center text-slate-500">请导入 operation_annotation_dataset_v2.json。完成整个窗口的盲标覆盖后才能导入对照数据。</div> : <div className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_340px]">
      <aside className="space-y-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950"><div className="text-sm font-medium">复核进度</div><div className="text-2xl font-semibold">{index + 1} / {dataset?.reviewWindows.length}</div><div className="rounded bg-slate-100 px-2 py-1 text-xs dark:bg-slate-900">{review.reviewId} · {revealed ? '已揭示' : completion?.complete ? '盲标已完成' : primary.length ? '盲标未完成' : '未标注'}</div><div className="max-h-[64vh] space-y-1 overflow-auto">{dataset?.reviewWindows.map((item, itemIndex) => <button key={item.reviewId} type="button" onClick={() => switchReview(itemIndex)} className={`w-full rounded px-2 py-1.5 text-left text-xs ${itemIndex === index ? 'bg-cyan-100 text-cyan-950 dark:bg-cyan-950/50 dark:text-cyan-100' : 'hover:bg-slate-100 dark:hover:bg-slate-900'}`}>{item.reviewId} {primaryBlindRecords(records).some((record) => record.reviewId === item.reviewId) ? '✓' : ''}</button>)}</div></aside>
      <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-xs text-slate-500">盲标模式 · 实测遥测数据 · {completion?.boundaryStart} → {completion?.boundaryEnd}</div><h1 className="text-xl font-semibold">{review.reviewId}</h1>{!completion?.complete ? <div className="mt-1 text-xs text-rose-600">请先完成盲标覆盖: {completion?.issues.map(completionIssueLabel).join('；')}</div> : null}</div><div className="flex flex-wrap gap-2">{completion?.complete ? <label className="ops-button-secondary flex cursor-pointer items-center gap-1 px-2 py-1.5 text-xs"><Upload className="h-3.5 w-3.5" />导入对照数据<input className="hidden" type="file" accept="application/json" onChange={(event) => void loadOverlay(event.target.files?.[0])} /></label> : <span className="px-2 py-1.5 text-xs text-slate-500">完成盲标覆盖后可揭示</span>}<button type="button" className="ops-button-secondary flex items-center gap-1 px-2 py-1.5 text-xs" disabled={!overlay || !completion?.complete || revealed} onClick={() => { setRecords((current) => [...current, createRevealAuditEvent(review, annotatorId.trim(), dataset?.sourceVersion || '', dataset?.annotationVersion || '')]); setRevealedByReview((current) => ({ ...current, [review.reviewId]: true })); }}><Eye className="h-3.5 w-3.5" />揭示对照</button><button type="button" className="ops-button-secondary px-2 py-1.5 text-xs" onClick={() => setZoom(null)}>恢复完整区间</button></div></div>
        <div className="grid gap-3">{panels.map((panel) => <TelemetryPanel key={panel.title} review={review} signals={panel.signals} zoom={zoom} cursorTimestamp={cursorTimestamp} onCursor={setCursorTimestamp} onRange={selectRange} />)}</div>
        {canShowFutureNet(revealed) && currentOverlay ? <OverlayTimeline overlay={currentOverlay} cursorTimestamp={cursorTimestamp} showDerived={showDerived} setShowDerived={setShowDerived} /> : null}
      </section>
      <aside className="space-y-3 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950"><div className="text-sm font-medium">人工标注区间</div><TimeSelect label="区间起点" value={draft.start} frames={review.frames} onChange={(value) => update('start', value)} /><TimeSelect label="区间终点" value={draft.end} frames={review.frames} onChange={(value) => update('end', value)} /><Select label="工况" value={draft.operation} values={MANUAL_OPERATION_KINDS} onChange={(value) => update('operation', value as Draft['operation'])} /><Select label="钻具运动" value={draft.motion} values={MANUAL_STRING_MOTIONS} onChange={(value) => update('motion', value as Draft['motion'])} /><Select label="置信度" value={draft.confidence} values={CONFIDENCE_VALUES} onChange={(value) => update('confidence', value as Draft['confidence'])} /><Select label="证据质量" value={draft.quality} values={EVIDENCE_QUALITY_VALUES} onChange={(value) => update('quality', value as Draft['quality'])} /><TimeSelect label="过渡区间起点（可选）" value={draft.transitionStart} frames={review.frames} onChange={(value) => update('transitionStart', value)} optional /><TimeSelect label="过渡区间终点（可选）" value={draft.transitionEnd} frames={review.frames} onChange={(value) => update('transitionEnd', value)} optional />{revealed && draft.editAnnotationId ? <input value={draft.revisionReason} onChange={(event) => update('revisionReason', event.target.value)} placeholder="揭示后修订须填写原因" className="w-full rounded border border-amber-300 px-2 py-1.5 text-xs dark:bg-slate-900" /> : null}<textarea value={draft.notes} onChange={(event) => update('notes', event.target.value)} placeholder="备注：填写实测数据证据" className="min-h-20 w-full rounded border border-slate-300 p-2 text-xs dark:border-slate-700 dark:bg-slate-900" /><button type="button" className="ops-button-primary flex w-full items-center justify-center gap-2 px-3 py-2 text-sm" onClick={save}><Save className="h-4 w-4" />{draft.editAnnotationId === null ? '保存盲标区间' : revealed ? '追加复核修订' : '保存盲标修改'}</button><div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">{primary.map((record, recordIndex) => { const current = effectiveAnnotation(record, records); return <div key={record.annotationId} className="rounded bg-slate-50 p-2 text-xs dark:bg-slate-900"><div className="font-medium">{annotationLabel(current.manualOperationKind)} · {annotationLabel(current.manualStringMotion)}</div><div>{current.segmentStart} → {current.segmentEnd}</div><div className="text-slate-500">{record.annotationId} · 修订 {records.filter((item) => item.originalAnnotationId === record.annotationId).length}</div><div className="mt-1 flex gap-2"><button type="button" onClick={() => edit(record)}>编辑</button><button type="button" onClick={() => split(record)}><Scissors className="inline h-3 w-3" /> 拆分</button><button type="button" onClick={() => mergeWithNext(record, primary[recordIndex + 1])}>合并下一段</button><button type="button" onClick={() => remove(record)}><X className="inline h-3 w-3" /> 删除</button></div></div>; })}</div></aside>
    </div>}
  </main>;
}

function TimeSelect({ label, value, frames, onChange, optional = false }: { label: string; value: string; frames: BlindReviewWindow['frames']; onChange: (value: string) => void; optional?: boolean }) { return <label className="block text-xs"><span className="mb-1 block text-slate-500">{label}</span><select value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900"><option value="">{optional ? '未指定' : '选择实测时间'}</option>{frames.map((frame) => <option key={frame.timestamp} value={frame.timestamp}>{frame.timestamp}</option>)}</select></label>; }
function Select({ label, value, values, onChange }: { label: string; value: string; values: readonly string[]; onChange: (value: string) => void }) { return <label className="block text-xs"><span className="mb-1 block text-slate-500">{label}</span><select value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">{values.map((item) => <option key={item} value={item}>{annotationLabel(item)}</option>)}</select></label>; }
