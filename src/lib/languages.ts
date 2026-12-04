export type Language = {
  /** Stable value stored in Firestore/local storage. */
  code: string;
  name: string;
  nativeName: string;
  /** BCP-47 locale used by browser speech APIs and TTS. */
  speechCode: string;
  locale: string;
};

export const languages: readonly Language[] = [
  { code: 'en', name: 'English', nativeName: 'English', speechCode: 'en-IN', locale: 'en-IN' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', speechCode: 'hi-IN', locale: 'hi-IN' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', speechCode: 'te-IN', locale: 'te-IN' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', speechCode: 'ta-IN', locale: 'ta-IN' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', speechCode: 'kn-IN', locale: 'kn-IN' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', speechCode: 'ml-IN', locale: 'ml-IN' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', speechCode: 'mr-IN', locale: 'mr-IN' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', speechCode: 'gu-IN', locale: 'gu-IN' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', speechCode: 'bn-IN', locale: 'bn-IN' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', speechCode: 'pa-IN', locale: 'pa-IN' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', speechCode: 'or-IN', locale: 'or-IN' },
] as const;

export type LanguageCode = (typeof languages)[number]['code'];

export function getLanguage(value?: string | null): Language {
  return languages.find((language) => language.code === value || language.name === value) ?? languages[0];
}

export function languageName(value?: string | null): string {
  return getLanguage(value).name;
}

/** Explicit prompt instruction: human-readable values use the requested native language; JSON keys stay stable. */
export function aiLanguageInstruction(value?: string | null): string {
  const language = getLanguage(value);
  return `${language.name} (${language.nativeName}; ${language.speechCode}). Write all farmer-facing text in this language's native script. Keep JSON property names and canonical IDs unchanged.`;
}

export const stateLanguageMap: Record<string, LanguageCode> = {
    "Andhra Pradesh": "te",
    "Telangana": "te",
    "Maharashtra": "mr",
    "Gujarat": "gu",
    "Odisha": "or",
    "Tamil Nadu": "ta",
    "Karnataka": "kn",
    "West Bengal": "bn",
    "Punjab": "pa",
    "Kerala": "ml",
    "Delhi": "hi",
    "Uttar Pradesh": "hi",
    "Rajasthan": "hi",
    "Madhya Pradesh": "hi",
    "Bihar": "hi",
    "Haryana": "hi",
    "Jharkhand": "hi",
    "Chhattisgarh": "hi",
    "Uttarakhand": "hi",
    "Himachal Pradesh": "hi",
};
