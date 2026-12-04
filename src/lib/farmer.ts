export type CropSessionStatus = 'PLANNED' | 'SOWN' | 'GROWING' | 'HARVEST_READY' | 'HARVESTED' | 'COMPLETED';

export type FarmerContext = {
  name?: string; farmerId?: string; preferredLanguage?: string; location?: unknown; farmArea?: number; farmAreaUnit?: 'acre' | 'hectare';
  soilType?: string; soilAnalysis?: unknown; irrigationAvailability?: string; previousCrops?: unknown[]; budget?: number; seasonalRainfall?: number;
  activeCropSession?: Record<string, unknown>; currentCrop?: string; variety?: string; sowingDate?: string; growthStage?: string;
  weather?: unknown; latestDiseaseDiagnosis?: unknown; expenses?: unknown[]; expectedYield?: unknown; harvestHistory?: unknown[];
  planningDraft?: unknown; cropContextStatus?: string;
};

export type CostLine = { category: string; amountMin: number; amountMax: number };
export type FinancialEstimate = {
  costs: CostLine[]; totalCostMin: number; totalCostMax: number;
  yieldPerAcreMin: number; yieldPerAcreMax: number; totalYieldMin: number; totalYieldMax: number; unit: 'quintal';
  referencePriceMin: number; referencePriceMax: number; revenueMin: number; revenueMax: number;
  profitMin: number; profitMax: number; roiMin: number; roiMax: number; breakEvenPriceMin: number; breakEvenPriceMax: number;
  reliability: 'reference estimate'; assumptions: string[];
  reference: { source: 'Smart Crop project planning assumptions'; geography: 'India-wide illustrative range'; year: 'Undocumented'; referenceType: 'Project estimate'; costUnit: 'INR per acre'; yieldUnit: 'quintal per acre'; priceUnit: 'INR per quintal' };
};

type CropReference = { aliases: string[]; yield: [number, number]; price: [number, number]; costs: Record<string, [number, number]> };
const references: CropReference[] = [
  { aliases: ['rice', 'paddy', 'basmati', 'వరి', 'బియ్యం', 'चावल', 'धान', 'அரிசி', 'நெல்', 'ಅಕ್ಕಿ', 'ಭತ್ತ', 'അരി', 'നെല്ല്', 'तांदूळ', 'ચોખા', 'ડાંગર', 'ধান', 'চাল', 'ਚੌਲ', 'ਝੋਨਾ', 'ଧାନ', 'ଚାଉଳ'], yield: [18, 28], price: [2100, 3200], costs: { Seed: [1400, 2800], 'Land preparation': [3500, 6000], Fertilizer: [4500, 7500], Labour: [8000, 14000], Irrigation: [2500, 5500], Pesticides: [1800, 4200], Harvesting: [4500, 7500], Transport: [1200, 2600], Other: [1000, 2500] } },
  { aliases: ['maize', 'corn', 'మొక్కజొన్న', 'मक्का', 'மக்காச்சோளம்', 'ಮೆಕ್ಕೆಜೋಳ', 'ചോളം', 'मका', 'મકાઈ', 'ভুট্টা', 'ਮੱਕੀ', 'ମକା'], yield: [20, 35], price: [1800, 2600], costs: { Seed: [1800, 3200], 'Land preparation': [3000, 5500], Fertilizer: [4000, 7000], Labour: [5500, 9500], Irrigation: [1800, 4000], Pesticides: [1500, 3500], Harvesting: [3500, 6000], Transport: [1000, 2300], Other: [1000, 2200] } },
  { aliases: ['wheat', 'గోధుమ', 'గోధుమలు', 'गेहूं', 'गेहूँ', 'கோதுமை', 'ಗೋಧಿ', 'ഗോതമ്പ്', 'गहू', 'ઘઉં', 'গম', 'ਕਣਕ', 'ଗହମ'], yield: [16, 25], price: [2200, 2900], costs: { Seed: [1800, 3000], 'Land preparation': [3000, 5000], Fertilizer: [4200, 7000], Labour: [5000, 8500], Irrigation: [2300, 4500], Pesticides: [1200, 2800], Harvesting: [3200, 6000], Transport: [1000, 2200], Other: [900, 2000] } },
  { aliases: ['cotton', 'పత్తి', 'कपास', 'பருத்தி', 'ಹತ್ತಿ', 'പരുത്തി', 'कापूस', 'કપાસ', 'তুলা', 'ਕਪਾਹ', 'କਪਾਹ', 'କପା'], yield: [7, 14], price: [5500, 7800], costs: { Seed: [1700, 3500], 'Land preparation': [3500, 6000], Fertilizer: [4500, 8000], Labour: [7000, 13000], Irrigation: [2000, 5000], Pesticides: [4500, 10000], Harvesting: [7000, 15000], Transport: [1200, 3000], Other: [1500, 3500] } },
];
export function areaToAcres(area: number, unit: string = 'acre'): number {
  if (!Number.isFinite(area) || area <= 0 || area > 1_000_000) throw new Error('Enter a positive farm area.');
  if (unit !== 'acre' && unit !== 'hectare') throw new Error('Choose acres or hectares.');
  return unit === 'hectare' ? area * 2.471053814671653 : area;
}
export function isSupportedReferenceCrop(crop: string): boolean {
  const name = crop.trim().toLowerCase();
  return references.some(r => r.aliases.some(alias => new RegExp(`(^|\\s)${alias}($|\\s)`).test(name)));
}
export const supportedReferenceCrops = ['Paddy', 'Maize', 'Wheat', 'Cotton'] as const;
export function getCropReference(crop: string): CropReference {
  const name = crop.trim().toLowerCase();
  const ref = references.find(r => r.aliases.some(alias => new RegExp(`(^|\\s)${alias}($|\\s)`).test(name)));
  if (!ref) throw new Error('No reference estimate is available for this crop. Use maize, wheat, paddy/rice or cotton, or obtain local cost and yield data.');
  return ref;
}
export function calculateFinancialEstimate(crop: string, acreage: number, irrigationAvailability?: string): FinancialEstimate {
  const area = areaToAcres(acreage); const ref = getCropReference(crop);
  const irrigationMultiplier = irrigationAvailability?.toLowerCase().includes('rain') ? 0.7 : 1;
  const costs = Object.entries(ref.costs).map(([category, range]) => ({ category, amountMin: Math.round(range[0] * area * (category === 'Irrigation' ? irrigationMultiplier : 1)), amountMax: Math.round(range[1] * area * (category === 'Irrigation' ? irrigationMultiplier : 1)) }));
  const totalCostMin = costs.reduce((sum, item) => sum + item.amountMin, 0); const totalCostMax = costs.reduce((sum, item) => sum + item.amountMax, 0);
  if (totalCostMin <= 0) throw new Error('Farm area is too small for a reliable whole-rupee reference estimate.');
  const totalYieldMin = ref.yield[0] * area; const totalYieldMax = ref.yield[1] * area;
  const revenueMin = totalYieldMin * ref.price[0]; const revenueMax = totalYieldMax * ref.price[1];
  return { costs, totalCostMin, totalCostMax, yieldPerAcreMin: ref.yield[0], yieldPerAcreMax: ref.yield[1], totalYieldMin, totalYieldMax, unit: 'quintal', referencePriceMin: ref.price[0], referencePriceMax: ref.price[1], revenueMin, revenueMax, profitMin: revenueMin - totalCostMax, profitMax: revenueMax - totalCostMin, roiMin: Math.round(((revenueMin - totalCostMax) / totalCostMax) * 100), roiMax: Math.round(((revenueMax - totalCostMin) / totalCostMin) * 100), breakEvenPriceMin: Math.round(totalCostMin / totalYieldMax), breakEvenPriceMax: Math.round(totalCostMax / totalYieldMin), reliability: 'reference estimate', reference: { source: 'Smart Crop project planning assumptions', geography: 'India-wide illustrative range', year: 'Undocumented', referenceType: 'Project estimate', costUnit: 'INR per acre', yieldUnit: 'quintal per acre', priceUnit: 'INR per quintal' }, assumptions: ['Per-acre reference ranges are used; actual input costs, yield and selling prices vary by district, season and crop management.', 'Illustrative INR assumptions without a verified district or date source; not live mandi prices or guaranteed profit. Land rent, financing and family labour may differ or be excluded. Confirm with local extension services before investing.'] };
}

export function buildFarmerContext(profile: Record<string, any> | null, weather?: unknown, soil?: unknown, diagnosis?: unknown): FarmerContext {
  if (!profile) return { weather, soilAnalysis: soil, latestDiseaseDiagnosis: diagnosis };
  return { planningDraft: profile.planningDraft ? { crop: profile.planningDraft.crop, cropId: profile.planningDraft.cropId, area: profile.planningDraft.area, areaUnit: profile.planningDraft.areaUnit, farmLocation: profile.planningDraft.farmLocation, budgetContext:profile.planningDraft.budgetContext, assumptions: profile.planningDraft.estimate?.farmerInputs, saved: false } : undefined, cropContextStatus: profile.cropContextStatus, name: profile.nameConfirmedBy === profile.id && typeof profile.name === 'string' ? profile.name.trim() || undefined : undefined, farmerId: profile.id, preferredLanguage: profile.preferredLanguage, location: profile.location || profile.farmLocation || profile.planningDraft?.farmLocation, farmArea: profile.farmArea ?? profile.landSize, farmAreaUnit: profile.farmAreaUnit ?? 'acre', soilType: profile.soilType, soilAnalysis: soil ?? profile.soilAnalysis, irrigationAvailability: profile.irrigationAvailability, previousCrops: profile.previousCrops, budget: profile.budget, seasonalRainfall: profile.seasonalRainfall, activeCropSession: profile.activeCropSession, currentCrop: profile.currentCrop ?? profile.intendedCrop, variety: profile.variety, sowingDate: profile.sowingDate, growthStage: profile.growthStage, weather, latestDiseaseDiagnosis: diagnosis ?? profile.latestDiseaseDiagnosis, expenses: profile.expenses, expectedYield: profile.expectedYield, harvestHistory: profile.harvestHistory };
}

export type CropRecommendation = { crop: string; suitabilityScore: number; investmentMin: number; investmentMax: number; expectedYieldMin: number; expectedYieldMax: number; expectedRevenueMin: number; expectedRevenueMax: number; expectedProfitMin: number; expectedProfitMax: number; durationDays: number; waterRequirement: 'low' | 'medium' | 'high'; riskLevel: 'low' | 'moderate' | 'high'; reasons: string[]; cautions: string[] };
export function recommendCrops(input: { acreage: number; irrigationAvailability?: string; previousCrops?: unknown[]; budget?: number; soilType?: string; rainfall?: number; location?: string }): CropRecommendation[] {
  const candidates = [{ crop: 'Maize', days: 120, water: 'medium' as const }, { crop: 'Wheat', days: 135, water: 'medium' as const }, { crop: 'Paddy', days: 135, water: 'high' as const }, { crop: 'Cotton', days: 170, water: 'medium' as const }];
  const history = JSON.stringify(input.previousCrops ?? []).toLowerCase(); const rainfed = input.irrigationAvailability?.toLowerCase().includes('rain');
  return candidates.map(candidate => {
    const estimate = calculateFinancialEstimate(candidate.crop, input.acreage, input.irrigationAvailability);
    let score = 70; const reasons = ['Uses the recorded farm area and reference cultivation costs.']; const cautions = ['Expected yield, price and profit are ranges, not guarantees.', 'These are illustrative budget comparisons, not validated crop suitability scores. Confirm local season, soil test, rainfall and water access with an agronomist.'];
    if (!input.soilType) cautions.push('Soil type is missing; record it and obtain a soil test before selecting a crop.');
    else reasons.push(`Recorded soil: ${input.soilType}; local soil-test interpretation is still needed.`);
    if (!input.location) cautions.push('Location is missing; season and district suitability have not been checked.');
    if (input.rainfall === undefined) cautions.push('Seasonal rainfall is unknown; water supply needs confirmation.');
    else {
      reasons.push(`Farmer-provided seasonal rainfall assumption: ${input.rainfall} mm, not a forecast.`);
      if (input.rainfall < 600 && rainfed && candidate.water === 'high') { score -= 15; cautions.push('Low recorded rainfall and no irrigation may not support this high-water crop.'); }
    }
    if (rainfed && candidate.water === 'high') { score -= 22; cautions.push('High water requirement may be unsuitable with rain-only irrigation.'); }
    if (history.includes(candidate.crop.toLowerCase())) { score -= 12; cautions.push('This crop appears in recent history; check rotation, pest and nutrient needs before repeating it.'); } else if (input.previousCrops?.length) reasons.push('It does not appear in the recorded recent crop history, supporting rotation diversity.');
    if (input.budget !== undefined && estimate.totalCostMin > input.budget) { score -= 15; cautions.push('Reference minimum investment is above the recorded budget.'); }
    const riskLevel: CropRecommendation['riskLevel'] = score < 55 ? 'high' : score < 70 ? 'moderate' : 'low';
    return { crop: candidate.crop, suitabilityScore: Math.max(20, score), investmentMin: estimate.totalCostMin, investmentMax: estimate.totalCostMax, expectedYieldMin: estimate.totalYieldMin, expectedYieldMax: estimate.totalYieldMax, expectedRevenueMin: estimate.revenueMin, expectedRevenueMax: estimate.revenueMax, expectedProfitMin: estimate.profitMin, expectedProfitMax: estimate.profitMax, durationDays: candidate.days, waterRequirement: candidate.water, riskLevel, reasons, cautions };
  }).sort((a, b) => b.suitabilityScore - a.suitabilityScore).slice(0, 3);
}

/**
 * Builds the chat recommendation cards from the same deterministic reference
 * calculations as the Business page. An AI answer may trigger these cards,
 * but it never supplies their yield, investment, revenue or profit values.
 */
export function referenceCropRecommendations(profile: FarmerContext): CropRecommendation[] {
  if (!Number.isFinite(Number(profile.farmArea)) || Number(profile.farmArea) <= 0) return [];
  try {
    return recommendCrops({
      acreage: areaToAcres(Number(profile.farmArea), profile.farmAreaUnit ?? 'acre'),
      irrigationAvailability: profile.irrigationAvailability,
      previousCrops: profile.previousCrops,
      budget: Number.isFinite(Number(profile.budget)) ? Number(profile.budget) : undefined,
      soilType: profile.soilType,
      rainfall: Number.isFinite(Number(profile.seasonalRainfall)) ? Number(profile.seasonalRainfall) : undefined,
      location: typeof profile.location === 'string' ? profile.location : undefined,
    });
  } catch {
    return [];
  }
}
