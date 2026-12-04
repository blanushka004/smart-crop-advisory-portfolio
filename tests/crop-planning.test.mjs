import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('tsx/cjs');
const { createCropPlan } = require('../src/lib/crop-planning.ts');
const { resolveCropIdentity } = require('../src/lib/crops.ts');
const { createBusinessEstimateSnapshot, loadBusinessEstimateSnapshot, saveBusinessEstimateSnapshot } = require('../src/lib/business-estimate-state.ts');
const { translate } = require('../src/lib/translations.ts');
const { languages } = require('../src/lib/languages.ts');
const { officialCropPlanningReferences } = require('../src/lib/crop-references.ts');

const annual = { yieldPerArea: 1000, yieldUnit: 'kg-per-acre', sellingPrice: 30, priceUnit: 'inr-per-kg', cultivationCost: 40000, costBasis: 'total-cycle' };
test('unknown crop retains stable identity and does not inherit maize or zero-cost numbers', () => {
  const result = createCropPlan({ crop: 'My local herb', area: 2, areaUnit: 'acre' });
  assert.equal(result.identity.id, 'custom:my-local-herb');
  assert.equal(result.identity.originalInput, 'My local herb');
  assert.equal(result.totalCostMin, undefined);
  assert.equal(result.profitMin, undefined);
  assert.deepEqual(result.missingInputs, ['yieldPerArea','sellingPrice','cultivationCost']);
});
test('custom crop + farmer yield price and costs calculate without Gemini or a session', () => {
  const result = createCropPlan({ crop: 'My local herb', area: 2, areaUnit: 'acre', assumptions: annual });
  assert.equal(result.basis, 'farmer-input');
  assert.equal(result.totalYieldMin, 20);
  assert.equal(result.revenueMin, 60000);
  assert.equal(result.profitMin, 20000);
  assert.equal(result.breakEvenPriceMin, 2000);
  assert.equal(result.breakEvenYieldMin, 40000 / 3000);
});
test('tomato outside original reference table supports partial and complete estimates', () => {
  const partial = createCropPlan({ crop: 'Tomato', area: 2, areaUnit: 'acre', assumptions: { yieldPerArea: 5, yieldUnit: 'quintal-per-acre' } });
  assert.equal(partial.totalYieldMin, 10);
  assert.equal(partial.revenueMin, undefined);
  assert.equal(partial.totalCostMin, undefined);
  assert.equal(createCropPlan({ crop: 'Tomato', area: 2, areaUnit: 'acre', assumptions: annual }).complete, true);
});
test('Mango + two acres separates establishment and bearing orchard harvest', () => {
  const missing = createCropPlan({ crop: 'Mango', area: 2, areaUnit: 'acre' });
  assert.ok(missing.missingInputs.includes('orchardStatus'));
  for (const status of ['new','non-bearing']) {
    const plan = createCropPlan({ crop: 'Mango', area: 2, areaUnit: 'acre', assumptions: { ...annual, orchardStatus: status } });
    assert.equal(plan.totalCostMin, 40000);
    assert.equal(plan.totalYieldMin, undefined);
    assert.equal(plan.revenueMin, undefined);
    assert.equal(plan.profitMin, undefined);
    assert.equal(plan.immediateHarvestExpected, false);
  }
  const bearing = createCropPlan({ crop: 'Mango', area: 2, areaUnit: 'acre', assumptions: { ...annual, orchardStatus: 'bearing', orchardAgeYears: 8 } });
  assert.equal(bearing.complete, true);
  assert.equal(bearing.revenueMin, 60000);
  const noAge = createCropPlan({ crop: 'Mango', area: 2, areaUnit: 'acre', assumptions: { ...annual, orchardStatus: 'bearing' } });
  assert.ok(noAge.missingInputs.includes('orchardAgeYears'));
});
test('acre/hectare, kilogram/quintal and cost bases convert once without double counting', () => {
  const acres = createCropPlan({ crop: 'Tomato', area: 2.471053814671653, areaUnit: 'acre', assumptions: annual });
  const hectares = createCropPlan({ crop: 'Tomato', area: 1, areaUnit: 'hectare', assumptions: { ...annual, yieldPerArea: 24.71053814671653, yieldUnit: 'quintal-per-hectare', sellingPrice: 3000, priceUnit: 'inr-per-quintal' } });
  assert.ok(Math.abs(acres.totalYieldMin - hectares.totalYieldMin) < 1e-10);
  assert.ok(Math.abs(acres.revenueMin - hectares.revenueMin) < 1e-8);
  const perArea = createCropPlan({ crop: 'Tomato', area: 1, areaUnit: 'hectare', assumptions: { ...annual, cultivationCost: 40000, costBasis: 'per-hectare' } });
  assert.equal(perArea.totalCostMin, 40000);
  const loss = createCropPlan({ crop: 'Tomato', area: 2, areaUnit: 'acre', assumptions: { ...annual, cultivationCost: 80000 } });
  assert.equal(loss.profitMin, -20000);
});
test('localized aliases share canonical identity; unknown input is retained', () => {
  assert.equal(resolveCropIdentity('మామిడి').id, 'mango');
  assert.equal(resolveCropIdentity('వరి').id, 'paddy');
  for (const lang of languages) {
    assert.equal(resolveCropIdentity(translate(lang.code, 'Mango')).id, 'mango', lang.code);
    for (const key of ['Your planning assumptions','Mango orchard status','Expected yield per area','Applicable cultivation cost','Planning draft']) {
      const value = translate(lang.code, key);
      assert.ok(value);
      if (lang.code !== 'en') assert.notEqual(value, key, `${lang.code}:${key}`);
    }
  }
});
test('farmer-input estimate survives cloud denial and reload, isolated to its owner', async () => {
  const snapshot = createBusinessEstimateSnapshot({ uid: 'A', crop: 'Mango', area: 2, areaUnit: 'acre', assumptions: { ...annual, orchardStatus: 'bearing', orchardAgeYears: 8 } });
  const memory = new Map();
  const storage = { getItem: key => memory.get(key) ?? null, setItem: (key,value) => memory.set(key,value) };
  saveBusinessEstimateSnapshot(snapshot, storage);
  await assert.rejects(Promise.reject(new Error('permission-denied')));
  assert.equal(loadBusinessEstimateSnapshot('A', storage).estimate.profitMin, 20000);
  assert.equal(loadBusinessEstimateSnapshot('B', storage), null);
  assert.equal(snapshot.cropId, 'mango');
});
test('invalid numbers and missing unit do not produce complete-looking estimates', () => {
  assert.throws(() => createCropPlan({ crop: 'Tomato', area: 2, areaUnit: 'acre', assumptions: { ...annual, cultivationCost: -1 } }));
  const plan = createCropPlan({ crop: 'Tomato', area: 2, areaUnit: 'acre', assumptions: { yieldPerArea: 1000 } });
  assert.equal(plan.totalYieldMin, undefined);
  assert.ok(plan.missingInputs.includes('yieldPerArea'));
});

test('official reference provenance is preserved and historical values are never automatic', () => {
  for (const reference of officialCropPlanningReferences) {
    assert.equal(new URL(reference.url).hostname.endsWith('nhb.gov.in'), true);
    assert.ok(reference.region && reference.productionSystem && reference.checkedAt);
    assert.equal(reference.currentFinancialReference, false);
  }
  const input = { crop: 'Mango', area: 2, areaUnit: 'acre', assumptions: { ...annual, orchardStatus: 'bearing', orchardAgeYears: 8, yieldPerArea: 5000, yieldUnit: 'kg-per-acre', yieldSourceId: 'nhb-mango-bankable-model' } };
  assert.equal(createCropPlan(input).yieldSource.id, 'nhb-mango-bankable-model');
  assert.equal(createCropPlan({ ...input, assumptions: { ...input.assumptions, yieldPerArea: 9000 } }).yieldSource, undefined);
});

test('ambiguous crop name asks clarification and is never silently assigned', () => {
  const crop = resolveCropIdentity('gram');
  assert.equal(crop.known, false);
  assert.ok(crop.clarificationOptions.includes('Bengal Gram'));
  assert.ok(createCropPlan({ crop: 'gram', area: 2, areaUnit: 'acre', assumptions: annual }).missingInputs.includes('cropClarification'));
});


test('dashboard renders available partial costs without requiring revenue or profit', () => {
  const source = fs.readFileSync('src/app/page.tsx', 'utf8');
  assert.match(source, /\.some\(Number.isFinite\)/);
  assert.match(source, /Number.isFinite\(businessEstimate.totalCostMin\)/);
  assert.match(source, /Number.isFinite\(businessEstimate.revenueMin\)/);
});

test('strawberry uses a labeled historical cultivation budget without assuming a sale price', () => {
  const input = { crop: 'Strawberry', area: 2, areaUnit: 'acre', budgetContext: { state: 'Maharashtra' } };
  const estimate = createCropPlan(input);
  assert.equal(estimate.totalCostMin, 482800);
  assert.equal(estimate.historicalCostReference.investment.totalProjectPerAcre, 400000);
  assert.equal(estimate.regionalReference, undefined);
  assert.equal(estimate.revenueMin, undefined);
  assert.equal(estimate.profitMin, undefined);
  const entered = createCropPlan({ ...input, assumptions: { cultivationCost: 0, costBasis: 'total-cycle' } });
  assert.equal(entered.totalCostMin, 0);
  assert.equal(entered.historicalCostReference, undefined);
});
