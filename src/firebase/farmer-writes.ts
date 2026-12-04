'use client';
import { collection, doc, getDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { areaToAcres } from '@/lib/farmer';
import { ownedSession } from '@/lib/session';
import { resolveCropIdentity } from '@/lib/crops';
import type { FarmerPlanningAssumptions } from '@/lib/crop-planning';
import type { BudgetContext } from '@/lib/budget-reference-engine';

export async function saveCropSession(db: Firestore, farmerId: string, input: { crop: string; cropId?: string; cropOriginalInput?: string; farmArea: number; farmAreaUnit: 'acre' | 'hectare'; variety?: string; sowingDate?: string; planningAssumptions?: FarmerPlanningAssumptions; budgetContext?:BudgetContext }) {
  areaToAcres(input.farmArea, input.farmAreaUnit);
  if (!input.crop.trim()) throw new Error('Choose a crop before saving.');
  if (input.sowingDate && (!/^\d{4}-\d{2}-\d{2}$/.test(input.sowingDate) || !Number.isFinite(Date.parse(input.sowingDate)) || new Date(input.sowingDate).toISOString().slice(0, 10) !== input.sowingDate)) throw new Error('Enter a valid sowing date or leave it blank for a planned crop.');
  const ref = doc(collection(db, 'farmers', farmerId, 'crop_sessions'));
  const isSown = input.sowingDate && input.sowingDate <= new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const identity = resolveCropIdentity(input.crop)!;
  const session = JSON.parse(JSON.stringify({ ...input, crop: identity.canonicalName, cropId: identity.id, cropOriginalInput: input.cropOriginalInput ?? identity.originalInput, id: ref.id, farmerId, status: isSown ? 'SOWN' : 'PLANNED', growthStage: isSown ? 'Sown' : 'Planned', createdAt: new Date().toISOString() }));
  const batch = writeBatch(db);
  batch.set(ref, session);
  // The ID is the sole persisted active-session pointer. Legacy fields are left intact for recovery.
  batch.set(doc(db, 'farmers', farmerId), { activeCropSessionId: ref.id, cropSetupChoice: 'current', cropSetupCompletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, { merge: true });
  await batch.commit();
  return ref.id;
}

export async function activateCropSession(db: Firestore, farmerId: string, sessionId: string) {
  const ref = doc(db, 'farmers', farmerId, 'crop_sessions', sessionId);
  const snapshot = await getDoc(ref);
  if (!ownedSession(farmerId, sessionId, snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null)) throw new Error('This crop does not belong to the current farmer. Older saved crops must be reviewed and confirmed again.');
  const batch = writeBatch(db);
  batch.set(doc(db, 'farmers', farmerId), { activeCropSessionId: sessionId, updatedAt: new Date().toISOString() }, { merge: true });
  await batch.commit();
}

export async function saveAnalysis(db: Firestore, farmerId: string, sessionId: string | null, kind: 'soil_analyses' | 'diagnoses', result: Record<string, unknown>) {
  const profileRef = doc(db, 'farmers', farmerId);
  const ref = doc(collection(profileRef, kind));
  const value = { ...result, farmerId, sessionId, id: ref.id };
  const batch = writeBatch(db);
  batch.set(ref, value);
  batch.set(profileRef, { [kind === 'diagnoses' ? 'latestDiseaseDiagnosis' : 'soilAnalysis']: value, updatedAt: new Date().toISOString() }, { merge: true });
  await batch.commit();
}
