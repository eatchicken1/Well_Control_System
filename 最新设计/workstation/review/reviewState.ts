import { eventFrame, events, lastFrame, records, well, type EventRecord, type Frame, type Palette, type Signal } from '../src/model';

export type View = 'monitor' | 'analysis' | 'well';
export type Selection = { frame: Frame; event?: EventRecord; window?: { minutes: number; end: number } };

const query = new URLSearchParams(location.search);
export const initialView: View = query.get('view') === 'analysis' ? 'analysis' : query.get('view') === 'well' ? 'well' : 'monitor';
export const initialTheme: Palette = query.get('theme') === 'dark' ? 'dark' : 'light';
const requestedTime = query.get('time');
const requestedEvent = query.get('eventId');
export const initialFrame = records.find(row => row.time === requestedTime) ?? eventFrame;
export const initialEvent = events.find(item => item.id === (requestedEvent ?? initialFrame.eventId));
export const initialSignal = query.get('signal');
const requestedWindowMinutes = Number(query.get('minutes'));
const requestedWindowEnd = Number(query.get('end'));
export const initialWindow = [5, 15, 30].includes(requestedWindowMinutes) && Number.isSafeInteger(requestedWindowEnd)
  && requestedWindowEnd >= records[0].at && requestedWindowEnd <= lastFrame.at
  ? { minutes: requestedWindowMinutes, end: requestedWindowEnd } : undefined;

export function reviewUrl(view: View, theme: Palette, selection: Selection, signal?: Signal, eventWindow = false) {
  const params = new URLSearchParams({ view, theme, wellId: well, time: selection.frame.time });
  if (selection.event) params.set('eventId', selection.event.id);
  if (selection.window && !eventWindow) {
    params.set('minutes', String(selection.window.minutes));
    params.set('end', String(selection.window.end));
  }
  if (signal) params.set('signal', signal);
  if (eventWindow) params.set('window', 'event');
  return `?${params}`;
}

export const isEventWindow = query.get('window') === 'event';
