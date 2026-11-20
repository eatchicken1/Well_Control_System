const numberOrNull = (value) => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const displayDepth = (value) => value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Compare supplied engineering values only; missing components are never treated as zero. */
export function engineeringDataChecks(profile) {
  const registered = numberOrNull(profile?.registeredDepthMax);
  if (registered == null || registered <= 0) return [];
  const warnings = [];
  const sectionDepths = (profile?.sections || []).map((section) => numberOrNull(section.bottomDepthM)).filter((value) => value != null);
  const deepest = sectionDepths.length ? Math.max(...sectionDepths) : null;
  if (deepest != null && deepest > registered) {
    warnings.push(`结构最大底深 ${displayDepth(deepest)} m 超过登记井深 ${displayDepth(registered)} m，请核查源资料。`);
  }
  const groups = new Map();
  for (const component of profile?.bhaComponents || []) {
    const key = component.bhaIntervalId == null ? null : component.bhaIntervalId;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(numberOrNull(component.lengthM));
  }
  for (const [id, lengths] of groups) {
    if (!lengths.length || lengths.some((length) => length != null && length < 0)) continue;
    const knownLengths = lengths.filter((length) => length != null);
    if (!knownLengths.length) continue;
    const total = knownLengths.reduce((sum, length) => sum + length, 0);
    const partial = knownLengths.length < lengths.length ? '（部分长度缺失）' : '';
    if (total > registered) {
      const group = groups.size > 1 ? (id == null ? '（未分组组件）' : `（组合 ${id}）`) : '';
      warnings.push(`BHA 已提供组件长度合计${group}${partial} ${displayDepth(total)} m 超过登记井深 ${displayDepth(registered)} m，请核查源资料。`);
    }
  }
  return warnings;
}
