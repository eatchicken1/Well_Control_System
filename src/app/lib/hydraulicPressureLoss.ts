export interface HydraulicPressureLoss {
  status: string;
  profileId?: string;
  basis?: string;
  inletFlowLps?: number;
  bitDepthM?: number;
  pipeFrictionMpa?: number;
  junctionLossMpa?: number;
  nozzleLossMpa?: number;
  subtotalMpa?: number;
  transitionalFlow: boolean;
  shearOutsideFitRange: boolean;
  unmodeledInternalLosses: string[];
}

export function readHydraulicPressureLoss(value: unknown): HydraulicPressureLoss | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const row = value as Record<string, unknown>;
  if (typeof row.status !== 'string') return undefined;
  const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
  const subtotal = finite(row.subtotalMpa);
  if (row.status === 'estimated_subtotal' && subtotal === undefined) return undefined;
  const estimate = row.status === 'estimated_subtotal';
  return {
    status: row.status,
    profileId: typeof row.profileId === 'string' ? row.profileId : undefined,
    basis: typeof row.basis === 'string' ? row.basis : undefined,
    inletFlowLps: estimate ? finite(row.inletFlowLps) : undefined,
    bitDepthM: estimate ? finite(row.bitDepthM) : undefined,
    pipeFrictionMpa: estimate ? finite(row.pipeFrictionMpa) : undefined,
    junctionLossMpa: estimate ? finite(row.junctionLossMpa) : undefined,
    nozzleLossMpa: estimate ? finite(row.nozzleLossMpa) : undefined,
    subtotalMpa: estimate ? subtotal : undefined,
    transitionalFlow: estimate && row.transitionalFlow === true,
    shearOutsideFitRange: estimate && row.shearOutsideFitRange === true,
    unmodeledInternalLosses: estimate && Array.isArray(row.unmodeledInternalLosses)
      ? row.unmodeledInternalLosses.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [],
  };
}
