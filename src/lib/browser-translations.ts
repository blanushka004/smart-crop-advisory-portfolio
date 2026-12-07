'use client';

import { useCallback, useEffect, useState } from 'react';
import en from './locales/en.json';
import { translateFrom } from './translate-from';

const loaders = {
  bn: () => import('./locales/bn.json'),
  gu: () => import('./locales/gu.json'),
  hi: () => import('./locales/hi.json'),
  kn: () => import('./locales/kn.json'),
  ml: () => import('./locales/ml.json'),
  mr: () => import('./locales/mr.json'),
  or: () => import('./locales/or.json'),
  pa: () => import('./locales/pa.json'),
  ta: () => import('./locales/ta.json'),
  te: () => import('./locales/te.json'),
};

type Dictionary = Record<string, string>;
const dictionaries = new Map<string, Dictionary>([['en', en]]);
const pending = new Map<string, Promise<Dictionary>>();

export function loadDictionary(language: string): Promise<Dictionary> {
  const cached = dictionaries.get(language);
  if (cached) return Promise.resolve(cached);
  const existing = pending.get(language);
  if (existing) return existing;
  const loader = Object.hasOwn(loaders, language) ? loaders[language as keyof typeof loaders] : undefined;
  if (!loader) return Promise.resolve(en);

  const request = loader().then(({ default: dictionary }) => {
    dictionaries.set(language, dictionary);
    return dictionary;
  }).finally(() => pending.delete(language));
  pending.set(language, request);
  return request;
}

export function useBrowserTranslation(language: string) {
  const [loaded, setLoaded] = useState<{ language: string; dictionary: Dictionary } | null>(null);
  const dictionary = loaded?.language === language ? loaded.dictionary : dictionaries.get(language);
  useEffect(() => {
    if (dictionary) return;
    let active = true;
    void loadDictionary(language).then(dictionary => {
      if (active) setLoaded({ language, dictionary });
    }).catch(() => {});
    return () => { active = false; };
  }, [dictionary, language]);

  return useCallback(
    (key: string) => translateFrom(dictionary ?? en, dictionary ? language : 'en', key),
    [dictionary, language],
  );
}
