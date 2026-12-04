import records from './data/budget-references.json' with { type: 'json' };
import { resolveIndiaRegion } from './india-regions';

export type BudgetReference = {
 id:string; cropId:string; variety:string|null; state:string; district:string|null;
 season:string; irrigation:string; method:string; dataYear:string; publicationDate:string|null; retrievedAt:string;
 source:string; url:string; sourceRecord:string; originalUnits:{currency:string;area:string;production:string|null;time:string};
 normalizedUnits:{cost:string;yield:string|null;time:string}; normalization:{cost:string;yield:string|null};
 methodology:string;
 valueType:string; costConcept:string; costPerHectare:number; a2FamilyLabour?:number; comprehensiveCost?:number;
 yieldQuintalPerHectare?:number; includes:string[]; excludes:string[];
 a2Breakdown?:Record<string,number>;
 components:Array<{sourceRow:number;label:string;sub:string;value:number}>;
};
export const budgetReferences = records as BudgetReference[];
export type BudgetContext = { state?:string; district?:string; variety?:string; season?:string; irrigation?:string; method?:string; costConcept?:string; targetYear?:number };
export type ReferenceMatch = { reference:BudgetReference; scope:'district-season'|'state-season'|'state-broader-system'; ageYears:number; limitations:string[] };

/** No interstate transfer, national average, interpolation or inflation adjustment.
 * Unknown system cells are a disclosed broader state reference, never a matched system.
 * beforeYear is exclusive, also used by the leakage-free benchmark.
 */
export function matchBudgetReference(cropId:string, context:BudgetContext, pool:readonly BudgetReference[]=budgetReferences, beforeYear=Infinity):ReferenceMatch|undefined {
 const state=resolveIndiaRegion(context.state).canonical;
 if (!state) return undefined;
 const enteredDistrict=context.district?.trim().toLowerCase();
 const district=state==='Kerala' && enteredDistrict==='kasargod'?'kasaragod':enteredDistrict;
 const specialized = context.method && !['unspecified','conventional','open-field'].includes(context.method);
 const candidates=pool.filter(r=>r.cropId===cropId && r.state===state && Number(r.dataYear.slice(0,4))<beforeYear &&
   Number(r.dataYear.slice(0,4))<=(context.targetYear ?? new Date().getFullYear()) &&
   (!r.district || r.district.toLowerCase()===district) &&
   (!r.variety || r.variety.toLowerCase()===context.variety?.trim().toLowerCase()) &&
   (!context.costConcept || r.costConcept===context.costConcept) &&
   (!specialized || r.method===context.method) &&
   (r.season==='unspecified' || r.season==='annual' || r.season===context.season) &&
   (r.irrigation==='unspecified' || r.irrigation===context.irrigation) && (r.method==='unspecified' || r.method===context.method));
 const specificity=(r:BudgetReference)=>Number(!!r.district)+Number(!!r.variety)+
   Number(r.season===context.season)+Number(r.irrigation!=='unspecified' && r.irrigation===context.irrigation)+
   Number(r.method!=='unspecified' && r.method===context.method);
 candidates.sort((a,b)=>b.dataYear.localeCompare(a.dataYear) || specificity(b)-specificity(a) || a.id.localeCompare(b.id));
 const reference=candidates[0];
 if (!reference) return undefined;
 if (candidates.some(r=>r.id!==reference.id && r.dataYear===reference.dataYear &&
   r.season===reference.season && r.irrigation===reference.irrigation && r.method===reference.method &&
   r.district===reference.district && r.variety===reference.variety && r.costConcept===reference.costConcept &&
   (r.costPerHectare!==reference.costPerHectare || r.yieldQuintalPerHectare!==reference.yieldQuintalPerHectare))) return undefined;
 // A materially different specialized system cannot inherit conventional survey figures.
 if (context.method && !['unspecified','conventional','open-field'].includes(context.method) && reference.method!==context.method) return undefined;
 const ageYears=(context.targetYear ?? new Date().getFullYear())-Number(reference.dataYear.slice(0,4));
 return { reference, scope:reference.district?'district-season':reference.season===context.season?'state-season':'state-broader-system', ageYears,
  limitations:['Historical survey costs; not adjusted to current prices.',reference.district?'District aggregate; variety, irrigation and method may differ.':'State aggregate; district, variety, irrigation and method may differ.','Selling price is a farmer assumption, not a guaranteed harvest price.'] };
}

export const expenseCategories = ['Land preparation','Seed','Sowing / transplanting','Fertilizer','Pesticides','Labour','Machinery and fuel','Irrigation','Harvesting','Processing and packaging','Storage, transport and marketing','Other'] as const;
export type ExpenseCategory=typeof expenseCategories[number];
export type ExpenseDraft=Partial<Record<ExpenseCategory,number>>;
export function sumExpenseDraft(draft:ExpenseDraft):{total:number;complete:boolean;missing:ExpenseCategory[]} {
 for (const [key,value] of Object.entries(draft)) {
  if (!expenseCategories.includes(key as ExpenseCategory) || !Number.isFinite(value) || value!<0) throw new Error('Invalid expense input.');
 }
 const missing=expenseCategories.filter(key=>draft[key]===undefined);
 return {total:Object.values(draft).reduce<number>((a,v)=>a+(v ?? 0),0),complete:missing.length===0,missing};
}
