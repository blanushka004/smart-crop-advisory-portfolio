import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('tsx/cjs');

const { languages } = require('../src/lib/languages.ts');
const { formatInrRange, formatInrRangePerUnit } = require('../src/lib/formatting.ts');
const { businessDraftStatus, createBusinessEstimateSnapshot, loadBusinessEstimateSnapshot, saveBusinessEstimateSnapshot } = require('../src/lib/business-estimate-state.ts');
const { diagnosisGuidanceItems } = require('../src/lib/diagnosis-guidance.ts');
const { adviceAudioCacheKey } = require('../src/lib/advice-audio.ts');
const { chatDisplayText, chatOriginalText, chatSourceFingerprint } = require('../src/lib/chat-language.ts');
const { buyerChannelsFor, officialMarketChannels } = require('../src/lib/market-sources.ts');

test('optional-permission actions stack safely and allow long labels to wrap', () => {
  const source = fs.readFileSync('src/components/features/permissions-manager.tsx', 'utf8');
  assert.match(source, /grid-cols-1 gap-3 sm:grid-cols-2/);
  assert.equal((source.match(/whitespace-normal break-words/g) ?? []).length >= 2, true);
  assert.match(source, /w-\[calc\(100%-2rem\)\]/);
});

test('central INR formatter preserves Indian grouping, spacing and localized unit text for all languages', () => {
  for (const language of languages) {
    const range = formatInrRange(2200, 2900, language.locale);
    assert.equal((range.match(/₹/g) ?? []).length, 2, language.code);
    assert.equal(formatInrRangePerUnit(2200, 2900, 'per quintal', language.locale), `${range} per quintal`);
  }
  assert.equal(formatInrRange(2200, 2900, 'en-IN'), '₹2,200–₹2,900');
  assert.equal(formatInrRange(60000, 60000, 'en-IN'), '₹60,000');
});

test('deterministic business estimate is UID scoped and remains available when later persistence rejects', async () => {
  const snapshot = createBusinessEstimateSnapshot({ uid: 'farmer-a', crop: 'paddy', area: 2, areaUnit: 'acre' });
  const memory = new Map();
  const storage = { setItem: (key, value) => memory.set(key, value), getItem: key => memory.get(key) ?? null };
  saveBusinessEstimateSnapshot(snapshot, storage);
  await assert.rejects(Promise.reject(Object.assign(new Error('denied'), { code: 'permission-denied' })));
  assert.deepEqual(loadBusinessEstimateSnapshot('farmer-a', storage)?.estimate, snapshot.estimate);
  assert.equal(loadBusinessEstimateSnapshot('farmer-b', storage), null);
  const source = fs.readFileSync('src/app/business/page.tsx', 'utf8');
  assert.ok(source.indexOf('const estimate = draftStatus') < source.indexOf('await saveCropSession'));
  assert.match(source, /const submittedDraft = \{ \.\.\.formState \}/);
  assert.match(source, /setFormState\(submittedDraft\)/);
  assert.match(source, /Your estimate is shown, but this crop could not be saved/);
});

test('business draft distinguishes empty, invalid, unsupported and calculable inputs without a saved session', () => {
  assert.equal(businessDraftStatus({ crop: '', area: 2, areaUnit: 'acre' }), 'empty-crop');
  assert.equal(businessDraftStatus({ crop: 'paddy', area: 0, areaUnit: 'acre' }), 'invalid-area');
  assert.equal(businessDraftStatus({ crop: 'mango', area: 2, areaUnit: 'acre' }), 'needs-assumptions');
  assert.equal(businessDraftStatus({ crop: 'paddy', area: 2, areaUnit: 'acre' }), 'ready');
  const acres = createBusinessEstimateSnapshot({ uid: 'farmer-a', crop: 'paddy', area: 2, areaUnit: 'acre' });
  const hectares = createBusinessEstimateSnapshot({ uid: 'farmer-a', crop: 'paddy', area: 2 / 2.471053814671653, areaUnit: 'hectare' });
  assert.equal(acres.estimate.totalCostMin, hectares.estimate.totalCostMin);
  const source = fs.readFileSync('src/app/business/page.tsx', 'utf8');
  assert.match(source, /draftStatus === 'needs-assumptions'/);
  assert.match(source, /Add the missing planning assumptions/);
  assert.match(source, /draftStatus !== 'empty-crop'/);
});

test('dashboard weather state has empty, failure and bounded loading paths instead of infinite syncing', () => {
  const source = fs.readFileSync('src/app/page.tsx', 'utf8');
  assert.doesNotMatch(source, /Syncing Environmental Intelligence/);
  assert.match(source, /WeatherLoadState = 'idle' \| 'loading' \| 'success' \| 'error'/);
  assert.match(source, /setTimeout\(\(\) =>/);
  assert.match(source, /setWeatherState\('error'\)/);
  assert.match(source, /loadBusinessEstimateSnapshot/);
  assert.match(source, /dashboard-business-context/);
});

test('an immediate reload keeps the current UID locally confirmed application language', () => {
  const source = fs.readFileSync('src/components/features/permissions-manager.tsx', 'utf8');
  assert.match(source, /preferredLanguageCode:\$\{user\.uid\}/);
  assert.match(source, /saved \?\? profile\?\.preferredLanguage/);
});

test('chat cannot silently discard a question before owned history is ready', () => {
  const source = fs.readFileSync('src/components/features/chat-interface.tsx', 'utf8');
  assert.match(source, /const chatReady = Boolean/);
  assert.match(source, /disabled=\{!chatReady \|\| busy\.current \|\| isClearing \|\| !query\.trim\(\)\}/);
  assert.match(source, /withClientDeadline\(getAdvisory/);
  assert.match(source, /withClientDeadline\(translateChatMessagesAction/);
});

test('chat exposes one assistant and translated variants preserve immutable originals for required language pairs', () => {
  const source = fs.readFileSync('src/components/features/chat-interface.tsx', 'utf8');
  assert.doesNotMatch(source, /t\('Profit Guidance'\)|t\('Eco-Status'\)/);
  assert.match(source, /chatOriginalText\(message\)/);
  assert.match(source, /translationSourceFingerprints/);
  for (const [from, to] of [['en','te'],['te','en'],['en','hi'],['hi','te'],['te','ta'],['ta','en']]) {
    const original = `${from} original 2 acres`;
    const message = { id: 1, role: 'user', content: original, language: from, translations: {} , translationSourceFingerprints: {} };
    const translated = `${to} display 2 acres`;
    message.translations[to] = translated;
    message.translationSourceFingerprints[to] = chatSourceFingerprint(message);
    assert.equal(chatDisplayText(message, to), translated);
    assert.equal(chatOriginalText(message), original);
    assert.equal(message.content, original);
  }
});

test('failed translation is displayed separately and is never stored as a fake translated message', () => {
  const source = fs.readFileSync('src/components/features/chat-interface.tsx', 'utf8');
  assert.match(source, /Translation unavailable\. Showing the original message\./);
  assert.match(source, /Retry translation/);
  assert.match(source, /!translationStatus\[message\.id\]/);
  assert.doesNotMatch(source, /chatDisplayText\(message, chatLanguage\) \|\| t\('This earlier message/);
});

test('voice cache is isolated by UID, language and exact displayed text', () => {
  assert.notEqual(adviceAudioCacheKey('a', 'te', 'same'), adviceAudioCacheKey('b', 'te', 'same'));
  assert.notEqual(adviceAudioCacheKey('a', 'te', 'same'), adviceAudioCacheKey('a', 'hi', 'same'));
  assert.notEqual(adviceAudioCacheKey('a', 'te', 'same'), adviceAudioCacheKey('a', 'te', 'changed'));
  const source = fs.readFileSync('src/lib/advice-audio.ts', 'utf8');
  assert.match(source, /candidate\.lang\.toLowerCase\(\) === locale/);
  assert.match(source, /speechSynthesis\.cancel\(\)/);
});

test('official selling options are crop/location specific and e-NAM appears once as a marketplace', () => {
  assert.equal(officialMarketChannels.length, 1);
  assert.equal(officialMarketChannels[0].id, 'enam');
  const paddy = buyerChannelsFor({ crop: 'Paddy', location: 'East Godavari, Andhra Pradesh' });
  assert.deepEqual(paddy.map(item => item.id), ['enam', 'ap-paddy', 'fci']);
  assert.deepEqual(buyerChannelsFor({ crop: 'Urad', location: 'Guntur, Andhra Pradesh' }).map(item => item.id), ['enam', 'nafed', 'nccf']);
  assert.deepEqual(buyerChannelsFor({ crop: 'Turmeric' }).map(item => item.id), ['enam']);
  assert.deepEqual(buyerChannelsFor({ crop: 'Jute', location: 'West Bengal' }).map(item => item.id), ['enam', 'jci']);
  assert.deepEqual(buyerChannelsFor({ crop: 'Cotton', location: 'Telangana' }).map(item => item.id), ['enam', 'cci']);
  assert.deepEqual(buyerChannelsFor({ crop: 'Unsupported crop', location: '' }).map(item => item.id), ['enam']);
  for (const source of [...paddy, ...buyerChannelsFor({ crop: 'Cotton', location: '' })]) {
    assert.equal(new URL(source.officialUrl).protocol, 'https:');
    assert.ok(source.lastVerified && source.eligibility);
  }
});

test('classifier and soil retain useful results when Gemini explanation is unavailable', () => {
  const actions = fs.readFileSync('src/app/actions.ts', 'utf8');
  const classifier = fs.readFileSync('src/ai/flows/plant-classifier.ts', 'utf8');
  assert.doesNotMatch(classifier, /definePrompt|googleai\/|from '@\/ai\/genkit'/);
  assert.ok(actions.indexOf('classifyPlantImage(photoDataUri)') < actions.indexOf('diagnoseCropIssue({ photoDataUri'));
  assert.match(actions, /guidanceUnavailable: true/);
  assert.match(actions, /aiGuidanceAvailable: false/);
  assert.match(actions, /level: 'recorded'/);
});

test('diagnosis renders structured guidance and a shared voice control without blocking classifier output', () => {
  assert.deepEqual(diagnosisGuidanceItems('1. Remove affected leaves. 2. Keep foliage dry. 3. Ask a local specialist.'), ['Remove affected leaves.', 'Keep foliage dry.', 'Ask a local specialist.']);
  const source = fs.readFileSync('src/components/features/pest-diagnosis-form.tsx', 'utf8');
  assert.match(source, /data-testid="diagnosis-actions"/);
  assert.match(source, /data-testid="diagnosis-voice"/);
  assert.match(source, /<AdviceVoice text=\{diagnosisVoiceText\} language=\{language\}/);
  assert.ok(source.indexOf('setResult(classifierResult)') < source.indexOf('await explainCropDiagnosisAction'));
});
