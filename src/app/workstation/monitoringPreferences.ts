import type { TrackProfile } from './model';

type MonitoringMode = 'live' | 'replay';
type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;
const modeKey = 'wcs-monitoring-mode';
const profileKey = 'wcs-monitoring-profile';
const rangeKey = 'wcs-monitoring-minutes';

function read(key: string, storage: PreferenceStorage) {
  try { return storage.getItem(key); }
  catch { return null; }
}

function write(key: string, value: string, storage: PreferenceStorage) {
  try { storage.setItem(key, value); }
  catch { /* The workspace remains usable when browser storage is unavailable. */ }
}

function isMode(value: string | null): value is MonitoringMode {
  return value === 'live' || value === 'replay';
}

export function monitoringMode(params: URLSearchParams, storage = window.localStorage): MonitoringMode {
  const explicit = params.get('mode');
  if (isMode(explicit)) return explicit;
  if (params.get('archive') === '1') return 'replay';
  return read(modeKey, storage) === 'replay' ? 'replay' : 'live';
}

export function rememberMonitoringMode(params: URLSearchParams, storage = window.localStorage) {
  const explicit = params.get('mode');
  if (params.get('archive') !== '1' && isMode(explicit)) write(modeKey, explicit, storage);
}

export function monitoringProfile(storage = window.localStorage): TrackProfile {
  const profile = read(profileKey, storage);
  return profile === 'all' || profile === 'hydraulic' || profile === 'mechanical' ? profile : 'key';
}

export function rememberMonitoringProfile(profile: TrackProfile, storage = window.localStorage) {
  write(profileKey, profile, storage);
}

export function monitoringMinutes(storage = window.localStorage) {
  const minutes = Number(read(rangeKey, storage));
  return minutes === 5 || minutes === 30 ? minutes : 15;
}

export function rememberMonitoringMinutes(minutes: number, storage = window.localStorage) {
  if (minutes === 5 || minutes === 15 || minutes === 30) write(rangeKey, String(minutes), storage);
}
