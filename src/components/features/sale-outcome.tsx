import type { CropPlanEstimate } from '@/lib/crop-planning';
import { financialOutcome, formatInrRange, formatInrRangePerUnit } from '@/lib/formatting';

export function SaleOutcome({ plan, t, locale, showBreakEven = false, yieldLabel = 'Predicted Yield' }: {
  plan?: Pick<CropPlanEstimate, 'totalYieldMin' | 'totalYieldMax' | 'totalCostMin' | 'totalCostMax' | 'revenueMin' | 'revenueMax' | 'profitMin' | 'profitMax' | 'breakEvenPriceMin' | 'breakEvenPriceMax'> | null;
  yieldLabel?: string;
  t: (key: string) => string;
  locale: string;
  showBreakEven?: boolean;
}) {
  const range = (min?: number, max?: number) =>
    min !== undefined && max !== undefined ? formatInrRange(min, max, locale) : t('Not available');
  const showYield = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 2 });
  const yieldMin = plan?.totalYieldMin;
  const yieldMax = plan?.totalYieldMax;
  const yieldText = yieldMin !== undefined && yieldMax !== undefined
    ? [showYield(yieldMin), ...(yieldMax === yieldMin ? [] : [showYield(yieldMax)])].join('–') + ' ' + t('Qtl')
    : t('Not available');
  const outcome = plan?.profitMin !== undefined && plan.profitMax !== undefined
    ? financialOutcome(plan.profitMin, plan.profitMax, locale) : null;
  const outcomeLabel = outcome ? t({ profit: 'Profit', loss: 'Loss', neutral: 'Break-even', mixed: 'Potential result' }[outcome.kind]) : t('Not available');
  const outcomeValue = outcome?.kind === 'mixed'
    ? `${t('Loss')} ${outcome.loss} → ${t('Profit')} ${outcome.profit}` : outcome?.value;
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm" data-testid="sale-outcome">
      {[
        [t(yieldLabel), yieldText],
        [t('Investment'), range(plan?.totalCostMin, plan?.totalCostMax)],
        [t('Expected revenue'), range(plan?.revenueMin, plan?.revenueMax)],
        [t('Potential result'), [outcomeLabel, outcomeValue].filter(Boolean).join(' · ')],
        ...(showBreakEven && plan?.breakEvenPriceMin !== undefined && plan.breakEvenPriceMax !== undefined
          ? [[t('Break-even price'), formatInrRangePerUnit(plan.breakEvenPriceMin, plan.breakEvenPriceMax, t('per quintal'), locale)]]
          : []),
      ].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl bg-muted/50 p-3 break-words"><dt className="text-muted-foreground">{label}</dt><dd className="font-bold">{value}</dd></div>)}
    </dl>
  );
}
