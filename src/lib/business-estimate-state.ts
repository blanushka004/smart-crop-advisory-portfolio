import { areaToAcres } from './farmer';
import { createCropPlan, type CropPlanEstimate, type FarmerPlanningAssumptions } from './crop-planning';
import type { BudgetContext } from './budget-reference-engine';

import type { BusinessEstimateSnapshot } from './business-estimate-storage';
export { BUSINESS_ESTIMATE_EVENT, businessEstimateStorageKey, loadBusinessEstimateSnapshot, saveBusinessEstimateSnapshot } from './business-estimate-storage';
export type { BusinessEstimateSnapshot } from './business-estimate-storage';

export type BusinessDraftStatus = 'empty-crop' | 'invalid-area' | 'needs-assumptions' | 'ready';

export function businessDraftStatus(input: { crop: string; area: string | number; areaUnit: 'acre' | 'hectare'; assumptions?: FarmerPlanningAssumptions }): BusinessDraftStatus {
  if (!input.crop.trim()) return 'empty-crop';
  try { areaToAcres(Number(input.area), input.areaUnit); } catch { return 'invalid-area'; }
  try {
    const plan = createCropPlan({ crop: input.crop, area: Number(input.area), areaUnit: input.areaUnit, assumptions: input.assumptions });
    return plan.complete ? 'ready' : 'needs-assumptions';
  } catch { return 'needs-assumptions'; }
}

export function createBusinessEstimateSnapshot(input: {
  uid: string; crop: string; area: number; areaUnit: 'acre' | 'hectare'; irrigationAvailability?: string; farmLocation?: string; assumptions?: FarmerPlanningAssumptions; budgetContext?:BudgetContext;
}): BusinessEstimateSnapshot {
  areaToAcres(input.area, input.areaUnit);
  const estimate = createCropPlan({ crop: input.crop, area: input.area, areaUnit: input.areaUnit, irrigationAvailability: input.irrigationAvailability, assumptions: input.assumptions, budgetContext:input.budgetContext });
  return {
    ownerUid: input.uid,
    crop: input.crop.trim(),
    cropId: estimate.identity.id,
    originalCropInput: input.crop.trim(),
    area: input.area,
    areaUnit: input.areaUnit,
    irrigationAvailability: input.irrigationAvailability,
    farmLocation: input.farmLocation,
    budgetContext:input.budgetContext,
    estimate,
    updatedAt: new Date().toISOString(),
  } satisfies BusinessEstimateSnapshot;
}

