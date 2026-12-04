export type ClassScore = { classId: string; score: number };
export const CLASSIFIER_THRESHOLD = 0.85;
/** Softmax is a relative class score, not a calibrated disease probability. */
export function acceptClassification(top: ClassScore[], gate?: { suitable: boolean; crop: string }) {
  if (gate && !gate.suitable || !top.length) return false;
  const first = top[0];
  return Number.isFinite(first.score) && first.score >= CLASSIFIER_THRESHOLD && first.score <= 1 && (!gate || first.classId.split('___')[0] === gate.crop);
}
