'use client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { expenseCategories, type ExpenseDraft } from '@/lib/budget-reference-engine';
import type { CropPlanEstimate } from '@/lib/crop-planning';
import { formatInr } from '@/lib/formatting';

export function ExpenseEditor({value,onChange,t}:{value:ExpenseDraft;onChange:(v:ExpenseDraft)=>void;t:(k:string)=>string}) {
 return <div className="space-y-3"><p className="text-sm">{t('Enter every applicable expense, including zero for items not needed. Blank costs remain missing. These totals replace the aggregate cost.')}</p>{expenseCategories.map(key=><div key={key}><Label htmlFor={`expense-${key}`}>{t(key)}</Label><Input id={`expense-${key}`} type="number" min="0" step="any" value={value[key] ?? ''} onChange={e=>onChange({...value,[key]:e.target.value===''?undefined:Number(e.target.value)})}/></div>)}</div>;
}

export function BudgetDetails({plan,t,locale,onReferenceChange}:{plan:CropPlanEstimate;t:(k:string)=>string;locale:string;onReferenceChange?:(key:string,value:number|undefined)=>void}) {
 const match=plan.regionalReference; const r=match?.reference;
 const definitionLabel=r?.costConcept==='A2'?'A2 includes paid costs, valued own inputs, depreciation, working-capital interest and leased rent; excludes family labour and owned land rental value.':'Kerala Cost A includes hired labour, inputs, repairs, taxes, other expenses and working-capital interest; excludes household labour and interest on land and fixed capital.';
 const basisLabel=plan.basis==='project-reference'?'Project estimate':r && (plan.costConcept===r.costConcept || plan.costConcept===`Adjusted ${r.costConcept}`)?'Reference estimate':'Farmer-provided assumptions';
 const money=(v:number|undefined)=>v===undefined?t('Not available'):formatInr(v,locale);
 return <section data-testid="budget-details" className="rounded-3xl bg-card border p-5 space-y-3 break-words">
  {r && <><h2 className="font-bold">{t('Official cultivation-cost reference')}</h2><p>{t(r.state)}{r.district && <> · {r.district}</>} · {t(r.season)} · {r.dataYear} · {r.source}</p><p>{t('Cost definition')}: {r.costConcept} · {t('per-hectare')}: {money(r.costPerHectare)}</p>
   <p>{t('Historical survey costs; not adjusted to current prices.')}</p><p>{t(r.district?'District aggregate; variety, irrigation and method may differ.':'State aggregate; district, variety, irrigation and method may differ.')}</p>
   <p>{t(definitionLabel)}</p>
   {r.a2FamilyLabour!==undefined && <p>{t('Including family labour')} {'(A2+FL):'} {money(r.a2FamilyLabour)} / {t('Hectares')}</p>}
   {r.comprehensiveCost!==undefined && <p>{t('Comprehensive economic cost')} {'(C2):'} {money(r.comprehensiveCost)} / {t('Hectares')}</p>}
   <p className="text-sm">{t('Alternative cost concepts are not added together. No historical selling price is applied.')}</p>
   <a className="underline" href={r.url} target="_blank" rel="noopener noreferrer">{t('Open official site')}</a><p className="text-xs">{r.sourceRecord} · {t('Source checked')}: {r.retrievedAt}</p>
   {plan.referenceExpenseBreakdown && <details><summary>{t('Expense breakdown')} · {t('per-hectare')}</summary><p className="text-sm my-3">{t('Labour and machinery include land preparation, sowing and harvesting. Edit amounts per hectare; replacements are counted once.')}</p><div className="grid sm:grid-cols-2 gap-3">{Object.entries(plan.referenceExpenseBreakdown).map(([key,value])=><div key={key}><Label htmlFor={`reference-${key}`}>{t(key)}</Label><Input id={`reference-${key}`} type="number" step="any" min="0" disabled={plan.farmerInputs.cultivationCost!==undefined || plan.farmerInputs.expenseMode==='components'} value={plan.farmerInputs.referenceComponentOverrides?.[key] ?? value} onChange={e=>onReferenceChange?.(key,e.target.value===''?undefined:Number(e.target.value))}/></div>)}</div></details>}
  </>}
  <dl className="space-y-2">
   <div><dt>{t('Applicable cultivation cost')}</dt><dd>{money(plan.totalCostMin)} ({t(basisLabel)})</dd></div>
   {plan.partialExpenseTotal!==undefined && <div><dt>{t('Entered expense subtotal')}</dt><dd>{money(plan.partialExpenseTotal)} · {plan.missingExpenseCategories?.map(k=>t(k)).join(', ')}</dd></div>}
   <div><dt>{t('per-acre')}</dt><dd>{money(plan.costPerAcre)}</dd></div>
   {plan.durationDays!==undefined && <div><dt>{t('Planning duration (days)')}</dt><dd>{plan.durationDays.toLocaleString(locale)}</dd></div>}
   {plan.marginPercent!==undefined && <div><dt>{t('Margin: profit divided by revenue')}</dt><dd>{plan.marginPercent.toLocaleString(locale,{maximumFractionDigits:1})}%</dd></div>}
   <div><dt>{t('ROI: profit divided by total cost')}</dt><dd>{plan.roiMin===undefined?t('Not available'):plan.roiMin.toLocaleString(locale)+'%'}</dd></div>
   {plan.breakEvenYieldMin!==undefined && <div><dt>{t('Break-even production')}</dt><dd>{plan.breakEvenYieldMin.toLocaleString(locale,{maximumFractionDigits:2})} {t('Qtl')}</dd></div>}
  </dl>
  {plan.scenarios && <><p>{t('Sensitivity assumptions, not prediction intervals: yield and price vary together; costs vary inversely.')}</p>{plan.scenarios.map(s=><p key={s.name}>{t(s.name)}: {t('Expected revenue')} {money(s.revenue)} · {t('Profit')} {money(s.profit)}</p>)}</>}
 </section>;
}
