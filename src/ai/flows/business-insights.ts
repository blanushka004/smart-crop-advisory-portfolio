'use server';

import { z } from 'genkit';
import { calculateFinancialEstimate, isSupportedReferenceCrop } from '@/lib/farmer';
import { createCropPlan } from '@/lib/crop-planning';
import { resolveCropIdentity } from '@/lib/crops';

const BusinessInsightsInputSchema = z.object({
  cropName: z.string().min(1), amount: z.number().finite().nonnegative().optional(), landSize: z.number().positive(),
  locationContext: z.string().optional(), language: z.string().default('en'), irrigationAvailability: z.string().optional(),
  assumptions: z.object({
    yieldPerArea: z.number().positive().optional(), yieldUnit: z.enum(['kg-per-acre','quintal-per-acre','kg-per-hectare','quintal-per-hectare']).optional(),
    sellingPrice: z.number().positive().optional(), priceUnit: z.enum(['inr-per-kg','inr-per-quintal']).optional(),
    cultivationCost: z.number().positive().optional(), costBasis: z.enum(['total-cycle','per-acre','per-hectare']).optional(),
    orchardStatus: z.enum(['new','non-bearing','bearing']).optional(), orchardAgeYears: z.number().nonnegative().optional(),
  }).optional(),
});

/** Calculation-first business estimate. Market prices remain clearly reference values until a verified feed is configured. */
export async function getBusinessInsights(input: z.infer<typeof BusinessInsightsInputSchema>) {
  input = BusinessInsightsInputSchema.parse(input);
  const crop = resolveCropIdentity(input.cropName)!;
  if (!isSupportedReferenceCrop(crop.canonicalName) || input.assumptions) {
    return { ...createCropPlan({ crop: input.cropName, area: input.landSize, areaUnit: 'acre', assumptions: input.assumptions }), marketStatus: 'reference_only' as const, marketMessage: 'Live market prices are not loaded. Use the official links below to check current mandi prices.' };
  }
  const estimate = calculateFinancialEstimate(crop.canonicalName, input.landSize, input.irrigationAvailability);
  const actualYield = input.amount;
  if (actualYield !== undefined) {
    estimate.totalYieldMin = actualYield; estimate.totalYieldMax = actualYield;
    estimate.revenueMin = actualYield * estimate.referencePriceMin;
    estimate.revenueMax = actualYield * estimate.referencePriceMax;
    estimate.profitMin = estimate.revenueMin - estimate.totalCostMax;
    estimate.profitMax = estimate.revenueMax - estimate.totalCostMin;
    estimate.roiMin = Math.round(estimate.profitMin / estimate.totalCostMax * 100);
    estimate.roiMax = Math.round(estimate.profitMax / estimate.totalCostMin * 100);
    if (actualYield === 0) throw new Error('Recorded yield is zero: cultivation costs are a loss and no finite break-even selling price exists.');
    estimate.breakEvenPriceMin = Math.round(estimate.totalCostMin / actualYield);
    estimate.breakEvenPriceMax = Math.round(estimate.totalCostMax / actualYield);
  }
  const yieldInfo = actualYield === undefined ? {
    ...estimate, actualYieldProvided: false,
    yieldAnalysis: `Reference yield range: ${estimate.totalYieldMin}–${estimate.totalYieldMax} quintals (${estimate.yieldPerAcreMin}–${estimate.yieldPerAcreMax} per acre).`,
  } : {
    ...estimate, actualYieldProvided: true, actualYield, actualYieldPerAcre: actualYield / input.landSize,
    yieldAnalysis: `Recorded yield: ${actualYield} quintals (${(actualYield / input.landSize).toFixed(1)} per acre). Compare it with the reference range of ${estimate.yieldPerAcreMin}–${estimate.yieldPerAcreMax} quintals per acre.`,
  };
  return {
    ...yieldInfo,
    profitAnalysis: `Estimated revenue is ₹${estimate.revenueMin.toLocaleString('en-IN')}–₹${estimate.revenueMax.toLocaleString('en-IN')}; after the estimated cultivation cost, profit is ₹${estimate.profitMin.toLocaleString('en-IN')}–₹${estimate.profitMax.toLocaleString('en-IN')}.`,
    marketStatus: 'reference_only' as const,
    marketMessage: 'No verified live mandi or buyer feed is connected. Price values are reference assumptions, not live prices; buyer verification is unavailable.',
  };
}
