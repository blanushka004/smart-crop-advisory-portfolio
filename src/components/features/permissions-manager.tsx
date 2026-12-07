'use client';

import React, { createContext, useCallback, useContext, useEffect, useState, useRef } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Languages, Leaf, Loader2, MapPin, Sparkles, User } from 'lucide-react';
import { getLanguage, languages, stateLanguageMap, type LanguageCode } from '@/lib/languages';
import { useBrowserTranslation } from '@/lib/browser-translations';
import { useFirestore, useUser } from '@/firebase';
import { signInAnonymously } from 'firebase/auth';
import { useAuth, useDoc, useMemoFirebase } from '@/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { setDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { FirebaseErrorListener } from '@/components/FirebaseErrorListener';
import { useToast } from '@/hooks/use-toast';

type PermissionName = 'camera' | 'geolocation' | 'microphone';
type PermissionState = 'prompt' | 'granted' | 'denied';
type OnboardingStep = 'loading' | 'welcome' | 'language' | 'profile' | 'permissions' | 'crop' | 'location' | 'suggestion' | 'done';

type LocationContextType = {
  location: GeolocationPosition | null;
  context: string | null;
  language: LanguageCode;
  languageConfig: ReturnType<typeof getLanguage>;
  setLanguage: (value: string) => void;
  requestLocation: () => void;
  setManualLocation: (latitude: number, longitude: number) => Promise<void>;
  permissionState: Record<PermissionName, PermissionState>;
  t: (key: string) => string;
};

const LocationContext = createContext<LocationContextType | null>(null);
export const useLocationContext = () => {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useLocationContext must be used within a PermissionsManager");
  return value;
};

/** Keeps language, location consent and profile completion independently persisted. */
export function PermissionsManager({ children }: { children: React.ReactNode }) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const auth = useAuth();
  const farmerRef = useMemoFirebase(() => user ? doc(firestore, 'farmers', user.uid) : null, [firestore, user]);
  const { data: profile, isLoading: profileLoading, error: profileError } = useDoc(farmerRef);
  const [authError, setAuthError] = useState('');
  const [saving, setSaving] = useState(false);
  const hydrated = useRef<string | null>(null);
  const signingIn = useRef(false);
  const authStarted = useRef<number | null>(null);
  const profileStarted = useRef<{ uid: string; at: number } | null>(null);
  const owner = useRef(user?.uid);
  owner.current = user?.uid;
  const locationRequest = useRef(0);
  const confirmed = useRef(false);
  const [step, setStep] = useState<OnboardingStep>('loading');
  const [language, setLanguageState] = useState<LanguageCode>('en');
  const [name, setName] = useState('');
  const [location, setLocation] = useState<GeolocationPosition | null>(null);
  const [context, setContext] = useState<string | null>(null);
  const [suggestedLanguage, setSuggestedLanguage] = useState<LanguageCode | null>(null);
  const [permissions, setPermissions] = useState<Record<PermissionName, PermissionState>>({ camera: 'prompt', geolocation: 'prompt', microphone: 'prompt' });

  const languageConfig = getLanguage(language);
  const t = useBrowserTranslation(language);

  const persistLanguage = useCallback((value: string) => {
    const next = getLanguage(value).code as LanguageCode;
    confirmed.current = true;
    setLanguageState(next);
    try { localStorage.setItem(`preferredLanguageCode:${user?.uid}`, next); } catch { /* Storage may be unavailable. */ }

    if (user && firestore) setDocumentNonBlocking(doc(firestore, 'farmers', user.uid), { preferredLanguage: next, languageConfirmedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, { merge: true });
  }, [firestore, user]);

  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    if (isUserLoading || user || signingIn.current) return;
    signingIn.current = true;
    authStarted.current = performance.now();
    signInAnonymously(auth).catch(() => setAuthError('The app could not prepare your private storage. Check your connection and try again.')).finally(() => { signingIn.current = false; });
  }, [auth, isUserLoading, user]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' || !user || authStarted.current == null) return;
    console.info(`[timing] firebase.auth-ready ${Math.round(performance.now() - authStarted.current)}ms`);
    authStarted.current = null;
  }, [user]);

  useEffect(() => {
    if (!user) { profileStarted.current = null; return; }
    if (profileLoading && profileStarted.current?.uid !== user.uid) profileStarted.current = { uid: user.uid, at: performance.now() };
    if (!profileLoading && profileStarted.current?.uid === user.uid) {
      if (process.env.NODE_ENV !== 'production') console.info(`[timing] firestore.profile-ready ${Math.round(performance.now() - profileStarted.current.at)}ms`);
      profileStarted.current = null;
    }
  }, [profileLoading, user]);

  useEffect(() => {
    if (!user) { hydrated.current = null; confirmed.current = false; locationRequest.current++; setName(''); setLanguageState('en'); setStep('loading'); setLocation(null); setContext(null); return; }
    if (profileLoading || profileError || hydrated.current === user.uid) return;
    hydrated.current = user.uid;
    locationRequest.current++;
    confirmed.current = Boolean(profile?.preferredLanguage && (profile?.languageConfirmedAt || profile?.profileCompletedAt));
    let saved: string | null = null;
    try { saved = localStorage.getItem(`preferredLanguageCode:${user.uid}`); } catch { /* Optional device preference. */ }
    // A just-confirmed UID-scoped device preference can be newer than the
    // Firestore listener during an immediate reload. Prefer it for this UID;
    // the same confirmation is still persisted remotely in the background.
    setLanguageState(getLanguage(saved ?? profile?.preferredLanguage).code);
    setName(profile?.name ?? '');
    setLocation(null); setContext(null);
    const loc = profile?.location;
    if (loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude)) {
      setLocation({ coords: { ...loc, accuracy: 0 }, timestamp: Date.now() } as GeolocationPosition);
      setContext(`Loc: ${loc.latitude.toFixed(2)}, ${loc.longitude.toFixed(2)}`);
    }
    setPermissions(p => ({ ...p, geolocation: profile?.locationConsent ?? 'prompt' }));
    const cropChoiceComplete = Boolean(profile?.cropSetupCompletedAt || profile?.activeCropSessionId);
    setStep(profile?.profileCompletedAt ? cropChoiceComplete ? 'done' : 'crop' : confirmed.current ? 'profile' : 'welcome');
  }, [user, profile, profileLoading, profileError]);

  useEffect(() => () => { locationRequest.current++; }, []);
  const setManualLocation = async (latitude: number, longitude: number) => {
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new Error(t('Enter valid latitude and longitude.'));
    if (!farmerRef) throw new Error(t('Sign in before saving location.'));
    const uid = user?.uid, ticket = ++locationRequest.current;
    await setDoc(farmerRef, { location: { latitude, longitude, source: 'manual', updatedAt: new Date().toISOString() } }, { merge: true });
    if (owner.current !== uid || ticket !== locationRequest.current) return;
    setLocation({ coords: { latitude, longitude, accuracy: 0 }, timestamp: Date.now() } as GeolocationPosition);
    setContext(latitude.toFixed(2) + ', ' + longitude.toFixed(2));
  };

  const requestLocation = useCallback(() => {
    const uid = user?.uid, ticket = ++locationRequest.current;
    const current = () => owner.current === uid && locationRequest.current === ticket;
    const firstUse = !confirmed.current;
    const denied = () => {
      if (!current()) return;
      setSaving(false);
      setPermissions(p => ({ ...p, geolocation: 'denied' }));
      if (farmerRef) setDocumentNonBlocking(farmerRef, { locationConsent: 'denied' }, { merge: true });
      if (firstUse) setStep('language');
      else toast({ variant: 'destructive', title: t('Error'), description: t('Location permission is needed to provide a local forecast.') });
    };
    if (!navigator.geolocation) { denied(); return; }
    setSaving(true);
    navigator.geolocation.getCurrentPosition(async position => {
      if (!current()) return;
      setLocation(position);
      setContext(position.coords.latitude.toFixed(2) + ', ' + position.coords.longitude.toFixed(2));
      setPermissions(p => ({ ...p, geolocation: 'granted' }));
      if (farmerRef) setDocumentNonBlocking(farmerRef, { locationConsent: 'granted', location: { latitude: position.coords.latitude, longitude: position.coords.longitude, updatedAt: new Date().toISOString() } }, { merge: true });
      if (firstUse) {
        try {
          const response = await fetch('https://nominatim.openstreetmap.org/reverse?format=json&lat=' + position.coords.latitude + '&lon=' + position.coords.longitude, { signal: AbortSignal.timeout(10000) });
          const data = response.ok ? await response.json() : null;
          if (!current()) return;
          const suggestion = stateLanguageMap[data?.address?.state ?? data?.address?.province];
          if (suggestion && !confirmed.current) { setSuggestedLanguage(suggestion); setLanguageState(suggestion); setStep('suggestion'); }
          else if (!confirmed.current) setStep('language');
        } catch { if (current() && !confirmed.current) setStep('language'); }
      }
      if (current()) setSaving(false);
    }, denied, { timeout: 10000, maximumAge: 300000 });
  }, [user?.uid, farmerRef, t, toast]);

  const saveProfile = async () => {
    if (!farmerRef || saving) { toast({ variant: 'destructive', title: t('Error'), description: t('The app could not prepare your private storage. Check your connection and try again.') }); return; }
    const uid = user?.uid;
    setSaving(true);
    try {
      await setDoc(farmerRef, { name: name.trim(), nameConfirmedBy: user?.uid, preferredLanguage: language, profileCompletedAt: new Date().toISOString() }, { merge: true });
      if (owner.current === uid) setStep('permissions');
    } catch {
      if (owner.current === uid) toast({ variant: 'destructive', title: t('Error'), description: t('Your farm information was not saved. Check your connection and try again.') });
    }
    finally { if (owner.current === uid) setSaving(false); }
  };

  const preparePermissions = async () => {
    if (saving) return;
    const uid = user?.uid;
    setSaving(true);
    if (permissions.geolocation === 'prompt') requestLocation();
    if (permissions.microphone !== 'denied' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach(track => track.stop());
        if (owner.current === uid) {
          setPermissions(current => ({ ...current, microphone: 'granted' }));
          if (farmerRef) setDocumentNonBlocking(farmerRef, { microphoneConsent: 'granted' }, { merge: true });
        }
      } catch {
        if (owner.current === uid) {
          setPermissions(current => ({ ...current, microphone: 'denied' }));
          if (farmerRef) setDocumentNonBlocking(farmerRef, { microphoneConsent: 'denied' }, { merge: true });
        }
      }
    }
    if (owner.current === uid) { setSaving(false); setStep('crop'); }
  };

  const finishCropSetup = async (choice: 'current' | 'choose' | 'skip') => {
    if (!farmerRef || saving) return;
    const uid = user?.uid;
    setSaving(true);
    try {
      await setDoc(farmerRef, { cropSetupChoice: choice, cropSetupCompletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, { merge: true });
      if (owner.current !== uid) return;
      setStep('done');
      if (choice !== 'skip' && typeof window !== 'undefined') window.location.assign(`/business?setup=${choice}`);
    } catch {
      if (owner.current === uid) toast({ variant: 'destructive', title: t('Error'), description: t('Crop choice could not be saved. Check your connection and try again.') });
    } finally {
      if (owner.current === uid) setSaving(false);
    }
  };

  if (authError || profileError) return <div role="alert" className="p-8">{(authError && t(authError)) || t('Your farm information could not be loaded. Check your connection and try again.')}<Button onClick={() => window.location.reload()}>{t("Retry")}</Button></div>;
  if (step === 'loading' || hydrated.current !== user?.uid) return <div role="status" className="p-8">{t("Connecting to your farmer profile…")}</div>;
  return <LocationContext.Provider value={{ location, context, language, languageConfig, setLanguage: persistLanguage, requestLocation, setManualLocation, permissionState: permissions, t }}>
    <span className="sr-only" data-testid="onboarding-state" data-step={step} data-language={language}>{step}</span>
    <AlertDialog open={step === 'welcome'}><AlertDialogContent className="max-w-md rounded-[2.5rem] border-none shadow-2xl p-10"><AlertDialogHeader className="items-center text-center"><Sparkles className="h-12 w-12 text-primary mb-4"/><AlertDialogTitle className="text-3xl font-black">{t("Smart Crop Advisory")}</AlertDialogTitle><AlertDialogDescription className="text-lg">{t("With your permission, location can suggest a suitable language and provide local weather. You will confirm the language before entering your profile.")}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="gap-3"><Button disabled={saving} variant="outline" onClick={() => setStep('language')} className="h-14 rounded-2xl font-bold">{t('Choose Language')}</Button><AlertDialogAction disabled={saving} onClick={e => { e.preventDefault(); requestLocation(); }} className="h-14 rounded-2xl font-black">{t('Use my location')}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={step === 'language'}><AlertDialogContent className="max-w-md rounded-[2.5rem] p-10"><AlertDialogHeader><AlertDialogTitle className="text-2xl font-black">{t("Choose Language")}</AlertDialogTitle><AlertDialogDescription>{t("Your preference is saved and can be changed later.")}</AlertDialogDescription></AlertDialogHeader><Select value={language} onValueChange={setLanguageState}><SelectTrigger data-testid="onboarding-language-select" className="h-14 rounded-2xl"><SelectValue /></SelectTrigger><SelectContent>{languages.map(l => <SelectItem key={l.code} value={l.code}>{l.nativeName}</SelectItem>)}</SelectContent></Select><AlertDialogFooter><AlertDialogAction onClick={() => { persistLanguage(language); setStep('profile'); }} className="w-full h-14 rounded-2xl font-black">{t("Save language")}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={step === 'profile'}><AlertDialogContent className="max-w-md rounded-[2.5rem] p-10"><AlertDialogHeader className="items-center text-center"><User className="h-10 w-10 text-primary mb-2"/><AlertDialogTitle className="text-2xl font-black">{t("Welcome")}</AlertDialogTitle><AlertDialogDescription>{t('Use a first name or nickname. Farmers can share a name and still have separate profiles. This field is optional.')}</AlertDialogDescription></AlertDialogHeader><Label htmlFor="farmer-name">{t("Full Name")}</Label><Input id="farmer-name" autoComplete="nickname" value={name} onChange={e => setName(e.target.value)} className="h-14 rounded-2xl"/><AlertDialogFooter><AlertDialogAction disabled={saving} onClick={e => { e.preventDefault(); void saveProfile(); }} className="w-full h-14 rounded-2xl font-black">{t("Continue")}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={step === 'permissions'}><AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-[2.5rem] p-5 sm:p-8"><AlertDialogHeader className="items-center text-center"><MapPin className="h-10 w-10 text-primary mb-2"/><AlertDialogTitle className="text-2xl font-black">{t('Set up optional features')}</AlertDialogTitle><AlertDialogDescription>{t('You can use the app without these permissions and enable them later.')}</AlertDialogDescription></AlertDialogHeader><div className="space-y-3 text-sm"><p>{t('Location helps provide local weather. You can enter a location manually if access is denied.')}</p><p>{t('Microphone access lets you speak a question. Your recognized text stays editable before sending.')}</p><p>{t('Camera or image access is requested only when you choose a plant image for diagnosis.')}</p></div><AlertDialogFooter className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:space-x-0"><Button variant="ghost" disabled={saving} onClick={() => setStep('crop')} className="h-auto min-h-12 min-w-0 w-full whitespace-normal break-words px-4 py-3 text-center leading-snug">{t('Continue without setup')}</Button><AlertDialogAction disabled={saving} onClick={e => { e.preventDefault(); void preparePermissions(); }} className="h-auto min-h-12 min-w-0 w-full whitespace-normal break-words px-4 py-3 text-center leading-snug">{saving && <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin"/>}{t('Set up location and microphone')}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={step === 'crop'}><AlertDialogContent className="max-w-md rounded-[2.5rem] p-10"><AlertDialogHeader className="items-center text-center"><Leaf className="h-10 w-10 text-primary mb-2"/><AlertDialogTitle className="text-2xl font-black">{t('Are you currently growing a crop?')}</AlertDialogTitle><AlertDialogDescription>{t('Choose what you want to do next. You can change this later.')}</AlertDialogDescription></AlertDialogHeader><div className="grid gap-3"><Button disabled={saving} onClick={() => void finishCropSetup('current')} className="h-14 rounded-2xl font-black">{t('Yes, I am growing a crop')}</Button><Button disabled={saving} variant="outline" onClick={() => void finishCropSetup('choose')} className="h-14 rounded-2xl font-black">{t('Help me choose a crop')}</Button><Button disabled={saving} variant="ghost" onClick={() => void finishCropSetup('skip')} className="h-12 rounded-2xl font-bold">{t('Not now')}</Button></div></AlertDialogContent></AlertDialog>
    <AlertDialog open={step === 'suggestion'}><AlertDialogContent className="max-w-md rounded-[2.5rem] p-10"><AlertDialogHeader><Languages className="h-10 w-10 text-primary mb-2"/><AlertDialogTitle className="text-2xl font-black">{t('Continue in {language}?').replace('{language}', getLanguage(suggestedLanguage).nativeName)}</AlertDialogTitle><AlertDialogDescription>{t('Your preference is saved and can be changed later.')}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter className="gap-3"><Button variant="outline" onClick={() => setStep('language')}>{t('Choose another language')}</Button><AlertDialogAction onClick={() => { persistLanguage(suggestedLanguage || language); setStep('profile'); }}>{t('Continue')}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <FirebaseErrorListener />
    <React.Fragment key={user?.uid ?? 'signed-out'}>{children}</React.Fragment>
  </LocationContext.Provider>;
}
