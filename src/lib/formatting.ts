import { getLanguage } from './languages';

/** Locale-aware INR formatting with Indian grouping and a consistent rupee symbol. */
export function formatInr(value: number, languageOrLocale = 'en') {
  if (!Number.isFinite(value)) return '—';
  const locale = languageOrLocale.includes('-') ? languageOrLocale : getLanguage(languageOrLocale).locale;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'INR',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value).replace(/\u00a0/g, ' ');
}

export function formatInrRange(minimum: number, maximum: number, languageOrLocale = 'en') {
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) return '—';
  if (minimum === maximum) return formatInr(minimum, languageOrLocale);
  return `${formatInr(minimum, languageOrLocale)}–${formatInr(maximum, languageOrLocale)}`;
}

export function formatInrRangePerUnit(minimum: number, maximum: number, unit: string, languageOrLocale = 'en') {
  return `${formatInrRange(minimum, maximum, languageOrLocale)} ${unit.trim()}`;
}

export function financialOutcome(minimum: number, maximum: number, languageOrLocale = 'en') {
  if (Math.abs(minimum) < 0.005 && Math.abs(maximum) < 0.005) return { kind: 'neutral' as const, value: formatInr(0, languageOrLocale) };
  if (maximum < 0) return { kind: 'loss' as const, value: formatInrRange(Math.abs(maximum), Math.abs(minimum), languageOrLocale) };
  if (minimum < 0) return { kind: 'mixed' as const, loss: formatInr(Math.abs(minimum), languageOrLocale), profit: formatInr(maximum, languageOrLocale) };
  return { kind: 'profit' as const, value: formatInrRange(minimum, maximum, languageOrLocale) };
}
