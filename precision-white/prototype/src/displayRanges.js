// Keys are JSON tuples [well, signal, unit]; preserve other wells and unknown keys.
export function removeWellRanges(ranges, well) {
  return Object.fromEntries(Object.entries(ranges).filter(([key]) => {
    try { const parts = JSON.parse(key); return !Array.isArray(parts) || parts[0] !== well; }
    catch { return true; }
  }));
}
