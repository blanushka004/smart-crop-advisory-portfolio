'use client';

import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CropPlanEstimate } from '@/lib/crop-planning';
import { estimateHarvestSale } from '@/lib/harvest-sale';
import { formatInrRange } from '@/lib/formatting';
import { SaleOutcome } from './sale-outcome';

export function HarvestSaleCalculator({ plan, t, locale }: {
  plan?: CropPlanEstimate | null;
  t: (key: string) => string;
  locale: string;
}) {
  const id = useId();
  const [quantityInput, setQuantity] = useState<string>();
  const [priceInput, setPrice] = useState<string>();
  const [investmentInput, setInvestment] = useState('');
  const [alternativePrice, setAlternativePrice] = useState('');
  const [alternativeCosts, setAlternativeCosts] = useState('');
  const [extraInput, setExtra] = useState('');
  const exact = (minimum?: number, maximum?: number) =>
    minimum !== undefined && minimum === maximum ? String(minimum) : '';
  const quantityValue = quantityInput ?? exact(plan?.totalYieldMin, plan?.totalYieldMax);
  const priceValue = priceInput ?? (plan?.basis !== 'project-reference' ? exact(plan?.referencePriceMin, plan?.referencePriceMax) : '');
  const read = (value: string) => value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : undefined;
  const quantity = read(quantityValue);
  const price = read(priceValue);
  const extra = extraInput === '' ? 0 : read(extraInput);
  const investment = read(investmentInput);
  const investmentMin = investmentInput === '' ? plan?.totalCostMin : investment;
  const investmentMax = investmentInput === '' ? plan?.totalCostMax : investment;
  const firstOffer = estimateHarvestSale(quantity, price, extra, investmentMin, investmentMax);
  const secondOffer = estimateHarvestSale(quantity, read(alternativePrice), alternativeCosts === '' ? 0 : read(alternativeCosts), investmentMin, investmentMax);
  const difference = firstOffer.profitMin !== undefined && secondOffer.profitMin !== undefined
    ? secondOffer.profitMin - firstOffer.profitMin : undefined;
  const best = difference !== undefined && difference > 0 ? secondOffer : firstOffer;
  return <details className="rounded-2xl border bg-card p-4 space-y-3" data-testid="harvest-sale">
    <summary className="font-bold cursor-pointer">{t('Estimate a harvest sale')}</summary>
    <p className="text-sm text-muted-foreground">{t('Enter the amount you can sell and the buyer’s price. Add only selling costs you haven’t already included.')}</p>
    <p className="text-sm text-muted-foreground">{t('Enter your total amount already spent, or leave blank to use the budget estimate.')}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <div><Label htmlFor={id + '-investment'}>{t('Actual amount invested')} (₹)</Label><Input id={id + '-investment'} type="number" min="0" step="any" value={investmentInput} onChange={e => setInvestment(e.target.value)} /></div>
      <div><Label htmlFor={id + '-quantity'}>{t('Quantity to sell')} ({t('Qtl')})</Label><Input id={id + '-quantity'} type="number" min="0" step="any" value={quantityValue} onChange={e => setQuantity(e.target.value)} /></div>
      <div><Label htmlFor={id + '-price'}>{t('Expected selling price')} (₹ {t('per quintal')})</Label><Input id={id + '-price'} type="number" min="0" step="any" value={priceValue} onChange={e => setPrice(e.target.value)} /></div>
      <div><Label htmlFor={id + '-extra'}>{t('Additional selling costs')} (₹)</Label><Input id={id + '-extra'} type="number" min="0" step="any" value={extraInput} onChange={e => setExtra(e.target.value)} /></div>
    </div>
    <SaleOutcome yieldLabel="Quantity to sell" plan={firstOffer} t={t} locale={locale} showBreakEven />
    <details className="rounded-xl border p-3 space-y-3">
      <summary className="cursor-pointer font-medium">{t('Compare a second offer')}</summary>
      <p className="text-sm text-muted-foreground">{t('Use the same quantity. For export, include packing, transport, fees and any buyer deductions.')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor={id + '-alternative-price'}>{t('Second offer price')} (₹ {t('per quintal')})</Label><Input id={id + '-alternative-price'} type="number" min="0" step="any" value={alternativePrice} onChange={e => setAlternativePrice(e.target.value)} /></div>
        <div><Label htmlFor={id + '-alternative-cost'}>{t('Second offer selling costs')} (₹)</Label><Input id={id + '-alternative-cost'} type="number" min="0" step="any" value={alternativeCosts} onChange={e => setAlternativeCosts(e.target.value)} /></div>
      </div>
      <SaleOutcome yieldLabel="Quantity to sell" plan={secondOffer} t={t} locale={locale} showBreakEven />
      {difference !== undefined && best.profitMin !== undefined && best.profitMax !== undefined && quantity !== undefined && quantity > 0 && (
        <p className="text-sm font-medium" role="status">
          {best.profitMax < 0 ? t('Both offers are below break-even.') :
            best.profitMin < 0 ? t('Neither offer covers the high end of the cost estimate.') :
            difference === 0 ? t('Both offers have the same net result.') :
            <>{t(difference > 0 ? 'The second offer leaves you more' : 'The first offer leaves you more')} · {formatInrRange(Math.abs(difference), Math.abs(difference), locale)}</>}
        </p>
      )}
    </details>
  </details>;
}
