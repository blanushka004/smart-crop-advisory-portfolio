import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateHarvestSale } from '../src/lib/harvest-sale.ts';

test('an export offer can pay a higher price and leave less after selling costs', () => {
  const local = estimateHarvestSale(20, 1000, 1000, 15000, 15000);
  const exportOffer = estimateHarvestSale(20, 1200, 9500, 15000, 15000);
  assert.equal(local.profitMin, 4000);
  assert.equal(exportOffer.profitMax, -500);
  assert.equal(exportOffer.breakEvenPriceMax, 1225);
});

test('sale covers a cost range only above the high break-even price', () => {
  const sale = estimateHarvestSale(3, 335, 5, 900, 1000);
  assert.equal(sale.profitMin, 0);
  assert.equal(sale.profitMax, 100);
  assert.equal(sale.breakEvenPriceMin, 302);
  assert.equal(sale.breakEvenPriceMax, 335);
});

test('missing inputs and zero quantity do not fabricate a break-even price', () => {
  assert.equal(estimateHarvestSale(10, 100, 0).profitMin, undefined);
  assert.equal(estimateHarvestSale(0, 100, 0, 500, 500).breakEvenPriceMax, undefined);
  assert.equal(estimateHarvestSale(10, undefined, 0, 500, 500).profitMax, undefined);
});
