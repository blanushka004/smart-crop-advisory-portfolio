import { getLanguage, type LanguageCode } from './languages';
import { translate } from './translations';

export type TranslatableChatMessage = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  contentLocal?: string;
  language?: string;
  translations?: Record<string, string>;
  translationSourceFingerprints?: Record<string, string>;
};

export function chatSourceFingerprint(message: Pick<TranslatableChatMessage, 'content' | 'contentLocal' | 'language' | 'role'>) {
  const source = `${message.role}\u0000${message.language ?? ''}\u0000${message.content}\u0000${message.contentLocal ?? ''}`;
  let hash = 2166136261;
  for (let index = 0; index < source.length; index++) hash = Math.imul(hash ^ source.charCodeAt(index), 16777619);
  // Invalidate variants cached before the complete-language quality gate.
  return `native-v2:${source.length}:${(hash >>> 0).toString(36)}`;
}

/** Shield Latin proper names/canonical variety tokens so a translation cannot transliterate or mutate them. */
export function protectChatTranslation(text: string) {
  const protectedValues: string[] = [];
  // These are vocabulary, not proper names. Keeping them outside the shield is
  // essential: otherwise a capitalized crop/season is copied into native text.
  const translatableSentenceWords = new Set([
    'What','Which','When','Where','Why','How','My','The','Please','Can','Could','Should','Would','Is','Are','Do','Does','Did',
    'Based','Spray','Avoid','Use','Plant','Grow','Tell','Help','Give','Show','Explain','Recommend','Thank','Thanks','With','And',
    'Suitable','Crop','Crops','Maize','Corn','Paddy','Rice','Wheat','Cotton','Tomato','Chilli','Vegetable','Vegetables',
    'Bengal','Gram','Mango','Rabi','Kharif',
    'Hello','For','Your','Our','This','That','These','Those','Low','High','Medium','Irrigate','Irrigation','Remove','Keep','Check','Monitor','Avoid','Investment','Revenue','Profit','Loss',
    'Yield','Cost','Costs','Soil','Water','Weather','Rain','Fertilizer','Fertiliser','Groundnut','Onion','Sugarcane',
  ]);
  const prepared = text.replace(/\b[A-Z][A-Za-z'’-]{1,}\b/g, value => {
    if (translatableSentenceWords.has(value)) return value;
    const token = `ZXQKEEP${protectedValues.length}QXZ`;
    protectedValues.push(value);
    return token;
  });
  return {
    prepared,
    sourceNumbers: text.match(/[\d]+(?:[.,][\d]+)*/g) ?? [],
    restore(translated: string) {
      let restored = translated;
      for (let index = 0; index < protectedValues.length; index++) {
        const token = `ZXQKEEP${index}QXZ`;
        if (!restored.includes(token)) return null;
        restored = restored.replaceAll(token, protectedValues[index]);
      }
      return restored;
    },
  };
}

const canonicalChatTerms: Array<[RegExp, string]> = [
  [/\bbengal[ _-]?gram\b/giu, 'Bengal Gram'],
  [/\bvegetables?\b/giu, 'Vegetables'],
  [/\bmaize\b|\bcorn\b/giu, 'Maize'],
  [/\bpaddy\b/giu, 'Paddy'],
  [/\brice\b/giu, 'Rice'],
  [/\bwheat\b/giu, 'Wheat'],
  [/\bcotton\b/giu, 'Cotton'],
  [/\btomato(?:es)?\b/giu, 'Tomato'],
  [/\bchill(?:i|ies)\b/giu, 'Chilli'],
  [/\bmango(?:es)?\b/giu, 'Mango'],
  [/\brabi\b/giu, 'Rabi'],
];

/** Replace canonical English crop/season vocabulary with the selected locale's label. */
export function localizeCanonicalChatTerms(text: string, targetLanguage: string) {
  if (targetLanguage === 'en') return text;
  return canonicalChatTerms.reduce((value, [pattern, key]) => value.replace(pattern, translate(targetLanguage, key)), text);
}

const scriptPatterns: Record<string, RegExp> = {
  hi: /[\u0900-\u097F]/g, mr: /[\u0900-\u097F]/g, te: /[\u0C00-\u0C7F]/g,
  ta: /[\u0B80-\u0BFF]/g, kn: /[\u0C80-\u0CFF]/g, ml: /[\u0D00-\u0D7F]/g,
  gu: /[\u0A80-\u0AFF]/g, bn: /[\u0980-\u09FF]/g, pa: /[\u0A00-\u0A7F]/g,
  or: /[\u0B00-\u0B7F]/g,
};

export function detectChatSourceLanguage(text: string, fallback = 'en') {
  const counts = Object.entries(scriptPatterns).map(([code, pattern]) => ({ code, count: (text.match(pattern) ?? []).length }));
  counts.sort((a,b) => b.count - a.count);
  if (counts[0].count > 0) {
    // Hindi and Marathi share script; retain the farmer's selected language when it matches.
    const selected = counts.find(item => item.code === fallback);
    return selected?.count === counts[0].count ? fallback : counts[0].code;
  }
  return /[A-Za-z]/.test(text) ? 'en' : fallback;
}

const englishFiller = /\b(?:thank|thanks|with|and|based|suitable|include|includes|during|for|your|you|the|this|that|crop|crops|options|profitable|vegetables?|maize|tomato(?:es)?|chill(?:i|ies)|bengal\s+gram)\b/i;
const teluguTransliteratedFiller = /(?:థాంక్|థాంక్స్|విత్|అండ్|బేస్డ్|సూటబుల్|వెజిటబుల్స్)/u;

/** Conservative cache gate: proper nouns/numbers may remain, ordinary prose must use the requested script. */
export function validateChatTranslation(text: string, sourceText: string, targetLanguage: string) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (targetLanguage === 'en') return /[A-Za-z]/.test(trimmed);
  const scriptPattern = scriptPatterns[targetLanguage];
  if (!scriptPattern) return false;
  const sourceWords = sourceText.trim().split(/\s+/).filter(Boolean).length;
  const scriptCount = (trimmed.match(scriptPattern) ?? []).length;
  if (sourceWords >= 4 && scriptCount < 12) return false;
  if (englishFiller.test(trimmed)) return false;
  if (targetLanguage === 'te' && teluguTransliteratedFiller.test(trimmed)) return false;
  const latinCount = (trimmed.match(/[A-Za-z]/g) ?? []).length;
  if (sourceWords >= 4 && scriptCount / Math.max(1, scriptCount + latinCount) < 0.6) return false;
  return true;
}

export function chatLanguageStorageKey(uid: string) {
  if (!uid.trim()) throw new Error('A Firebase UID is required.');
  return `chatLanguageCode:${uid}`;
}

export function resolveChatLanguage(profileValue: unknown, storedValue: unknown, applicationLanguage: string): LanguageCode {
  return getLanguage(typeof profileValue === 'string' ? profileValue : typeof storedValue === 'string' ? storedValue : applicationLanguage).code as LanguageCode;
}

export function chatDisplayText(message: TranslatableChatMessage, targetLanguage: string) {
  const cached = message.translations?.[targetLanguage];
  const storedFingerprint = message.translationSourceFingerprints?.[targetLanguage];
  if (cached?.trim() && storedFingerprint === chatSourceFingerprint(message)) return cached;
  if (message.language === targetLanguage) {
    if (message.role === 'assistant' && targetLanguage !== 'en' && message.contentLocal?.trim()) {
      return validateChatTranslation(message.contentLocal, message.content, targetLanguage) ? message.contentLocal : null;
    }
    return message.content;
  }
  if (targetLanguage === 'en' && message.role === 'assistant') return message.content;
  return null;
}

/** The immutable source text shown while a requested display translation is pending or unavailable. */
export function chatOriginalText(message: TranslatableChatMessage) {
  if (message.role === 'assistant' && message.language !== 'en' && message.contentLocal?.trim()) return message.contentLocal;
  return message.content;
}

export function boundedChatContext(messages: TranslatableChatMessage[], maximum = 8) {
  return messages.filter(message => message.content !== '...').slice(-maximum).map(message => ({
    role: message.role === 'assistant' ? 'model' as const : 'user' as const,
    content: message.content,
  }));
}
