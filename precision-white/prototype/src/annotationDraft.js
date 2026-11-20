export const ANNOTATION_INTERVALS = [
  { id: 'a', start: '00:46', end: '00:58', minutes: 12 },
  { id: 'b', start: '00:58', end: '01:11', minutes: 13 },
  { id: 'c', start: '01:11', end: '01:16', minutes: 5 },
];
export function annotationFormFor(records, id) {
  const row = (records || []).find(item => item.id === id);
  return {
    operation: row?.operation ?? '钻进',
    motion: row?.motion ?? '下行',
    confidence: row?.confidence ?? '高',
    note: row?.note ?? '',
  };
}
export function coverage(records) {
  const saved = new Set((records || []).map(row => row.id));
  const covered = ANNOTATION_INTERVALS.reduce((sum, row) => sum + (saved.has(row.id) ? row.minutes : 0), 0);
  return { covered, total: 30, percent: Math.round(covered / 30 * 100), complete: covered === 30 };
}
export function annotationCsv(records, well, dataset) {
  const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const rows = [['井号','数据集','开始','结束','工况','钻柱运动','置信度','备注'], ...ANNOTATION_INTERVALS.flatMap(interval => {
    const row = records.find(item => item.id === interval.id);
    return row ? [[well,dataset,interval.start,interval.end,row.operation,row.motion,row.confidence,row.note]] : [];
  })];
  return '\ufeff' + rows.map(row => row.map(quote).join(',')).join('\r\n');
}
