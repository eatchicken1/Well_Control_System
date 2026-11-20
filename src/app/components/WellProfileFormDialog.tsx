import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, LoaderCircle } from 'lucide-react';
import type { WellProfile, WellProfileMutationRequest } from '../api/wellManagementApi';
import {
  DEFAULT_MEASUREMENT_CONTRACT,
  INLET_SIGNAL_TYPE_OPTIONS,
  OUTLET_SIGNAL_TYPE_OPTIONS,
  defaultInletUnitForSignalType,
  defaultUnitForSignalType,
  normalizeMeasurementContract,
  validateMeasurementContract,
  type WellMeasurementContract,
} from '../lib/wellMeasurementContract';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Label } from './ui/label';

const EMPTY_FORM: WellProfileMutationRequest = {
  wellName: '',
  wellCode: '',
  blockName: '',
  fieldName: '',
  targetLayer: '',
  wellType: 'unknown',
  wellStatus: 'active',
  qualityGrade: 'unknown',
  ...DEFAULT_MEASUREMENT_CONTRACT,
};

const OUTLET_UNITS = [
  { value: '%', label: '% · 挡板开度代理量' },
  { value: 'L/s', label: 'L/s · 真实体积流量' },
  { value: 'm3/s', label: 'm3/s · 真实体积流量' },
];

const INLET_UNITS = [
  { value: 'unknown', label: 'unknown · 未定' },
  { value: 'L/s', label: 'L/s · 真实体积流量' },
  { value: 'm3/s', label: 'm3/s · 真实体积流量' },
];

const WELL_TYPES = [
  { value: 'unknown', label: '未定' },
  { value: 'vertical', label: '直井' },
  { value: 'directional', label: '定向井' },
  { value: 'horizontal', label: '水平井' },
];

const WELL_STATUSES = [
  { value: 'active', label: '在用' },
  { value: 'suspended', label: '暂停' },
  { value: 'completed', label: '完井' },
  { value: 'inactive', label: '停用' },
];

const QUALITY_GRADES = [
  { value: 'A', label: 'A · 完整' },
  { value: 'B', label: 'B · 基本完整' },
  { value: 'C', label: 'C · 待补充' },
  { value: 'unknown', label: '未评定' },
];

function measurementContractFrom(profile: WellProfile | null | undefined): WellMeasurementContract {
  const source = (profile || {}) as Partial<Record<keyof WellMeasurementContract, unknown>>;
  const defaults = DEFAULT_MEASUREMENT_CONTRACT;
  const text = (field: keyof WellMeasurementContract, fallback: string) => {
    const value = source[field];
    if (value === undefined || value === null) return fallback;
    return String(value).trim() || fallback;
  };
  const flag = (field: keyof WellMeasurementContract, fallback: boolean) => {
    const value = source[field];
    if (value === undefined || value === null) return fallback;
    return value === true || value === 1 || String(value).toLowerCase() === 'true';
  };
  return {
    outletSignalType: text('outletSignalType', defaults.outletSignalType),
    outletSignalUnit: text('outletSignalUnit', defaults.outletSignalUnit),
    outletCalibrated: flag('outletCalibrated', defaults.outletCalibrated),
    outletProfileVersion: text('outletProfileVersion', defaults.outletProfileVersion),
    inletSignalType: text('inletSignalType', defaults.inletSignalType),
    inletSignalUnit: text('inletSignalUnit', defaults.inletSignalUnit),
    inletCalibrated: flag('inletCalibrated', defaults.inletCalibrated),
    inletProfileVersion: text('inletProfileVersion', defaults.inletProfileVersion),
    pitCalibrationIdentity: text('pitCalibrationIdentity', defaults.pitCalibrationIdentity),
  };
}

function toForm(profile: WellProfile | null): WellProfileMutationRequest {
  const contract = measurementContractFrom(profile);
  return {
    ...EMPTY_FORM,
    ...contract,
    // A new well may legitimately leave the pit calibration identity open (the
    // backend records "unconfigured"); an empty field states that honestly
    // instead of showing the sentinel as if it were a real value.
    pitCalibrationIdentity: profile ? contract.pitCalibrationIdentity : '',
    wellName: profile?.wellName || '',
    wellCode: profile?.wellCode || '',
    blockName: profile?.blockName || '',
    fieldName: profile?.fieldName || '',
    targetLayer: profile?.targetLayer || '',
    wellType: profile?.wellType || 'unknown',
    wellStatus: profile?.wellStatus || 'active',
    qualityGrade: profile?.qualityGrade || 'unknown',
  };
}

function normalized(form: WellProfileMutationRequest): WellProfileMutationRequest {
  return {
    ...form,
    ...normalizeMeasurementContract(form),
    wellName: form.wellName.trim(),
    wellCode: form.wellCode?.trim() || undefined,
    blockName: form.blockName?.trim(),
    fieldName: form.fieldName?.trim(),
    targetLayer: form.targetLayer?.trim(),
  };
}

function OptionList({ options, value }: { options: { value: string; label: string }[]; value: string }) {
  const hasCurrent = options.some((option) => option.value === value);
  return <>
    {!hasCurrent && value && <option value={value}>{value}（现有值）</option>}
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </>;
}

interface WellProfileFormDialogProps {
  open: boolean;
  profile?: WellProfile | null;
  busy?: boolean;
  error?: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (request: WellProfileMutationRequest) => Promise<void> | void;
}

export function WellProfileFormDialog({
  open,
  profile = null,
  busy = false,
  error = '',
  onOpenChange,
  onSubmit,
}: WellProfileFormDialogProps) {
  const [form, setForm] = useState<WellProfileMutationRequest>(() => toForm(profile));
  const [touched, setTouched] = useState({ wellName: false, wellCode: false });
  const isEditing = Boolean(profile);
  const allowExistingUnconfigured = isEditing && (!profile?.pitCalibrationIdentity?.trim() || profile.pitCalibrationIdentity.trim().toLowerCase() === 'unconfigured');

  useEffect(() => {
    if (open) {
      setForm(toForm(profile));
      setTouched({ wellName: false, wellCode: false });
    }
  }, [open, profile]);

  const validationMessage = useMemo(() => {
    if (!form.wellName.trim()) return '请填写井名。';
    if (isEditing && !form.wellCode?.trim()) return '请填写规范井号。';
    if (form.wellName.trim().length > 128 || (form.wellCode?.trim().length || 0) > 128) return '井名和井号不能超过 128 个字符。';
    return validateMeasurementContract(form, { requirePitCalibration: isEditing, allowExistingUnconfigured });
  }, [form, isEditing, allowExistingUnconfigured]);

  const visibleValidationMessage = !form.wellName.trim() && touched.wellName
    ? '请填写井名。'
    : isEditing && !form.wellCode?.trim() && touched.wellCode
      ? '请填写规范井号。'
      : '';

  // A measurement-contract violation is a hard backend rejection, so it is
  // surfaced immediately instead of waiting for a field to be "touched"; basic
  // identity problems keep priority in the message area.
  const basicIdentityValid = Boolean(form.wellName.trim()) && (!isEditing || Boolean(form.wellCode?.trim()));
  const measurementMessage = basicIdentityValid
    ? validateMeasurementContract(form, { requirePitCalibration: isEditing, allowExistingUnconfigured })
    : '';

  const unchanged = isEditing
    && JSON.stringify(normalized(form)) === JSON.stringify(normalized(toForm(profile)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (validationMessage) {
      setTouched({ wellName: true, wellCode: true });
      return;
    }
    if (unchanged || busy) return;
    await onSubmit(normalized(form));
  };

  const update = <K extends keyof WellProfileMutationRequest>(key: K, value: WellProfileMutationRequest[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  // Type and unit travel together: the backend pairs FLOW_PADDLE_OPENING with
  // "%" and TRUE_FLOW_RATE with L/s|m3/s, and rejects any other combination.
  const updateOutletSignalType = (signalType: string) => {
    setForm((current) => ({ ...current, outletSignalType: signalType, outletSignalUnit: defaultUnitForSignalType(signalType) }));
  };

  const updateInletSignalType = (signalType: string) => {
    setForm((current) => ({ ...current, inletSignalType: signalType, inletSignalUnit: defaultInletUnitForSignalType(signalType) }));
  };

  return <Dialog open={open} onOpenChange={(nextOpen) => !busy && onOpenChange(nextOpen)}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{isEditing ? `编辑 ${profile?.wellName}` : '新增井'}</DialogTitle>
        <DialogDescription>
          维护井的基本资料与测量通道配置。新增井只需填写井名，系统会自动生成井号。
        </DialogDescription>
      </DialogHeader>
      <form className="space-y-5" onSubmit={submit}>
        <fieldset disabled={busy} className="space-y-5 border-0 p-0 m-0 min-w-0">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="well-name">井名 <span className="text-red-500">*</span></Label>
            <Input
              id="well-name"
              value={form.wellName}
              maxLength={128}
              autoFocus
              placeholder="例如：川渝 1 井"
              aria-invalid={!form.wellName.trim() && touched.wellName}
              onChange={(event) => update('wellName', event.target.value)}
              onBlur={() => setTouched((current) => ({ ...current, wellName: true }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="well-code">规范井号 {isEditing && <span className="text-red-500">*</span>}</Label>
            <Input
              id="well-code"
              value={form.wellCode || ''}
              maxLength={128}
              placeholder={isEditing ? '用于系统匹配，需保持唯一' : '可留空，系统自动生成'}
              aria-invalid={isEditing && !form.wellCode?.trim() && touched.wellCode}
              onChange={(event) => update('wellCode', event.target.value)}
              onBlur={() => setTouched((current) => ({ ...current, wellCode: true }))}
            />
            <p className="text-xs ops-muted">{isEditing ? '修改井号会同步更新井主表标识，已有从表关联仍按井 ID 保持不变。' : '留空时按井名自动生成唯一井号，创建后仍可在井档案中修改。'}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="block-name">区块</Label>
            <Input id="block-name" value={form.blockName || ''} maxLength={128} placeholder="例如：川中区块" onChange={(event) => update('blockName', event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="field-name">油气田 / 作业区</Label>
            <Input id="field-name" value={form.fieldName || ''} maxLength={128} placeholder="例如：龙岗气田" onChange={(event) => update('fieldName', event.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="target-layer">目的层</Label>
            <Input id="target-layer" value={form.targetLayer || ''} maxLength={128} placeholder="例如：须家河组" onChange={(event) => update('targetLayer', event.target.value)} />
          </div>
        </div>
        <div className="grid gap-4 border-t border-slate-200 pt-4 dark:border-slate-800 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="well-type">井型</Label>
            <select id="well-type" className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm" value={form.wellType} onChange={(event) => update('wellType', event.target.value)}>
              <OptionList options={WELL_TYPES} value={form.wellType} />
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="well-status">井状态</Label>
            <select id="well-status" className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm" value={form.wellStatus} onChange={(event) => update('wellStatus', event.target.value)}>
              <OptionList options={WELL_STATUSES} value={form.wellStatus} />
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quality-grade">资料质量</Label>
            <select id="quality-grade" className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm" value={form.qualityGrade} onChange={(event) => update('qualityGrade', event.target.value)}>
              <OptionList options={QUALITY_GRADES} value={form.qualityGrade} />
            </select>
          </div>
        </div>
        <fieldset className="space-y-4 rounded-md border border-slate-200 p-4 dark:border-slate-800">
          <legend className="px-1 text-sm font-medium">测量通道配置</legend>
          <p className="text-xs ops-muted">
            入口和出口信号的物理语义及标定状态决定是否可以评估绝对流量差。保存时会保留当前井的通道配置。
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="outlet-signal-type">出口信号类型</Label>
              <select id="outlet-signal-type" className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm" value={form.outletSignalType} onChange={(event) => updateOutletSignalType(event.target.value)}>
                <OptionList options={OUTLET_SIGNAL_TYPE_OPTIONS} value={form.outletSignalType} />
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="outlet-signal-unit">出口信号单位</Label>
              <select id="outlet-signal-unit" className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm" value={form.outletSignalUnit} onChange={(event) => update('outletSignalUnit', event.target.value)}>
                <OptionList options={OUTLET_UNITS} value={form.outletSignalUnit} />
              </select>
            </div>
            <div className="flex items-center gap-2 sm:col-span-2">
              <input
                id="outlet-calibrated"
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={form.outletCalibrated}
                onChange={(event) => update('outletCalibrated', event.target.checked)}
              />
              <Label htmlFor="outlet-calibrated">出口通道已完成现场标定（真实流量类型必须勾选）</Label>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="outlet-profile-version">出口配置版本</Label>
              <Input id="outlet-profile-version" value={form.outletProfileVersion} maxLength={64} placeholder="例如：well-master-v1" onChange={(event) => update('outletProfileVersion', event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inlet-signal-type">入口信号类型</Label>
              <select id="inlet-signal-type" className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm" value={form.inletSignalType} onChange={(event) => updateInletSignalType(event.target.value)}>
                <OptionList options={INLET_SIGNAL_TYPE_OPTIONS} value={form.inletSignalType} />
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inlet-signal-unit">入口信号单位</Label>
              <select id="inlet-signal-unit" className="h-9 w-full rounded-md border border-input bg-input-background px-3 text-sm" value={form.inletSignalUnit} onChange={(event) => update('inletSignalUnit', event.target.value)}>
                <OptionList options={INLET_UNITS} value={form.inletSignalUnit} />
              </select>
            </div>
            <div className="flex items-center gap-2 sm:col-span-2">
              <input
                id="inlet-calibrated"
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                checked={form.inletCalibrated}
                onChange={(event) => update('inletCalibrated', event.target.checked)}
              />
              <Label htmlFor="inlet-calibrated">入口通道已完成现场标定（真实流量类型必须勾选）</Label>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="inlet-profile-version">入口配置版本</Label>
              <Input id="inlet-profile-version" value={form.inletProfileVersion} maxLength={64} placeholder="入口已标定时不能是 unconfigured" onChange={(event) => update('inletProfileVersion', event.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pit-calibration-identity">池体积标定标识 {isEditing && <span className="text-red-500">*</span>}</Label>
              <Input
                id="pit-calibration-identity"
                value={form.pitCalibrationIdentity}
                maxLength={128}
                placeholder="已批准的现场池体积标定标识，例如 CAL-PIT-2026-01"
                onChange={(event) => update('pitCalibrationIdentity', event.target.value)}
              />
              <p className="text-xs ops-muted">
                {isEditing
                  ? allowExistingUnconfigured ? '当前尚未配置标定；可保留 unconfigured，完成标定后填写已批准的标识。' : '请保留或填写已批准的现场池体积标定标识。'
                  : '尚未完成标定时可留空，系统会记录为未配置。'}
              </p>
            </div>
          </div>
        </fieldset>
        {(error || visibleValidationMessage || measurementMessage) && <div role="alert" className="flex gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-950 dark:bg-red-950/30 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error || visibleValidationMessage || measurementMessage}</span>
        </div>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>取消</Button>
          <Button type="submit" disabled={busy || Boolean(validationMessage) || unchanged}>
            {busy && <LoaderCircle className="animate-spin" />}
            {busy ? '保存中…' : isEditing ? '保存修改' : '创建井'}
          </Button>
        </DialogFooter>
        </fieldset>
      </form>
    </DialogContent>
  </Dialog>;
}
