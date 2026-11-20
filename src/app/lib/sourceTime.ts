/**
 * Telemetry display and arithmetic preserve the source's literal clock.
 * UTC fields are a neutral numeric representation for those clock fields,
 * not an instruction to add a timezone offset. Legacy suffixes do not shift
 * telemetry, and numeric timestamps use the same representation as strings.
 */
export const SOURCE_CLOCK_CONTRACT = 'source-clock-literal-v2';
const EXPLICIT_OFFSET = /(?:z|[+-]\d{2}:?\d{2})$/i;

function sourceText(value: string) {
  let text = value.trim();
  if (!text) return text;

  // Preserve the supplied clock even when legacy payloads carry a suffix.
  text = text.replace(EXPLICIT_OFFSET, '');

  // MySQL DATETIME values are normally `YYYY-MM-DD HH:mm:ss[.fraction]`.
  // Use UTC fields so parsing never depends on the browser's local timezone.
  const normalized = text.replace(' ', 'T');
  return `${normalized}Z`;
}

/** Parse source clock fields into a timezone-independent numeric coordinate. */
export function parseSourceDate(value?: string | number | null): Date | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }

  const text = sourceText(String(value));
  if (!text) return null;
  const parsed = new Date(text);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export function parseSourceDateMs(value?: string | number | null) {
  return parseSourceDate(value)?.getTime() ?? null;
}

function sourceParts(value: string | number | Date) {
  const millis = value instanceof Date ? value.getTime() : parseSourceDateMs(value);
  if (millis === null || !Number.isFinite(millis)) return null;
  const shifted = new Date(millis);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    millisecond: shifted.getUTCMilliseconds(),
  };
}

function pad(value: number, width = 2) {
  return String(value).padStart(width, '0');
}

/** Format source clock fields as `YYYY-MM-DD HH:mm:ss` without a timezone shift. */
export function formatSourceDateTime(value?: string | number | Date | null) {
  if (value === undefined || value === null || value === '') return '';
  const parts = sourceParts(value);
  if (!parts) return '';
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
}

export function formatSourceTime(value?: string | number | Date | null) {
  const dateTime = formatSourceDateTime(value);
  return dateTime ? dateTime.slice(11, 19) : '';
}

export function formatSourceDate(value?: string | number | Date | null) {
  const dateTime = formatSourceDateTime(value);
  return dateTime ? dateTime.slice(0, 10) : '';
}

/**
 * Convert a source-civil value to the API's explicit offset form. Preserve
 * source fractional seconds when possible; this matters for same-second rows
 * whose ordering is completed by source_row_no.
 */
export function toSourceDateTimeOffset(value?: string | null) {
  let text = String(value || '').trim();
  if (!text) return undefined;
  // This is the API wire contract, not display arithmetic: the backend maps
  // source-civil input to its UTC persistence domain. Keep the literal clock
  // and declare its source offset; never shift the clock fields here.
  text = text.replace(EXPLICIT_OFFSET, '');

  const normalized = text.replace(' ', 'T');
  // Only append the offset for an ISO-like civil date. Returning undefined for
  // malformed input keeps the caller's existing validation behavior.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(normalized)) return undefined;
  const withSeconds = normalized.length === 16 ? `${normalized}:00` : normalized;
  return `${withSeconds}+08:00`;
}

/** Shift a timestamp while retaining source-civil formatting. */
export function shiftSourceTimestamp(value: string, deltaMs: number) {
  if (!value) return '';
  const millis = parseSourceDateMs(value);
  if (millis === null) return value;
  return formatSourceDateTime(millis + deltaMs) || value;
}

