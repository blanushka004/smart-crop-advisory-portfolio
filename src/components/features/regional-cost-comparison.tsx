'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { searchableCrops } from '@/lib/crops';
import { createCropPlan, type CropPlanEstimate } from '@/lib/crop-planning';
import { matchBudgetReference, type BudgetContext } from '@/lib/budget-reference-engine';
import { formatInr } from '@/lib/formatting';
import { localizedLabel } from '@/lib/localized-label';
import { SaleOutcome } from './sale-outcome';
import { HistoricalInvestment } from './historical-investment';

export function RegionalCostComparison({ area, unit, context, plan, budget, open, onToggle, onChoose, t, locale }: {
  area: number;
  unit: 'acre' | 'hectare';
  context: BudgetContext;
  plan?: CropPlanEstimate | null;
  budget?: number;
  open: boolean;
  onToggle: (open: boolean) => void;
  onChoose: (crop: string) => void;
  t: (key: string) => string;
  locale: string;
}) {
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const options = useMemo(() => {
    if (!open || !context.state || !Number.isFinite(area) || area <= 0) return [];
    return searchableCrops.filter(crop => crop.kind === 'annual').flatMap(crop => {
      try {
        const estimate = createCropPlan({ crop: crop.canonicalName, area, areaUnit: unit, budgetContext: context });
        return estimate.regionalReference && estimate.totalCostMin !== undefined ? [estimate] : [];
      } catch { return []; }
    }).sort((a, b) =>
      Number(Boolean(b.regionalReference?.reference.district)) - Number(Boolean(a.regionalReference?.reference.district))
      || Number(b.regionalReference?.reference.season === context.season) - Number(a.regionalReference?.reference.season === context.season)
      || a.identity.canonicalName.localeCompare(b.identity.canonicalName));
  }, [area, unit, context, open]);

  const reference = plan ? matchBudgetReference(plan.identity.id, context) : undefined;
  const defaultChoices = options.filter(option => option.identity.id !== plan?.identity.id).slice(0, 3);
  const visible = options.filter(option => choices[option.identity.id] ?? defaultChoices.includes(option));

  return (
    <details id="crop-budget-comparison" open={open} onToggle={event => onToggle(event.currentTarget.open)} className="scroll-mt-16 rounded-2xl border bg-card p-5 space-y-4" data-testid="regional-comparison">
      <summary className="cursor-pointer font-bold">{t('Compare crop budgets')}</summary>
      {open && <>
        <p className="text-sm">{[context.district, context.state && t(context.state), context.season && t(context.season)].filter(Boolean).join(' · ') || t('Location not provided')} · {Number.isFinite(area) && area > 0 ? `${area.toLocaleString(locale)} ${t(unit)}` : t('Not available')}</p>
        {plan && <section className="space-y-3 rounded-xl border border-primary/30 p-4" data-testid="selected-crop-outcome">
          <h3 className="font-bold">{t('Your crop')} · {localizedLabel(plan.identity.canonicalName, t)}</h3>
          <SaleOutcome plan={plan} t={t} locale={locale} showBreakEven />
          <HistoricalInvestment plan={plan} t={t} locale={locale} />
          {(!plan.complete && plan.immediateHarvestExpected) && <p className="text-sm">{t('Add the missing planning assumptions below to complete this estimate.')}</p>}
          {plan.basis === 'project-reference' && <p className="text-sm">{t('Historical model; not current local yield or market prices.')}</p>}
          {budget !== undefined && plan.totalCostMin !== undefined && plan.totalCostMin > budget && <p className="text-sm font-semibold text-destructive">{t('Reference minimum investment is above the recorded budget.')}</p>}
          {context.state && <p className="text-sm">{t(reference
            ? reference.reference.district ? 'District aggregate; variety, irrigation and method may differ.' : 'State aggregate; district, variety, irrigation and method may differ.'
            : 'No matching local cost reference.')}</p>}
        </section>}
        <p className="text-sm text-muted-foreground">{t('These crops have historical budget data for the selected location. Confirm soil, water and season before planting.')}</p>
        {!context.state ? <p>{t('Location is missing; season and district suitability have not been checked.')}</p> : options.length === 0 ? <p>{t('No matching local cost reference.')}</p> : <>
          <div className="flex flex-wrap gap-3 py-2">{options.map(option => (
            <label key={option.identity.id} className="flex gap-2">
              <input type="checkbox" checked={choices[option.identity.id] ?? defaultChoices.includes(option)} onChange={event => {
                const checked = event.currentTarget.checked;
                setChoices(previous => ({ ...previous, [option.identity.id]: checked }));
              }}/>
              {localizedLabel(option.identity.canonicalName, t)}
            </label>
          ))}</div>
          <div className="grid sm:grid-cols-2 gap-3">{visible.map(option => {
            const source = option.regionalReference!.reference;
            const cost = option.totalCostMin!;
            return <div key={option.identity.id} className="border rounded-xl p-3 space-y-1">
              <p className="font-bold">{localizedLabel(option.identity.canonicalName, t)}</p>
              <p>{t('Applicable cultivation cost')} · {formatInr(cost, locale)}</p>
              <p>{source.district ?? t(source.state)} · {t(source.season === 'unspecified' ? 'Not specified' : source.season)} · {source.dataYear}</p>
              <p className="text-sm">{t(source.district ? 'District aggregate; variety, irrigation and method may differ.' : 'State aggregate; district, variety, irrigation and method may differ.')}</p>
              {budget !== undefined && cost > budget && <p className="text-sm text-destructive">{t('Reference minimum investment is above the recorded budget.')}</p>}
              {option.identity.id !== plan?.identity.id && <Button type="button" variant="outline" size="sm" onClick={() => onChoose(option.identity.canonicalName)}>{t('Choose this crop')}</Button>}
            </div>;
          })}</div>
          <p className="text-sm text-muted-foreground">{t('Historical survey costs; not adjusted to current prices.')}</p>
        </>}
      </>}
    </details>
  );
}
