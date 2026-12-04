import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('server actions lazy-load Genkit and ML flows', () => {
  const source = fs.readFileSync('src/app/actions.ts', 'utf8');
  assert.doesNotMatch(source, /^import .*@\/ai\/flows/m);
  assert.match(source, /await import\('\.\.\/ai\/flows\/plant-classifier\.ts'\)/);
  assert.match(source, /await import\('\.\.\/ai\/flows\/ai-powered-crop-advisory\.ts'\)/);
});

test('diagnosis renders classifier output before requesting optional Gemini guidance', () => {
  const source = fs.readFileSync('src/components/features/pest-diagnosis-form.tsx', 'utf8');
  const classify = source.indexOf('await classifyCropImageAction');
  const visible = source.indexOf('setResult(classifierResult)');
  const explain = source.indexOf('await explainCropDiagnosisAction');
  assert.ok(classify >= 0 && visible > classify && explain > visible);
});

test('weather keeps forecast before full-width smart actions and retains deterministic fallback', () => {
  const page = fs.readFileSync('src/app/weather/page.tsx', 'utf8');
  assert.ok(page.indexOf("aria-label={t('Forecast')}") < page.indexOf("aria-label={t('Smart Actions')}"));
  const flow = fs.readFileSync('src/ai/flows/get-weather.ts', 'utf8');
  assert.match(flow, /cropActionForecast/);
  assert.match(flow, /reference|fallback/i);
});

test('business and dashboard use the same deterministic financial estimate layer', () => {
  const business = fs.readFileSync('src/app/business/page.tsx', 'utf8');
  const dashboard = fs.readFileSync('src/app/page.tsx', 'utf8');
  assert.match(business, /createBusinessEstimateSnapshot/);
  assert.match(dashboard, /calculateFinancialEstimate/);
  assert.match(dashboard, /loadBusinessEstimateSnapshot/);
  assert.doesNotMatch(business, /getBusinessInsightsAction/);
});
