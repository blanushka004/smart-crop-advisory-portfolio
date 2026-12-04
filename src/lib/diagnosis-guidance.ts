/** Turn generated guidance into readable steps without changing its meaning. */
export function diagnosisGuidanceItems(text: string): string[] {
  const normalized = text.replace(/\r/g, '').trim();
  if (!normalized) return [];
  return normalized
    .split(/\n+|(?=\s*\d+[.)]\s+)/g)
    .map(item => item.trim().replace(/^[-•]\s*/, '').replace(/^\d+[.)]\s*/, '').trim())
    .filter(Boolean);
}
