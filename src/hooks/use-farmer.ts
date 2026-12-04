'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { doc } from 'firebase/firestore';
import { useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { ownedSession, sessionProfile } from '@/lib/session';
import { BUSINESS_ESTIMATE_EVENT, loadBusinessEstimateSnapshot, type BusinessEstimateSnapshot } from '@/lib/business-estimate-storage';

export function useFarmer() {
  const { user } = useUser();
  const [draft, setDraft] = useState<BusinessEstimateSnapshot | null>(null);
  useEffect(() => {
    const uid = user?.uid;
    setDraft(uid ? loadBusinessEstimateSnapshot(uid) : null);
    const receive = (event: Event) => {
      const value = (event as CustomEvent<BusinessEstimateSnapshot>).detail;
      if (value?.ownerUid === uid) setDraft(value);
    };
    window.addEventListener(BUSINESS_ESTIMATE_EVENT, receive);
    return () => window.removeEventListener(BUSINESS_ESTIMATE_EVENT, receive);
  }, [user?.uid]);
  const firestore = useFirestore();
  const farmerRef = useMemoFirebase(() => user ? doc(firestore, 'farmers', user.uid) : null, [firestore, user]);
  const { data: profile, isLoading, error } = useDoc(farmerRef);
  const sessionRef = useMemoFirebase(() => user && profile?.activeCropSessionId ? doc(firestore, 'farmers', user.uid, 'crop_sessions', profile.activeCropSessionId) : null, [firestore, user, profile?.activeCropSessionId]);
  const { data: savedSession, isLoading: sessionLoading, error: sessionError } = useDoc(sessionRef);
  const sessionStarted = useRef<{ id: string; at: number } | null>(null);
  useEffect(() => {
    const id = profile?.activeCropSessionId;
    if (!id) { sessionStarted.current = null; return; }
    if (sessionLoading && sessionStarted.current?.id !== id) sessionStarted.current = { id, at: performance.now() };
    const current = sessionStarted.current;
    const started = current?.at;
    if (!sessionLoading && current?.id === id && started !== undefined) {
      if (process.env.NODE_ENV !== 'production') console.info(`[timing] firestore.active-session-ready ${Math.round(performance.now() - started)}ms`);
      sessionStarted.current = null;
    }
  }, [profile?.activeCropSessionId, sessionLoading]);
  const session = ownedSession(user?.uid, profile?.activeCropSessionId, savedSession);
  const planningDraft = draft?.ownerUid === user?.uid ? draft : null;
  const farmer = useMemo(() => {
    const saved = sessionProfile(profile, session);
    if (!saved) return null;
    return { ...saved, planningDraft, ...(!session && planningDraft ? { currentCrop: planningDraft.crop, farmArea: planningDraft.area, farmAreaUnit: planningDraft.areaUnit, cropContextStatus: 'unsaved-planning-draft' } : {}) };
  }, [profile, session, planningDraft]);
  return { farmer, profile, session, farmerRef, isLoading: isLoading || sessionLoading, error: error || sessionError };
}
