import { translate } from './translations';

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
