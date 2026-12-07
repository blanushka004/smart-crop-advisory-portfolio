import en from './locales/en.json';
import hi from './locales/hi.json';
import te from './locales/te.json';
import ta from './locales/ta.json';
import kn from './locales/kn.json';
import ml from './locales/ml.json';
import mr from './locales/mr.json';
import gu from './locales/gu.json';
import bn from './locales/bn.json';
import pa from './locales/pa.json';
import or from './locales/or.json';
import { translateFrom } from './translate-from';
export const dictionaries: Record<string, Record<string, string>> = { en, hi, te, ta, kn, ml, mr, gu, bn, pa, or };
export function translate(language: string, key: string) {
  return translateFrom(dictionaries[language] ?? en, language, key);
}
