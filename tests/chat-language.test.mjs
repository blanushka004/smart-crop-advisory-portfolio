import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('tsx/cjs');
const { localizeCanonicalChatTerms } = require('../src/lib/localized-chat-terms.ts');
const { boundedChatContext, chatDisplayText, chatLanguageStorageKey, chatSourceFingerprint, detectChatSourceLanguage, protectChatTranslation, resolveChatLanguage, validateChatTranslation } = require('../src/lib/chat-language.ts');

test('chat and application language preferences remain independent and UID scoped', () => {
  assert.equal(resolveChatLanguage('te', 'hi', 'en'), 'te');
  assert.equal(resolveChatLanguage(undefined, 'hi', 'en'), 'hi');
  assert.equal(resolveChatLanguage(undefined, undefined, 'ta'), 'ta');
  assert.notEqual(chatLanguageStorageKey('farmer-a'), chatLanguageStorageKey('farmer-b'));
});

test('translated display variants preserve original messages and match their source', () => {
  const telugu = '\u0c28\u0c3e\u0c15\u0c41 2 \u0c0e\u0c15\u0c30\u0c3e\u0c32\u0c41 \u0c09\u0c28\u0c4d\u0c28\u0c3e\u0c2f\u0c3f';
  const message = { id: 1, role: 'user', content: 'I have 2 acres', language: 'en', translations: { te: telugu } };
  message.translationSourceFingerprints = { te: chatSourceFingerprint(message) };
  assert.equal(chatDisplayText(message, 'te'), telugu);
  assert.equal(chatDisplayText(message, 'en'), 'I have 2 acres');
  assert.equal(message.content, 'I have 2 acres');
  assert.equal(chatDisplayText(message, 'ta'), null);
  assert.equal(chatDisplayText({ ...message, content: 'I have 3 acres' }, 'te'), null);
});

test('Gemini context is bounded and excludes pending placeholders', () => {
  const messages = Array.from({ length: 12 }, (_, index) => ({ id: index, role: index % 2 ? 'assistant' : 'user', content: index === 10 ? '...' : String(index) }));
  const context = boundedChatContext(messages, 8);
  assert.equal(context.length, 8);
  assert.equal(context.some(item => item.content === '...'), false);
  assert.equal(context.at(-1).content, '11');
});

test('translation shielding preserves proper names and rejects missing tokens', () => {
  const original = 'What crop should Ravi grow near Guntur on 2 acres?';
  const protectedText = protectChatTranslation(original);
  assert.notEqual(protectedText.prepared, original);
  assert.match(protectedText.prepared, /^What crop/);
  assert.equal(protectedText.restore(protectedText.prepared), original);
  assert.equal(protectedText.restore('token was lost'), null);
});

test('agricultural vocabulary is translated rather than protected as a proper name', () => {
  const protectedText = protectChatTranslation('Thank you Anu. Rabi options include Maize, Bengal Gram, Vegetables, Chilli and Tomato near Godavari.');
  assert.match(protectedText.prepared, /Maize/);
  assert.match(protectedText.prepared, /Bengal Gram/);
  assert.doesNotMatch(protectedText.prepared, /\bAnu\b|\bGodavari\b/);
  const localized = localizeCanonicalChatTerms('రబీ పంటలకు Maize, Bengal Gram, Vegetables, Chilli and Tomato ఉన్నాయి.', 'te');
  assert.match(localized, /మొక్కజొన్న/);
  assert.match(localized, /శనగ/);
  assert.match(localized, /కూరగాయలు/);
  assert.match(localized, /మిరప/);
  assert.match(localized, /టమోటా/);
});

test('mixed English and Telugu output fails quality validation and natural Telugu passes', () => {
  const source = 'Thank you Anu. Suitable Rabi options include maize and tomato near Godavari.';
  assert.equal(validateChatTranslation('Thank మీకు, Anu. Rabi suitable Maize and Tomato.', source, 'te'), false);
  assert.equal(validateChatTranslation('ధన్యవాదాలు Anu. Godavari సమీపంలో రబీ కాలానికి మొక్కజొన్న మరియు టమోటా అనుకూలమైన పంటలు.', source, 'te'), true);
});

test('protected proper-name token numbers never become required farmer measurements', () => {
  const value = protectChatTranslation('For 2 acres near Guntur, ask Ravi about soil.');
  assert.deepEqual(value.sourceNumbers, ['2']);
  assert.match(value.prepared, /^For 2 acres/);
  const translated = value.restore('Guntur వద్ద 2 ఎకరాల నేల గురించి Ravi ను అడగండి.'.replace('Guntur', 'ZXQKEEP0QXZ').replace('Ravi', 'ZXQKEEP1QXZ'));
  assert.ok(translated);
  assert.equal(validateChatTranslation(translated, 'For 2 acres near Guntur, ask Ravi about soil.', 'te'), true);
});

test('typed English under Telugu chat is tagged English so it can be translated', () => {
  assert.equal(detectChatSourceLanguage('What should I grow on 2 acres?', 'te'), 'en');
  assert.equal(detectChatSourceLanguage('రెండు ఎకరాల్లో ఏ పంట వేయాలి?', 'en'), 'te');
  assert.equal(detectChatSourceLanguage('क्या उगाऊँ?', 'hi'), 'hi');
});
