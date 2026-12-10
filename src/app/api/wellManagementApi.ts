import { authenticatedFetch } from './authToken';
import type { WellboreProfile } from './wellboreProfileApi';

export interface WellProfile {
  wellId: number;
  wellName: string;
  wellCode: string;
  profileVersion?: string;
  canEditProfile?: boolean;
  blockName?: string | null;
  fieldName?: string | null;
  targetLayer?: string | null;
  wellType: string;
  wellStatus: string;
  qualityGrade: string;
  /** Physical meaning of the raw outlet channel; authorizes absolute flow balance. */
  outletSignalType: string;
  outletSignalUnit: string;
  outletCalibrated: boolean;
  outletProfileVersion: string;
  inletSignalType: string;
  inletSignalUnit: string;
  inletCalibrated: boolean;
  inletProfileVersion: string;
  /** Approved field pit-volume calibration identity; never a software version. */
  pitCalibrationIdentity: string;
  hasMudMotor?: boolean | null;
  bitDiameterMm?: number | null;
  realtimeTableName?: string | null;
  registeredDepthMax?: number | null;
  sectionCount: number;
  trajectoryCount: number;
  bhaIntervalCount: number;
  bhaComponentCount: number;
  hasAlgorithmProfile: boolean;
}

/**
 * The backend's `well_master` measurement-channel columns are part of the
 * mutation contract: `UpdateAsync` writes every one of them unconditionally, so
 * omitting a field silently resets it to the C# default. They are therefore
 * required here and always sent from the well form.
 */
export interface WellProfileMeasurementContract {
  outletSignalType: string;
  outletSignalUnit: string;
  outletCalibrated: boolean;
  outletProfileVersion: string;
  inletSignalType: string;
  inletSignalUnit: string;
  inletCalibrated: boolean;
  inletProfileVersion: string;
  pitCalibrationIdentity: string;
}

export interface WellProfileMutationRequest extends WellProfileMeasurementContract {
  wellName: string;
  hasMudMotor?: boolean | null;
  bitDiameterMm?: number | null;
  /** Optional for create: the backend generates a unique key from wellName. */
  wellCode?: string;
  blockName?: string;
  fieldName?: string;
  targetLayer?: string;
  wellType: string;
  wellStatus: string;
  qualityGrade: string;
}

export type CreateWellProfileRequest = WellProfileMutationRequest;
export type UpdateWellProfileRequest = Omit<WellProfileMutationRequest, 'wellCode'> & { wellCode: string; profileVersion?: string };

const baseUrl = '/api/well-management';

async function parseError(response: Response) {
  const body = await response.json().catch(() => ({})) as {
    error?: string;
    detail?: string;
    title?: string;
    errors?: Record<string, string[]>;
  };
  const validationMessage = body.errors
    ? Object.values(body.errors).flat().find(Boolean)
    : undefined;
  return body.error || body.detail || validationMessage || body.title || `HTTP ${response.status}`;
}

async function expectJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(await parseError(response));
  return response.json() as Promise<T>;
}

export async function listWellProfilesWithAccess(signal?: AbortSignal) {
  const response = await authenticatedFetch(baseUrl, { cache: 'no-store', signal });
  const payload = await expectJson<{ wells?: WellProfile[]; canEditProfiles?: boolean }>(response);
  return { wells: payload.wells ?? [], canEditProfiles: payload.canEditProfiles === true };
}

export async function listWellProfiles(signal?: AbortSignal) {
  return (await listWellProfilesWithAccess(signal)).wells;
}

export async function getWellProfile(id: number | string, signal?: AbortSignal) {
  const response = await authenticatedFetch(`${baseUrl}/${encodeURIComponent(id)}`, { cache: 'no-store', signal });
  const profile = await expectJson<WellProfile>(response);
  return { ...profile, canEditProfile: response.headers.get('X-WCS-Can-Edit-Well-Profile') === 'true' };
}

export async function getManagedWellbore(id: number | string, signal?: AbortSignal) {
  const response = await authenticatedFetch(`${baseUrl}/${encodeURIComponent(id)}/wellbore`, { cache: 'no-store', signal });
  return expectJson<WellboreProfile>(response);
}

export async function createWellProfile(request: CreateWellProfileRequest) {
  const response = await authenticatedFetch(baseUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-wcs-csrf': '1' },
    body: JSON.stringify(request),
  });
  return expectJson<WellProfile>(response);
}

export async function updateWellProfile(id: number | string, request: UpdateWellProfileRequest) {
  const response = await authenticatedFetch(`${baseUrl}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-wcs-csrf': '1' },
    body: JSON.stringify(request),
  });
  return expectJson<WellProfile>(response);
}

export async function deleteWellProfile(id: number | string) {
  const response = await authenticatedFetch(`${baseUrl}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'x-wcs-csrf': '1' },
  });
  if (!response.ok) throw new Error(await parseError(response));
}
