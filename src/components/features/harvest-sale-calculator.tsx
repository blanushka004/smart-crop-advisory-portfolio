'use client';

import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CropPlanEstimate } from '@/lib/crop-planning';
import { SaleOutcome } from './sale-outcome';

export function HarvestSaleCalculator({ plan, t, locale }: {
  plan?: CropPlanEstimate | null;
  t: (key: string) => string;
  locale: string;
}) {
  const id = useId();
  const [quantityInput, setQuantity] = useState<string>();
  const [priceInput, setPrice] = useState<string>();
  const [extraInput, setExtra] = useState('');
  const exact = (minimum?: number, maximum?: number) =>
    minimum !== undefined && minimum === maximum ? String(minimum) : '';
  const quantityValue = quantityInput ?? exact(plan?.totalYieldMin, plan?.totalYieldMax);
  const priceValue = priceInput ?? (plan?.basis !== 'project-reference' ? exact(plan?.referencePriceMin, plan?.referencePriceMax) : '');
  const read = (value: string) => value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : undefined;
  const quantity = read(quantityValue);
  const price = read(priceValue);
  const extra = extraInput === '' ? 0 : read(extraInput);
  const addExtra = (cost?: number) => cost !== undefined && extra !== undefined && Number.isFinite(cost + extra) ? cost + extra : undefined;
  const costMin = addExtra(plan?.totalCostMin);
  const costMax = addExtra(plan?.totalCostMax);
  const gross = quantity !== undefined && price !== undefined && Number.isFinite(quantity * price) ? quantity * price : undefined;
  const profitMin = gross !== undefined && costMax !== undefined ? gross - costMax : undefined;
  const profitMax = gross !== undefined && costMin !== undefined ? gross - costMin : undefined;
  return <details className="rounded-2xl border bg-card p-4 space-y-3" data-testid="harvest-sale">
    <summary className="font-bold cursor-pointer">{t('Estimate a harvest sale')}</summary>
    <p className="text-sm text-muted-foreground">{t('Enter the amount you can sell and the buyer’s price. Add only selling costs you haven’t already included.')}</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <div><Label htmlFor={id + '-quantity'}>{t('Quantity to sell')} ({t('Qtl')})</Label><Input id={id + '-quantity'} type="number" min="0" step="any" value={quantityValue} onChange={e => setQuantity(e.target.value)} /></div>
      <div><Label htmlFor={id + '-price'}>{t('Expected selling price')} (₹ {t('per quintal')})</Label><Input id={id + '-price'} type="number" min="0" step="any" value={priceValue} onChange={e => setPrice(e.target.value)} /></div>
      <div><Label htmlFor={id + '-extra'}>{t('Additional selling costs')} (₹)</Label><Input id={id + '-extra'} type="number" min="0" step="any" value={extraInput} onChange={e => setExtra(e.target.value)} /></div>
    </div>
    <SaleOutcome yieldLabel="Quantity to sell" plan={{
      totalYieldMin: quantity, totalYieldMax: quantity, totalCostMin: costMin, totalCostMax: costMax,
      revenueMin: gross, revenueMax: gross, profitMin, profitMax,
      breakEvenPriceMin: quantity && costMin !== undefined ? costMin / quantity : undefined,
      breakEvenPriceMax: quantity && costMax !== undefined ? costMax / quantity : undefined,
    }} t={t} locale={locale} showBreakEven />
  </details>;
}
