import type { CropPlanEstimate } from '@/lib/crop-planning';
import { formatInr } from '@/lib/formatting';

export function HistoricalInvestment({ plan, t, locale }: {
  plan?: CropPlanEstimate | null;
  t: (key: string) => string;
  locale: string;
}) {
  const reference = plan?.historicalCostReference;
  if (!plan || !reference?.investment) return null;
  const { cultivationPerAcre, totalProjectPerAcre } = reference.investment;

  return <div className="space-y-1 rounded-xl border p-3 text-sm" data-testid="historical-investment">
    <p className="font-bold">{t('Reference estimate')} · {reference.source}</p>
    <p>{t('Applicable cultivation cost')} · {formatInr(cultivationPerAcre * plan.acreage, locale)}</p>
    <p>{t('Establishment cost')} · {formatInr((totalProjectPerAcre - cultivationPerAcre) * plan.acreage, locale)}</p>
    <p>{t('Project estimate')} · {formatInr(totalProjectPerAcre * plan.acreage, locale)}</p>
    <p>{t('Historical model; not current local yield or market prices.')} {t('Reference year')} · {t('Undocumented')}</p>
    <a className="underline" href={reference.url} target="_blank" rel="noopener noreferrer">{t('Open official site')}</a>
  </div>;
}
