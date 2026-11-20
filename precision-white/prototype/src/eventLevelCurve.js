import { monitoringTimestamp, monitoringPointAt, windowMinuteAt, windowPositionAt, windowCoordinateScale } from './monitoringChart.js';
import { parseSourceDateMs, formatSourceDateTime } from '../../../src/app/lib/sourceTime.ts';
import { canonicalEventId, sameEvent, eventPresentation, eventStartTime, eventStatusLabel } from './eventWorkspace.js';

const publicLevel = row => {
  if (row.advisoryAvailable === false) return null;
  const value = row.backendLevel ?? row.publicLevel;
  return value !== null && value !== undefined && value !== ''
    && Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 4 ? Number(value) : null;
};

export function latestWarningSample(rows = []) {
  let latest = null;
  for (const row of rows) {
    const at = monitoringTimestamp(row);
    if (at !== null && (!latest || at >= latest.at)) latest = { at, time: formatSourceDateTime(at), value: publicLevel(row) };
  }
  return latest;
}

// A plot of the backend's per-sample public warning. This does not derive an
// incident or substitute an event's historical peak for its observed level.
export function projectWarningLevelCurve({ rows = [], windowEnd, range = 30, window = null } = {}) {
  const end = window?.latest ?? parseSourceDateMs(windowEnd);
  if (end === null) return { samples: [], intervals: [], data: [] };
  const length = Math.max(1, Number(range) || 30) * 60_000;
  const deduped = [...new Map(rows.map(row => [monitoringTimestamp(row), row])).entries()]
    .filter(([at]) => at !== null && at <= end).sort((a,b) => a[0]-b[0]);
  const start = window?.start ?? end - length;
  const position = at => window ? windowPositionAt(window, at) : (at - start) / length * 100;
  const minuteOf = at => window ? windowMinuteAt(window, at) : 30 - (end - at) / 60_000;
  const timed = deduped
    .map(([at,row]) => ({ at, level: publicLevel(row), time: formatSourceDateTime(at), eventId: row.eventId || null,
      eventTitle: row.eventTitle || '', eventDescription: row.eventDescription || row.physicalDescription || '',
      abnormalParameters: row.abnormalParameters || [], sessionCode: row.sessionCode || '' }));
  const samples = timed.filter(sample => sample.at >= start)
    .map(sample => ({ ...sample, value: sample.level, minute: minuteOf(sample.at), coordinateScale: windowCoordinateScale(window) }));
  const intervals = [];
  const data = [];
  let connectedUntil = null;
  for (let index = 0; index < timed.length; index++) {
    const sample = timed[index], next = timed[index+1];
    if (sample.level === null) { connectedUntil = null; continue; }
    // Same 30-second continuity limit as the parameter plots. A missing
    // interval is unknown; never draw a normal L0 baseline through it.
    const until = next && next.at - sample.at <= 30_000 ? next.at : sample.at;
    if (until < start) continue;
    const from = Math.max(start, sample.at), to = Math.min(end, until);
    if (to < from) continue;
    if (connectedUntil !== from && data.length) data.push([null, position(from)]);
    data.push([sample.level, position(from)], [sample.level, position(to)]);
    connectedUntil = to;
    if (to > from) {
      const previous = intervals.at(-1);
      if (previous?.level === sample.level && previous.endAt === from) {
        previous.bottom = position(to); previous.endAt = to;
      } else intervals.push({ level: sample.level, top: position(from), bottom: position(to), startAt: from, endAt: to });
    }
  }
  return { samples, intervals, data };
}

/** Hover summaries are tied to the selected sample's server identity, never time proximity. */
export function eventLevelHover(curve, minute, events = [], sessionCode = '') {
  const sample = monitoringPointAt(curve?.samples, minute);
  if (!sample || sample.value == null) return { kind: 'missing', time: sample?.time || '', level: null };
  const identity = { ...sample, sessionCode: sample.sessionCode || sessionCode };
  const eventId = canonicalEventId(identity);
  const context = { time: sample.time, level: sample.value, eventId };
  if (!eventId) return { ...context, kind: sample.value === 0 ? 'none' : 'unavailable' };
  const event = events.map(row => Array.isArray(row) ? row[7] : row).find(row => sameEvent(identity, row));
  if (!event && !sample.eventTitle && !sample.eventDescription) return { ...context, kind: 'unavailable' };
  const presentation = eventPresentation({ ...event,
    ...(sample.eventTitle ? { title: sample.eventTitle, eventTitle: sample.eventTitle } : {}),
    ...(sample.eventDescription ? { description: sample.eventDescription, physicalDescription: sample.eventDescription } : {}),
    ...(sample.abnormalParameters?.length ? { abnormalParameters: sample.abnormalParameters } : {}),
  });
  return { ...context, kind: 'event', title: presentation.title, description: presentation.description,
    startTime: eventStartTime(event), status: event ? eventStatusLabel(event) : '' };
}
