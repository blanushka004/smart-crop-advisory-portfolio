import { areaToAcres, calculateFinancialEstimate, isSupportedReferenceCrop, type FinancialEstimate } from './farmer';
import { resolveCropIdentity, type CropIdentity } from './crops';
import { planningReferencesFor, type CropPlanningReference } from './crop-references';
import { matchBudgetReference, sumExpenseDraft, type BudgetContext, type ExpenseDraft, type ReferenceMatch } from './budget-reference-engine';

export type YieldUnit = 'kg-per-acre' | 'quintal-per-acre' | 'kg-per-hectare' | 'quintal-per-hectare' | 'tonne-per-hectare';
export type PriceUnit = 'inr-per-kg' | 'inr-per-quintal';
export type CostBasis = 'per-acre' | 'per-hectare' | 'total-cycle';
export type OrchardStatus = 'new' | 'non-bearing' | 'bearing';

export type FarmerPlanningAssumptions = {
  yieldPerArea?: number;
  yieldUnit?: YieldUnit;
  sellingPrice?: number;
  priceUnit?: PriceUnit;
  cultivationCost?: number;
  costBasis?: CostBasis;
  orchardStatus?: OrchardStatus;
  orchardAgeYears?: number;
  yieldSourceId?: string;
  expenses?: ExpenseDraft;
  expenseMode?: 'aggregate' | 'components';
  establishmentCost?: number;
  financingCost?: number;
  durationDays?: number;
  scenarioVariationPercent?: number;
  referenceComponentOverrides?: Record<string,number>;
  referenceOverrideSourceId?: string;
};

export type CropPlanEstimate = {
  identity: CropIdentity;
  area: number;
  areaUnit: 'acre' | 'hectare';
  acreage: number;
  basis: 'project-reference' | 'farmer-input' | 'partial' | 'official-reference';
  regionalReference?: ReferenceMatch;
  historicalCostReference?: CropPlanningReference;
  costConcept?: string;
  partialExpenseTotal?: number;
  missingExpenseCategories?: string[];
  operatingCost?: number; establishmentCost?:number; financingCost?:number;
  marginPercent?:number; costPerAcre?:number; durationDays?:number;
  scenarios?: Array<{name:'low'|'base'|'high';revenue:number;profit:number}>;
  referenceExpenseBreakdown?: Record<string,number>;
  complete: boolean;
  missingInputs: Array<'cropClarification' | 'orchardStatus' | 'orchardAgeYears' | 'yieldPerArea' | 'sellingPrice' | 'cultivationCost'>;
  immediateHarvestExpected: boolean;
  totalCostMin?: number; totalCostMax?: number;
  yieldPerAcreMin?: number; yieldPerAcreMax?: number;
  totalYieldMin?: number; totalYieldMax?: number;
  unit: 'quintal';
  referencePriceMin?: number; referencePriceMax?: number;
  revenueMin?: number; revenueMax?: number;
  profitMin?: number; profitMax?: number;
  roiMin?: number; roiMax?: number;
  breakEvenPriceMin?: number; breakEvenPriceMax?: number;
  breakEvenYieldMin?: number; breakEvenYieldMax?: number;
  costs?: FinancialEstimate['costs'];
  assumptions: string[];
  reference?: FinancialEstimate['reference'] | {
    source: 'National Horticulture Board, Model Bankable Project of Mango';
    url: 'https://www.nhb.gov.in/report_files/mango/MANGO.htm';
    geography: 'India model project; local conditions vary';
    year: 'Publication date not stated';
    referenceType: 'Official historical model; structure only, not current prices';
    costUnit: 'Farmer input required'; yieldUnit: 'Farmer input required'; priceUnit: 'Farmer input required';
  };
  farmerInputs: FarmerPlanningAssumptions;
  yieldSource?: ReturnType<typeof planningReferencesFor>[number];
};

function positive(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

function yieldQuintalsPerAcre(value: number, unit: YieldUnit): number {
  if (unit === 'tonne-per-hectare') return value * 10 / 2.471053814671653;
  if (unit === 'kg-per-acre') return value / 100;
  if (unit === 'kg-per-hectare') return value / 100 / 2.471053814671653;
  if (unit === 'quintal-per-hectare') return value / 2.471053814671653;
  return value;
}

function pricePerQuintal(value: number, unit: PriceUnit): number {
  return unit === 'inr-per-kg' ? value * 100 : value;
}

function totalCost(value: number, basis: CostBasis, acreage: number): number {
  if (basis === 'per-acre') return value * acreage;
  if (basis === 'per-hectare') return value * (acreage / 2.471053814671653);
  return value;
}

export function createCropPlan(input: {
  crop: string;
  area: number;
  areaUnit: 'acre' | 'hectare';
  irrigationAvailability?: string;
  budgetContext?: BudgetContext;
  assumptions?: FarmerPlanningAssumptions;
}): CropPlanEstimate {
  const identity = resolveCropIdentity(input.crop);
  if (!identity) throw new Error('Choose a crop before calculating.');
  const acreage = areaToAcres(input.area, input.areaUnit);
  const original = input.assumptions ?? {};
  const regionalReference=matchBudgetReference(identity.id,input.budgetContext ?? {});
  const eligibleReference=identity.kind!=='perennial' || (original.orchardStatus==='bearing' && (original.orchardAgeYears ?? 0)>0);
  const source=eligibleReference ? regionalReference?.reference : undefined;
  const supplied:FarmerPlanningAssumptions={...original};
  let referenceExpenseBreakdown=source?.a2Breakdown?{...source.a2Breakdown}:undefined;
  const hasReferenceOverrides=source?.id===original.referenceOverrideSourceId && Object.keys(original.referenceComponentOverrides ?? {}).length>0;
  if (hasReferenceOverrides && original.referenceComponentOverrides && referenceExpenseBreakdown) {
    for (const [key,value] of Object.entries(original.referenceComponentOverrides)) {
      if (!(key in referenceExpenseBreakdown) || !Number.isFinite(value) || value<0) throw new Error('Invalid reference component override.');
      referenceExpenseBreakdown[key]=value;
    }
  }
  if (source && supplied.cultivationCost===undefined && supplied.expenseMode!=='components') {
    supplied.cultivationCost=hasReferenceOverrides && referenceExpenseBreakdown?Number(Object.values(referenceExpenseBreakdown).reduce((a,b)=>a+b,0).toFixed(5)):source.costPerHectare; supplied.costBasis='per-hectare';
  }
  const historicalCostReference = !source && supplied.cultivationCost === undefined && supplied.expenseMode !== 'components'
    ? planningReferencesFor(identity.id).find(reference => reference.investment)
    : undefined;
  if (historicalCostReference?.investment) {
    supplied.cultivationCost = historicalCostReference.investment.cultivationPerAcre;
    supplied.costBasis = 'per-acre';
  }
  if (source?.yieldQuintalPerHectare !== undefined && supplied.yieldPerArea===undefined) {
    supplied.yieldPerArea=source.yieldQuintalPerHectare; supplied.yieldUnit='quintal-per-hectare';
  }
  const yieldSource = supplied.yieldSourceId ? planningReferencesFor(identity.id).find(reference => reference.id === supplied.yieldSourceId && reference.yield?.value === supplied.yieldPerArea && reference.yield?.unit === supplied.yieldUnit) : undefined;
  for (const key of ['yieldPerArea', 'sellingPrice', 'cultivationCost', 'orchardAgeYears'] as const) {
    if (supplied[key] !== undefined && (!Number.isFinite(supplied[key]) || supplied[key]! < 0)) throw new Error('Enter positive planning values or leave them blank.');
  }
  for (const key of ['establishmentCost','financingCost','durationDays','scenarioVariationPercent'] as const) if (supplied[key]!==undefined && (!Number.isFinite(supplied[key]) || supplied[key]!<0)) throw new Error('Invalid planning value.');
  if ((supplied.scenarioVariationPercent ?? 0)>100 || supplied.durationDays===0) throw new Error('Invalid planning value.');
  if (supplied.yieldUnit && !['kg-per-acre','quintal-per-acre','kg-per-hectare','quintal-per-hectare','tonne-per-hectare'].includes(supplied.yieldUnit)) throw new Error('Invalid yield unit.');
  if (supplied.priceUnit && !['inr-per-kg','inr-per-quintal'].includes(supplied.priceUnit)) throw new Error('Invalid price unit.');
  if (supplied.costBasis && !['per-acre','per-hectare','total-cycle'].includes(supplied.costBasis)) throw new Error('Invalid cost basis.');
  const expenseDraft=supplied.expenseMode==='components'?sumExpenseDraft(supplied.expenses ?? {}):undefined;
  const hasFarmerValues = ['yieldPerArea','sellingPrice','cultivationCost'].some(key=>supplied[key as keyof FarmerPlanningAssumptions]!==undefined) || !!expenseDraft;

  if (isSupportedReferenceCrop(identity.canonicalName) && !hasFarmerValues && !input.budgetContext?.state) {
    const estimate = calculateFinancialEstimate(identity.canonicalName, acreage, input.irrigationAvailability);
    return { ...estimate, identity, area: input.area, areaUnit: input.areaUnit, acreage, basis: 'project-reference', complete: true, missingInputs: [], immediateHarvestExpected: true, farmerInputs: supplied };
  }

  const missingInputs: CropPlanEstimate['missingInputs'] = [];
  if (identity.clarificationOptions) missingInputs.push('cropClarification');
  const isMango = identity.kind === 'perennial';
  if (isMango && !supplied.orchardStatus) missingInputs.push('orchardStatus');
  if (isMango && supplied.orchardStatus === 'bearing' && !(Number(supplied.orchardAgeYears)>0)) missingInputs.push('orchardAgeYears');
  const immediateHarvestExpected = !isMango || (supplied.orchardStatus === 'bearing' && Number(supplied.orchardAgeYears)>0);
  if (immediateHarvestExpected && (positive(supplied.yieldPerArea)===undefined || !supplied.yieldUnit)) missingInputs.push('yieldPerArea');
  if (immediateHarvestExpected && (positive(supplied.sellingPrice)===undefined || !supplied.priceUnit)) missingInputs.push('sellingPrice');
  if (expenseDraft ? !expenseDraft.complete : (positive(supplied.cultivationCost)===undefined || !supplied.costBasis)) missingInputs.push('cultivationCost');

  const perAcreYield = positive(supplied.yieldPerArea)!==undefined && supplied.yieldUnit
    ? yieldQuintalsPerAcre(positive(supplied.yieldPerArea)!, supplied.yieldUnit) : undefined;
  const unitPrice = positive(supplied.sellingPrice)!==undefined && supplied.priceUnit
    ? pricePerQuintal(positive(supplied.sellingPrice)!, supplied.priceUnit) : undefined;
  const applicableCost = expenseDraft ? (expenseDraft.complete ? expenseDraft.total : undefined) : positive(supplied.cultivationCost)!==undefined && supplied.costBasis
    ? totalCost(positive(supplied.cultivationCost)!, supplied.costBasis, acreage) : undefined;
  // Reference A2/Cost A already includes financing; extras would double count it.
  if (source && original.cultivationCost===undefined && !expenseDraft && supplied.financingCost!==undefined) throw new Error('Reference includes financing. Replace the aggregate before adding financing.');
  const includedFinance=source && original.cultivationCost===undefined && !expenseDraft && referenceExpenseBreakdown ? referenceExpenseBreakdown['Financing costs']*acreage/2.471053814671653 : undefined;
  const operatingCost=applicableCost===undefined?undefined:applicableCost-(includedFinance ?? 0);
  const cost=applicableCost===undefined?undefined:applicableCost+(supplied.establishmentCost ?? 0)+(supplied.financingCost ?? 0);
  const production = immediateHarvestExpected && perAcreYield!==undefined ? perAcreYield * acreage : undefined;
  const revenue = production!==undefined && unitPrice!==undefined ? production * unitPrice : undefined;
  const profit = revenue !== undefined && cost !== undefined ? revenue - cost : undefined;
  const roi = profit !== undefined && cost ? Math.round(profit / cost * 100) : undefined;
  if ([cost,production,revenue,profit].some(v=>v!==undefined && !Number.isFinite(v))) throw new Error('Planning values exceed supported limits.');

  const assumptions = [
    'Crop, area and all entered planning values remain farmer-provided until saved.',
    'Farmer-provided yield, price and cost are planning assumptions, not verified market data or guaranteed returns.',
  ];
  if (isMango && supplied.orchardStatus !== 'bearing') assumptions.push('A new or non-bearing perennial crop has no immediate harvest revenue in this plan. Establishment and maintenance costs can still be recorded.');
  if (source) assumptions.push(`Historical ${source.costConcept}, ${source.state}, ${source.dataYear}; not inflation-adjusted. ${source.district ? `District ${source.district}; production system unspecified` : 'District and production system unspecified'}; selling price must be supplied.`);

  return {
    identity, area: input.area, areaUnit: input.areaUnit, acreage,
    basis: missingInputs.length ? 'partial' : source || historicalCostReference ? 'official-reference' : 'farmer-input', complete: missingInputs.length === 0,
    missingInputs, immediateHarvestExpected, farmerInputs: original, yieldSource,
    regionalReference:source?regionalReference:undefined,
    historicalCostReference,
    referenceExpenseBreakdown,
    costConcept:source && original.cultivationCost===undefined && !expenseDraft?(hasReferenceOverrides?`Adjusted ${source.costConcept}`:source.costConcept):historicalCostReference?'Reference estimate':'Farmer-provided cost',
    partialExpenseTotal:expenseDraft?.total, missingExpenseCategories:expenseDraft?.missing,
    operatingCost, establishmentCost:supplied.establishmentCost, financingCost:includedFinance ?? supplied.financingCost,
    costPerAcre:cost===undefined?undefined:cost/acreage,
    durationDays:supplied.durationDays ?? (identity.kind==='perennial'?365:undefined),
    marginPercent:profit!==undefined && revenue?100*profit/revenue:undefined,
    scenarios:revenue!==undefined && cost!==undefined && supplied.scenarioVariationPercent!==undefined ? (['low','base','high'] as const).map((name,i)=>{
      const factor=1+(i-1)*supplied.scenarioVariationPercent!/100;return {name,revenue:revenue*factor*factor,profit:revenue*factor*factor-cost*(2-factor)};
    }):undefined,
    totalCostMin: cost, totalCostMax: cost,
    yieldPerAcreMin: production !== undefined ? perAcreYield : undefined, yieldPerAcreMax: production !== undefined ? perAcreYield : undefined,
    totalYieldMin: production, totalYieldMax: production, unit: 'quintal',
    referencePriceMin: unitPrice, referencePriceMax: unitPrice,
    revenueMin: revenue, revenueMax: revenue,
    profitMin: profit, profitMax: profit, roiMin: roi, roiMax: roi,
    breakEvenPriceMin: cost !== undefined && production ? cost / production : undefined,
    breakEvenPriceMax: cost !== undefined && production ? cost / production : undefined,
    breakEvenYieldMin: cost !== undefined && unitPrice ? cost / unitPrice : undefined,
    breakEvenYieldMax: cost !== undefined && unitPrice ? cost / unitPrice : undefined,
    assumptions,
    reference: isMango ? {
      source: 'National Horticulture Board, Model Bankable Project of Mango',
      url: 'https://www.nhb.gov.in/report_files/mango/MANGO.htm',
      geography: 'India model project; local conditions vary', year: 'Publication date not stated',
      referenceType: 'Official historical model; structure only, not current prices',
      costUnit: 'Farmer input required', yieldUnit: 'Farmer input required', priceUnit: 'Farmer input required',
    } : undefined,
  };
}
