import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('tsx/cjs');
const { languages, aiLanguageInstruction } = require('../src/lib/languages.ts');
const { calculateFinancialEstimate } = require('../src/lib/farmer.ts');
const { chatDisplayText, chatSourceFingerprint } = require('../src/lib/chat-language.ts');

const localeRoot = new URL('../src/lib/locales/', import.meta.url);
const dictionaries = Object.fromEntries(languages.map(language => [language.code, JSON.parse(fs.readFileSync(new URL(`${language.code}.json`, localeRoot), 'utf8'))]));

const moduleContracts = {
  onboarding: ['With your permission, location can suggest a suitable language and provide local weather. You will confirm the language before entering your profile.', 'Continue', 'Choose another language', 'What name would you like to use? You can leave this blank.'],
  navigation: ['Dashboard', 'AI Companion', 'Crop Diagnosis', 'Soil Health', 'Weather Station', 'Farm Business'],
  dashboard: ['Today’s Farm Plan', 'Current crop business estimate', 'No crop selected yet'],
  chat: ['Ask anything about crops, farming, pests, fertilizers, irrigation, or weather.', 'Chat language changes only this conversation. Earlier messages are translated without changing their originals.', 'AI advice is unavailable. Please retry.'],
  cropSelection: ['Are you currently growing a crop?', 'Help me choose a crop', 'Choose this crop'],
  weather: ['Agricultural Weather Report', 'Forecast', 'Smart Actions', 'Clear', 'Partly Cloudy', 'Rain', 'Thunderstorm', 'Failed to sync with local weather station.'],
  soil: ['Soil Health Analysis', 'Nitrogen (N)', 'Phosphorus (P)', 'Potassium (K)', 'pH Level', 'low', 'optimal', 'high', 'Soil analysis failed. Check all values and units, then retry.'],
  diagnosis: ['Diagnosis Result', 'Uncalibrated classifier score', 'Unsupported or uncertain image', 'Apple: Apple scab', 'Tomato: Late blight', 'Image processing failed. Check that the image is JPEG, PNG or WebP and under 4 MB, then retry.'],
  business: ['Farm Business Hub', 'Estimated investment', 'Expected revenue', 'Expected profit / ROI', 'Expected loss / ROI', 'per quintal. Break-even price: ₹'],
  bi: ['Business Intelligence', 'Current crop business estimate', 'Investment', 'Revenue', 'Profit', 'Loss'],
  settings: ['Settings', 'Manual Language Selection', 'Location for local forecast', 'Confirm name'],
  errors: ['Your information could not be saved right now. Check your connection and try again.', 'Chat translation is unavailable. Please retry.', 'Microphone permission was denied.', 'Location permission is needed to provide a local forecast.'],
};

for (const language of languages) {
  for (const [moduleName, keys] of Object.entries(moduleContracts)) {
    test(`${language.code} renders ${moduleName} states from its own dictionary`, () => {
      const dictionary = dictionaries[language.code];
      for (const key of keys) {
        assert.equal(typeof dictionary[key], 'string', `${language.code}/${moduleName}: missing ${key}`);
        assert.ok(dictionary[key].trim(), `${language.code}/${moduleName}: empty ${key}`);
        if (language.code !== 'en') assert.notEqual(dictionary[key], dictionaries.en[key], `${language.code}/${moduleName}: English ${key}`);
      }
    });
  }

  test(`${language.code} keeps calculations stable and formats locale-sensitive values`, () => {
    const expected = calculateFinancialEstimate('paddy', 2, 'available');
    const repeated = calculateFinancialEstimate('paddy', 2, 'available');
    assert.deepEqual(repeated, expected);
    const number = new Intl.NumberFormat(language.locale).format(123456.75);
    const currency = new Intl.NumberFormat(language.locale, { style: 'currency', currency: 'INR' }).format(123456.75);
    const date = new Intl.DateTimeFormat(language.locale, { dateStyle: 'medium' }).format(new Date('2026-09-17T12:00:00Z'));
    assert.ok(number && currency && date);
    assert.notEqual(new Intl.NumberFormat(language.locale, { useGrouping: false }).format(1234), 'NaN');
  });

  test(`${language.code} has an explicit AI and speech language contract`, () => {
    const instruction = aiLanguageInstruction(language.code);
    assert.match(instruction, new RegExp(language.name));
    assert.ok(instruction.includes(language.nativeName));
    assert.ok(instruction.includes(language.speechCode));
    assert.match(language.speechCode, /^[a-z]{2}-IN$/);
  });
}

test('all 38 classifier IDs retain canonical keys and localized farmer labels', () => {
  const classes = JSON.parse(fs.readFileSync(new URL('../ml/classes.json', import.meta.url), 'utf8'));
  assert.equal(classes.length, 38);
  const crops = new Set();
  for (const classId of classes) {
    const label = classId.replaceAll('___', ': ').replaceAll('_', ' ');
    crops.add(classId.split('___')[0].replaceAll('_', ' '));
    for (const language of languages) {
      assert.ok(dictionaries[language.code][label], `${language.code}: ${classId}`);
    }
  }
  assert.equal(crops.size, 14);
  for (const crop of crops) for (const language of languages) assert.ok(dictionaries[language.code][crop], `${language.code}: crop ${crop}`);
});

test('chat translation variants are source-bound while originals remain intact', () => {
  for (const language of languages) {
    const sourceLanguage = language.code === 'en' ? 'te' : 'en';
    const original = { id: 1, role: 'user', content: 'Paddy on 2 acres', language: sourceLanguage };
    const fingerprint = chatSourceFingerprint(original);
    const message = { ...original, translations: { [language.code]: `${language.nativeName} 2 acres` }, translationSourceFingerprints: { [language.code]: fingerprint } };
    assert.ok(chatDisplayText(message, language.code));
    assert.equal(message.content, original.content);
    assert.equal(chatDisplayText({ ...message, content: 'Wheat on 3 acres' }, language.code), null);
  }
});

test('AI structured response prompts keep machine keys stable and translate values only', () => {
  const files = ['ai-powered-crop-advisory.ts', 'soil-health-recommendation.ts', 'pest-disease-diagnosis.ts', 'get-weather.ts', 'translate-chat-history.ts'];
  for (const file of files) {
    const source = fs.readFileSync(new URL(`../src/ai/flows/${file}`, import.meta.url), 'utf8');
    assert.match(source, /z\.object\(/, file);
    assert.match(source, /language|targetLanguage/, file);
  }
  const translation = fs.readFileSync(new URL('../src/ai/flows/translate-chat-history.ts', import.meta.url), 'utf8');
  assert.match(translation, /property names must remain exactly id and text/);
  const advisory = fs.readFileSync(new URL('../src/ai/flows/ai-powered-crop-advisory.ts', import.meta.url), 'utf8');
  assert.match(advisory, /answerEnglish/);
  assert.match(advisory, /answerLocal/);
});

test('general module voice uses app language and chat voice uses chat language override', () => {
  const chat = fs.readFileSync(new URL('../src/components/features/chat-interface.tsx', import.meta.url), 'utf8');
  const soil = fs.readFileSync(new URL('../src/app/soil-health/page.tsx', import.meta.url), 'utf8');
  const diagnosis = fs.readFileSync(new URL('../src/components/features/pest-diagnosis-form.tsx', import.meta.url), 'utf8');
  assert.match(chat, /<AdviceVoice[^>]+language=\{chatLanguage\}/s);
  assert.match(soil, /<AdviceVoice/);
  assert.match(diagnosis, /<AdviceVoice/);
});
