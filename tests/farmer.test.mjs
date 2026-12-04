import test from 'node:test';
import assert from 'node:assert/strict';
import { areaToAcres, calculateFinancialEstimate, getCropReference, recommendCrops, referenceCropRecommendations } from '../src/lib/farmer.ts';
import { ownedSession, sessionProfile } from '../src/lib/session.ts';
import { requiredNumber, validateImageDataUri } from '../src/lib/validation.ts';
import { cropActions } from '../src/lib/weather.ts';

test('hectares convert once; tiny plots are not silently enlarged', () => {
  assert.ok(Math.abs(areaToAcres(1, 'hectare') - 2.471053814671653) < 1e-12);
  assert.equal(areaToAcres(0.01, 'acre'), 0.01);
  assert.equal(calculateFinancialEstimate('maize', 0.01).totalYieldMin, 0.2);
  for (const invalid of [0, -1, NaN, Infinity]) assert.throws(() => areaToAcres(invalid));
  assert.throws(() => areaToAcres(1, 'bigha'));
});

test('costs, quintal yield, INR revenue, profit, ROI and break-even stay consistent', () => {
  const e = calculateFinancialEstimate('maize', 2);
  assert.equal(e.totalYieldMin, 40);
  assert.equal(e.totalYieldMax, 70);
  assert.equal(e.revenueMin, 72000);
  assert.equal(e.revenueMax, 182000);
  assert.equal(e.totalCostMin, e.costs.reduce((s, c) => s + c.amountMin, 0));
  assert.equal(e.profitMin, e.revenueMin - e.totalCostMax);
  assert.equal(e.profitMax, e.revenueMax - e.totalCostMin);
  assert.equal(e.roiMin, Math.round(e.profitMin / e.totalCostMax * 100));
  assert.equal(e.breakEvenPriceMax, Math.round(e.totalCostMax / e.totalYieldMin));
  assert.ok(e.profitMin < 0, 'losses must not be suppressed');
});

test('unsupported crops do not inherit misleading generic reference values', () => {
  assert.throws(() => getCropReference('tomato'));
  assert.throws(() => getCropReference('peppercorn'));
  assert.equal(getCropReference('Basmati Rice').yield[0], 18);
  assert.throws(() => calculateFinancialEstimate('wheat', NaN));
  assert.throws(() => calculateFinancialEstimate('wheat', 1e-12));
});

test('zero budget is treated as an input, and missing history is not invented', () => {
  const result = recommendCrops({ acreage: 1, budget: 0 });
  assert.ok(result.every(r => r.cautions.some(c => c.includes('above the recorded budget'))));
  assert.ok(result.every(r => !r.reasons.some(c => c.includes('rotation diversity'))));
});

test('chat crop cards require submitted area and use deterministic reference calculations', () => {
  assert.deepEqual(referenceCropRecommendations({}), []);
  const profile = { farmArea: 2, farmAreaUnit: 'hectare', irrigationAvailability: 'rainfed', budget: 50000, previousCrops: ['Paddy'] };
  const cards = referenceCropRecommendations(profile);
  assert.equal(cards.length, 3);
  assert.ok(cards.every(card => Number.isFinite(card.investmentMin) && Number.isFinite(card.expectedProfitMin)));
  assert.deepEqual(cards, recommendCrops({ acreage: areaToAcres(2, 'hectare'), irrigationAvailability: 'rainfed', budget: 50000, previousCrops: ['Paddy'] }));
});

const session = { id: 's1', farmerId: 'alice', crop: 'Wheat', farmArea: 2, farmAreaUnit: 'hectare', status: 'PLANNED' };
test('active pointer and authenticated owner must both match a saved session', () => {
  assert.equal(ownedSession('alice', 's1', session), session);
  assert.equal(ownedSession('bob', 's1', session), null);
  assert.equal(ownedSession('alice', 's2', session), null);
  assert.equal(ownedSession(undefined, 's1', session), null);
  assert.equal(ownedSession('alice', 's1', { ...session, farmerId: undefined }), null);
});

test('session switch overrides conflicting legacy fields and excludes other-session results', () => {
  const profile = { id: 'alice', currentCrop: 'Cotton', intendedCrop: 'Rice', farmArea: 99, soilAnalysis: { sessionId: 's0' }, latestDiseaseDiagnosis: { sessionId: 's1' } };
  const resolved = sessionProfile(profile, session);
  assert.equal(resolved.currentCrop, 'Wheat');
  assert.equal(resolved.farmArea, 2);
  assert.equal(resolved.farmAreaUnit, 'hectare');
  assert.equal(resolved.soilAnalysis, undefined);
  assert.equal(resolved.latestDiseaseDiagnosis.sessionId, 's1');
  assert.equal(sessionProfile(profile, null).currentCrop, undefined);
  assert.equal(profile.currentCrop, 'Cotton', 'legacy data is preserved');
});

test('missing values are rejected instead of becoming zero coordinates or soil readings', () => {
  const form = new FormData();
  assert.throws(() => requiredNumber(form, 'latitude', -90, 90));
  form.set('latitude', '0'); assert.equal(requiredNumber(form, 'latitude', -90, 90), 0);
  form.set('latitude', '91'); assert.throws(() => requiredNumber(form, 'latitude', -90, 90));
  assert.throws(() => validateImageDataUri('data:image/svg+xml;base64,AAAA'));
  assert.throws(() => validateImageDataUri('data:image/png;base64,AAAA'));
});

test('daily actions use supplied rain, heat and wind without implying a confirmed crop', () => {
  const [day] = cropActions([{ date: '2026-09-08', rainProb: 80, rainfall: 12, temperatureMax: 39, wind: 30, humidity: 90 }]);
  assert.equal(day.date, '2026-09-08');
  assert.equal(day.riskLevel, 'high');
  assert.ok(day.actions.some(a => a.includes('soil moisture')));
  assert.ok(day.actions.some(a => a.includes('strong wind')));
  assert.ok(day.actions.some(a => a.includes('No crop is selected')));
});
