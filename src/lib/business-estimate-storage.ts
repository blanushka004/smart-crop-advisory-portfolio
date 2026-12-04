import type { CropPlanEstimate } from './crop-planning';
import type { BudgetContext } from './budget-reference-engine';

export type BusinessEstimateSnapshot = {
  ownerUid: string;
  crop: string;
  area: number;
  areaUnit: 'acre' | 'hectare';
  irrigationAvailability?: string;
  farmLocation?: string;
  budgetContext?: BudgetContext;
  cropId: string;
  originalCropInput: string;
  estimate: CropPlanEstimate;
  updatedAt: string;
};

export const BUSINESS_ESTIMATE_EVENT = 'smart-crop:business-estimate';

export function businessEstimateStorageKey(uid: string) {
  if (!uid.trim()) throw new Error('A Firebase UID is required.');
  return `businessEstimate:${uid}`;
}

export function saveBusinessEstimateSnapshot(snapshot: BusinessEstimateSnapshot, storage?: Pick<Storage, 'setItem'>) {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  target?.setItem(businessEstimateStorageKey(snapshot.ownerUid), JSON.stringify(snapshot));
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(BUSINESS_ESTIMATE_EVENT, { detail: snapshot }));
}

export function loadBusinessEstimateSnapshot(uid: string, storage?: Pick<Storage, 'getItem'>): BusinessEstimateSnapshot | null {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  try {
    const parsed = JSON.parse(target?.getItem(businessEstimateStorageKey(uid)) ?? 'null') as BusinessEstimateSnapshot | null;
    if (!parsed || parsed.ownerUid !== uid || !parsed.estimate || !Number.isFinite(parsed.area) || parsed.area <= 0) return null;
    return parsed;
  } catch { return null; }
}
