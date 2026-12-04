export type CropSession = {
  id: string; farmerId: string; crop: string; farmArea: number; farmAreaUnit: 'acre' | 'hectare';
  cropId?: string; cropOriginalInput?: string; planningAssumptions?: Record<string, unknown>; budgetContext?:import('./budget-reference-engine').BudgetContext;
  variety?: string; sowingDate?: string; status: string; growthStage?: string;
};

export function ownedSession(farmerId: string | undefined, activeId: unknown, session: any): CropSession | null {
  return farmerId && typeof activeId === 'string' && session?.id === activeId && session?.farmerId === farmerId ? session : null;
}

export function sessionProfile(profile: any, session: CropSession | null) {
  if (!profile) return null;
  return {
    ...profile,
    activeCropSession: session,
    currentCrop: session?.crop,
    currentCropId: session?.cropId,
    cropOriginalInput: session?.cropOriginalInput,
    planningAssumptions: session?.planningAssumptions,
    intendedCrop: session?.crop,
    farmArea: session?.farmArea ?? profile.farmArea ?? profile.landSize,
    farmAreaUnit: session?.farmAreaUnit ?? profile.farmAreaUnit ?? 'acre',
    landSize: session?.farmArea ?? profile.farmArea ?? profile.landSize,
    variety: session?.variety,
    sowingDate: session?.sowingDate,
    growthStage: session?.growthStage,
    expenses: Array.isArray(profile.expenses) ? profile.expenses.filter((item: any) => item.sessionId === session?.id) : undefined,
    expectedYield: (session as any)?.expectedYield,
    soilAnalysis: profile.soilAnalysis?.sessionId === (session?.id ?? null) ? profile.soilAnalysis : undefined,
    latestDiseaseDiagnosis: profile.latestDiseaseDiagnosis?.sessionId === (session?.id ?? null) ? profile.latestDiseaseDiagnosis : undefined,
  };
}
