'use client';
import Image from 'next/image';
import businessImage from '../../../public/images/module-business.webp';
import { areaToAcres } from '@/lib/farmer';
import { saveCropSession, activateCropSession } from '@/firebase/farmer-writes';
import { isSessionPermissionError, reportSessionPermissionError } from '@/firebase/session-errors';
import { localizedLabel } from '@/lib/localized-label';
import { useFarmer } from '@/hooks/use-farmer';

import { useState, useTransition, useEffect, useRef, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useLocationContext } from '@/components/features/permissions-manager';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useFirestore, useUser, useDoc, useMemoFirebase, useCollection } from '@/firebase';
import { doc, collection, setDoc } from 'firebase/firestore';
import { addDocumentNonBlocking, setDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { 
  TrendingUp, 
  MapPin, 
  Store, 
  Users, 
  Loader2, 
  Sparkles, 
  History, 
  Leaf,
  ArrowUpRight,
  ExternalLink,
  BarChart3
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { buyerChannelsFor, exportInformationSites, marketInformationSites } from '@/lib/market-sources';
import { financialOutcome, formatInr, formatInrRange, formatInrRangePerUnit } from '@/lib/formatting';
import { businessDraftStatus, createBusinessEstimateSnapshot, loadBusinessEstimateSnapshot, saveBusinessEstimateSnapshot } from '@/lib/business-estimate-state';
import { resolveCropIdentity, searchableCrops } from '@/lib/crops';
import type { CostBasis, OrchardStatus, PriceUnit, YieldUnit } from '@/lib/crop-planning';
import { indiaRegions, resolveIndiaRegion, districtSuggestions } from '@/lib/india-regions';
import type { ExpenseDraft } from '@/lib/budget-reference-engine';
import { HistoricalInvestment } from '@/components/features/historical-investment';
import { HarvestSaleCalculator } from '@/components/features/harvest-sale-calculator';
import { SaleOutcome } from '@/components/features/sale-outcome';
import { RegionalCostComparison } from '@/components/features/regional-cost-comparison';
import { BudgetDetails, ExpenseEditor } from '@/components/features/budget-details';
import { planningReferencesFor } from '@/lib/crop-references';

const FinancialComparisonChart = dynamic(() => import('@/components/features/financial-comparison-chart').then(module => module.FinancialComparisonChart), { ssr: false });

export default function BusinessPage() {
  const { t, language, context, languageConfig } = useLocationContext();
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [insights, setInsights] = useState<any>(null);
  const [mounted, setMounted] = useState(false);
  const [formOwnerUid, setFormOwnerUid] = useState<string | null>(null);
  const [setupMode, setSetupMode] = useState<'current' | 'choose' | null>(null);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const currentUid = useRef(user?.uid);
  currentUid.current = user?.uid;

  // Farmer profile doc
  const farmerRef = useMemoFirebase(() => (user && firestore ? doc(firestore, 'farmers', user.uid) : null), [user, firestore]);
  const { farmer: farmerData, profile, session, isLoading: farmerLoading } = useFarmer();
  const hydratedSource = useRef<string | null>(null);
  const savingDraft = useRef(false);
  useEffect(() => { savingDraft.current = false; setInsights(null); }, [user?.uid]);

  const sessionsRef = useMemoFirebase(() => user && profile?.activeCropSessionId ? collection(firestore, 'farmers', user.uid, 'crop_sessions') : null, [user, firestore, profile?.activeCropSessionId]);
  const { data: sessions } = useCollection(sessionsRef);

  // Yield records history
  const yieldRecordsRef = useMemoFirebase(() => (user && firestore ? collection(firestore, 'farmers', user.uid, 'yield_records') : null), [user, firestore]);
  const { data: yieldRecords } = useCollection(yieldRecordsRef);

  const [formState, setFormState] = useState({
    cropName: '',
    variety: '',
    landSize: '',
    sowingDate: '',
    unit: 'acre' as 'acre' | 'hectare', soilType: '', irrigationAvailability: '', previousCrop: '', budget: '', rainfall: '', farmLocation: '',
    expectedYield: '', yieldUnit: 'quintal-per-acre' as YieldUnit, sellingPrice: '', priceUnit: 'inr-per-quintal' as PriceUnit,
    cultivationCost: '', costBasis: 'total-cycle' as CostBasis, orchardStatus: '' as OrchardStatus | '', orchardAgeYears: '', yieldSourceId: '',
    state: '', district: '', season: '', method: 'unspecified', referenceComponentOverrides:{} as Record<string,number>, referenceOverrideSourceId:'', establishmentCost:'', financingCost:'', expenses: {} as ExpenseDraft, expenseMode: 'aggregate' as 'aggregate' | 'components', durationDays: '', scenarioVariationPercent: '',
  });

  useEffect(() => {
    setMounted(true);
    const mode = new URLSearchParams(window.location.search).get('setup');
    setSetupMode(mode === 'current' || mode === 'choose' ? mode : null);
  }, []);
  useEffect(() => {
    if (!user || farmerLoading || savingDraft.current) return;
    const source = `${user.uid}:${session?.id ?? 'profile'}`;
    if (hydratedSource.current === source) return;
    const firstVisitForUid = !hydratedSource.current?.startsWith(`${user.uid}:`);
    const draft = firstVisitForUid ? loadBusinessEstimateSnapshot(user.uid) : null;
    hydratedSource.current = source;
    setFormOwnerUid(user.uid);
    const current = draft ? { crop: draft.originalCropInput ?? draft.crop, farmArea: draft.area, farmAreaUnit: draft.areaUnit, planningAssumptions: draft.estimate.farmerInputs, budgetContext:draft.budgetContext, variety: '', sowingDate: '' } : session ?? profile?.activeCropSession;
    setFormState({
      cropName: current?.crop ?? profile?.intendedCrop ?? '', variety: current?.variety ?? '',
      landSize: String(current?.farmArea ?? profile?.farmArea ?? profile?.landSize ?? ''),
      unit: current?.farmAreaUnit ?? profile?.farmAreaUnit ?? 'acre', sowingDate: current?.sowingDate ?? '',
      soilType: profile?.soilType ?? '', irrigationAvailability: profile?.irrigationAvailability ?? '',
      previousCrop: profile?.previousCrops?.join(', ') ?? '', budget: String(profile?.budget ?? ''),
      rainfall: String(profile?.seasonalRainfall ?? ''), farmLocation: draft?.farmLocation ?? profile?.farmLocation ?? '',
      expectedYield: String(current?.planningAssumptions?.yieldPerArea ?? ''), yieldUnit: current?.planningAssumptions?.yieldUnit ?? 'quintal-per-acre',
      sellingPrice: String(current?.planningAssumptions?.sellingPrice ?? ''), priceUnit: current?.planningAssumptions?.priceUnit ?? 'inr-per-quintal',
      cultivationCost: String(current?.planningAssumptions?.cultivationCost ?? ''), costBasis: current?.planningAssumptions?.costBasis ?? 'total-cycle',
      orchardStatus: current?.planningAssumptions?.orchardStatus ?? '', orchardAgeYears: String(current?.planningAssumptions?.orchardAgeYears ?? ''), yieldSourceId: current?.planningAssumptions?.yieldSourceId ?? '',
      state:current?.budgetContext?.state ?? resolveIndiaRegion(profile?.farmLocation).canonical ?? '', district:current?.budgetContext?.district ?? '', season:current?.budgetContext?.season ?? '', method:current?.budgetContext?.method ?? 'unspecified',
      referenceComponentOverrides:current?.planningAssumptions?.referenceComponentOverrides ?? {}, referenceOverrideSourceId:current?.planningAssumptions?.referenceOverrideSourceId ?? '', establishmentCost:String(current?.planningAssumptions?.establishmentCost ?? ''), financingCost:String(current?.planningAssumptions?.financingCost ?? ''), expenses:current?.planningAssumptions?.expenses ?? {}, expenseMode:current?.planningAssumptions?.expenseMode ?? 'aggregate', durationDays:String(current?.planningAssumptions?.durationDays ?? ''), scenarioVariationPercent:String(current?.planningAssumptions?.scenarioVariationPercent ?? ''),
    });
  }, [session, profile, farmerLoading, user, isPending]);

  const budgetContext = useMemo(() => ({
    state: formState.state,
    district: formState.district,
    season: formState.season,
    method: formState.method,
    irrigation: formState.irrigationAvailability,
  }), [formState.state, formState.district, formState.season, formState.method, formState.irrigationAvailability]);

  const cropIdentity = useMemo(() => resolveCropIdentity(formState.cropName), [formState.cropName]);
  const orchardLabel=cropIdentity?.id==='mango'?'Mango orchard status':'Production stage';
  const noHarvestLabel=cropIdentity?.id==='mango'?'No immediate mango harvest is included for a new or non-bearing orchard.':'No immediate harvest is included for new or non-bearing perennial crops.';
  const planningAssumptions = useMemo(() => ({
    yieldPerArea: formState.expectedYield === '' ? undefined : Number(formState.expectedYield), yieldUnit: formState.yieldUnit,
    sellingPrice: formState.sellingPrice === '' ? undefined : Number(formState.sellingPrice), priceUnit: formState.priceUnit,
    cultivationCost: formState.cultivationCost === '' ? undefined : Number(formState.cultivationCost), costBasis: formState.costBasis,
    orchardStatus: formState.orchardStatus || undefined,
    orchardAgeYears: formState.orchardAgeYears === '' ? undefined : Number(formState.orchardAgeYears),
    yieldSourceId: formState.yieldSourceId || undefined,
    referenceComponentOverrides:formState.referenceComponentOverrides, referenceOverrideSourceId:formState.referenceOverrideSourceId, establishmentCost:formState.establishmentCost===''?undefined:Number(formState.establishmentCost), financingCost:formState.financingCost===''?undefined:Number(formState.financingCost), expenses:formState.expenses, expenseMode:formState.expenseMode, durationDays:formState.durationDays===''?undefined:Number(formState.durationDays), scenarioVariationPercent:formState.scenarioVariationPercent===''?undefined:Number(formState.scenarioVariationPercent),
  }), [formState.expectedYield, formState.yieldUnit, formState.sellingPrice, formState.priceUnit, formState.cultivationCost, formState.costBasis, formState.orchardStatus, formState.orchardAgeYears, formState.yieldSourceId, formState.expenses, formState.expenseMode, formState.durationDays, formState.scenarioVariationPercent, formState.referenceComponentOverrides, formState.referenceOverrideSourceId, formState.establishmentCost, formState.financingCost]);

  const calculateAndPublish = useCallback(() => {
    if (!user) return null;
    try {
      const snapshot = createBusinessEstimateSnapshot({ uid: user.uid, crop: formState.cropName, area: Number(formState.landSize), areaUnit: formState.unit, irrigationAvailability: formState.irrigationAvailability || profile?.irrigationAvailability, assumptions: planningAssumptions, farmLocation: formState.farmLocation || profile?.farmLocation, budgetContext:{state:formState.state,district:formState.district,season:formState.season,method:formState.method,irrigation:formState.irrigationAvailability} });
      const result = { ...snapshot.estimate, yieldAnalysis: 'Illustrative reference yield, not a measured or guaranteed harvest.', marketMessage: 'Live market prices are not loaded. Use the official links below to check current mandi prices.' };
      setInsights(result);
      saveBusinessEstimateSnapshot(snapshot);
      return result;
    } catch { return null; }
  }, [formState.cropName, formState.landSize, formState.unit, formState.irrigationAvailability, planningAssumptions, formState.farmLocation, profile?.farmLocation, profile?.irrigationAvailability, user, formState.state, formState.district, formState.season, formState.method]);

  const draftStatus = businessDraftStatus({ crop: formState.cropName, area: formState.landSize, areaUnit: formState.unit, assumptions: planningAssumptions });
  const draftMessage = draftStatus === 'empty-crop'
    ? t('No crop selected yet')
    : draftStatus === 'needs-assumptions'
      ? t('Add the missing planning assumptions below to complete this estimate.')
      : draftStatus === 'invalid-area'
        ? t('Enter a valid land area to calculate an estimate.')
        : '';

  useEffect(() => {
    if (draftStatus === 'empty-crop' || draftStatus === 'invalid-area') { setInsights(null); return; }
    if (!calculateAndPublish()) setInsights(null);
  }, [calculateAndPublish, draftStatus, user?.uid]);

  const handleStartSession = () => {
    if (!user || isPending) return;
    if (cropIdentity?.clarificationOptions) { toast({ title: t('Which crop do you mean?') }); return; }
    const uid = user.uid;
    const submittedDraft = { ...formState };
    const estimate = draftStatus !== 'empty-crop' && draftStatus !== 'invalid-area' ? calculateAndPublish() : null;
    if (!formState.cropName.trim() || draftStatus === 'invalid-area') {
      toast({ variant: 'destructive', title: t('Error'), description: draftMessage || t('Profit estimation failed. Please review the crop and area.') });
      return;
    }
    savingDraft.current = true;
    startTransition(async () => {
      try {
        await saveCropSession(firestore, uid, { crop: formState.cropName, cropId: estimate?.identity?.id, cropOriginalInput: formState.cropName.trim(), planningAssumptions, budgetContext:{state:formState.state,district:formState.district,season:formState.season,method:formState.method,irrigation:formState.irrigationAvailability}, variety: formState.variety, farmArea: Number(formState.landSize), farmAreaUnit: formState.unit, sowingDate: formState.sowingDate });
        if (currentUid.current !== uid) return;
        setSetupMode(null);
        window.history.replaceState(null, '', '/business');
        toast({ title: t('Success'), description: t('Crop saved and selected.') });
      } catch (e) {
        if (currentUid.current !== uid) return;
        // Firestore applies a batch optimistically and then rolls it back when
        // the deployed rules deny the session document. Keep the submitted
        // deterministic draft/result visible through that rollback.
        hydratedSource.current = `${uid}:${session?.id ?? 'profile'}`;
        setFormState(submittedDraft);
        calculateAndPublish();
        if (isSessionPermissionError(e)) toast({ variant: 'destructive', title: t('Saving unavailable'), description: t('Your estimate is shown, but this crop could not be saved. You can continue using the estimate and try saving again later.') });
        else if (!reportSessionPermissionError(e, uid)) toast({ variant: 'destructive', title: t('Error'), description: e instanceof Error ? t(e.message) : t('The crop was not saved. Check the details and try again.') });
      } finally { savingDraft.current = false; }
    });
  };

  const saveFarmDetails = async () => {
    if (!farmerRef || !user) return;
    const uid = user.uid;
    try {
      areaToAcres(Number(formState.landSize), formState.unit);
      const budget = formState.budget === '' ? null : Number(formState.budget);
      const rainfall = formState.rainfall === '' ? null : Number(formState.rainfall);
      if ([budget, rainfall].some(v => v !== null && (!Number.isFinite(v) || v < 0))) throw new Error(t("Budget and rainfall must be nonnegative numbers."));
      await setDoc(farmerRef, { farmArea: Number(formState.landSize), farmAreaUnit: formState.unit, soilType: formState.soilType, irrigationAvailability: formState.irrigationAvailability, previousCrops: formState.previousCrop.split(',').map(v => v.trim()).filter(Boolean), budget, seasonalRainfall: rainfall, farmLocation: formState.farmLocation }, { merge: true });
      if (currentUid.current === uid) toast({ title: t('Success'), description: t("Farm details saved. Confirm the crop below if you want to change the active crop or area.") });
    } catch (e) {
      if (currentUid.current === uid) toast({ variant: 'destructive', title: t('Error'), description: e instanceof Error ? t(e.message) : t("Farm details were not saved.") });
    }
  };

  const handleCompare = () => {
    if (!formState.landSize || !Number.isFinite(Number(formState.landSize)) || Number(formState.landSize) <= 0) {
      toast({ variant: 'destructive', title: t('Error'), description: t('Enter farm area to see suitable crops.') });
      return;
    }
    setComparisonOpen(true);
    window.requestAnimationFrame(() => document.getElementById('crop-budget-comparison')?.scrollIntoView({ block: 'start' }));
  };

  const chooseComparisonCrop = (cropName: string) => {
    setFormState(previous => ({
      ...previous, cropName, variety: '', expectedYield: '', sellingPrice: '', cultivationCost: '',
      yieldSourceId: '', orchardStatus: '', orchardAgeYears: '', expenses: {}, expenseMode: 'aggregate',
      establishmentCost: '', financingCost: '', durationDays: '', referenceComponentOverrides: {}, referenceOverrideSourceId: '',
    }));
  };

  useEffect(() => {
    if (mounted && formOwnerUid && window.location.hash === '#market-intelligence') {
      document.getElementById('market-intelligence')?.scrollIntoView();
    }
  }, [mounted, formOwnerUid]);

  const handleFetchInsights = async () => {
    try {
      if (draftStatus === 'empty-crop' || draftStatus === 'invalid-area') throw new Error(draftMessage);
      if (!calculateAndPublish()) throw new Error('Profit estimation failed. Please review the crop and area.');
    }
    catch (error) {
      setInsights(null);
      toast({ variant: 'destructive', title: t('Error'), description: t(error instanceof Error ? error.message : 'Profit estimation failed. Please review the crop and area.') });
    }
  };

  if (!mounted || !user || formOwnerUid !== user.uid) return null;

  const hasCompleteFinancials = insights && [insights.totalCostMin, insights.totalCostMax, insights.revenueMin, insights.revenueMax, insights.profitMin, insights.profitMax].every(Number.isFinite);
  const farmerAssumptions = insights?.basis !== 'project-reference';
  const sellingPriceLabel = insights?.basis === 'project-reference' ? 'Reference selling-price range' : 'Expected selling price';
  const comparisonData = hasCompleteFinancials ? [
    { name: t('Investment'), value: Math.round((insights.totalCostMin + insights.totalCostMax) / 2) },
    { name: t('Expected revenue'), value: Math.round((insights.revenueMin + insights.revenueMax) / 2) },
    { name: insights.profitMax < 0 ? t('Expected loss') : t('Expected profit'), value: Math.round((insights.profitMin + insights.profitMax) / 2) },
  ] : [];
  const yieldLabel=hasCompleteFinancials ? insights.totalYieldMin.toLocaleString(languageConfig.locale,{maximumFractionDigits:2})+(insights.totalYieldMax!==insights.totalYieldMin?' – '+insights.totalYieldMax.toLocaleString(languageConfig.locale,{maximumFractionDigits:2}):'') : '';
  const roiLabel=Number.isFinite(insights?.roiMin) ? insights.roiMin.toLocaleString(languageConfig.locale)+(insights.roiMax!==insights.roiMin?' – '+insights.roiMax.toLocaleString(languageConfig.locale):'')+'%' : t('Not available');
  const marketLocation = [formState.district, formState.state].filter(Boolean).join(', ') || formState.farmLocation || profile?.farmLocation || context || '';
  const marketCrop = cropIdentity?.clarificationOptions ? '' : cropIdentity?.canonicalName ?? formState.cropName.trim();
  const buyerChannels = buyerChannelsFor({ crop: marketCrop, location: marketLocation });
  const outcome = hasCompleteFinancials ? financialOutcome(insights.profitMin, insights.profitMax, languageConfig.locale) : null;
  const outcomeLabel = outcome?.kind === 'loss' ? 'Expected loss / ROI' : outcome?.kind === 'mixed' ? 'Potential result' : outcome?.kind === 'neutral' ? 'Break-even' : 'Expected profit / ROI';

  return (
    <div className="w-full min-w-0 p-4 md:p-8 space-y-8 max-w-7xl mx-auto bg-background/50 min-h-full">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-black font-headline tracking-tight">{t('Farm Business')}</h1>
          <p className="text-muted-foreground text-lg">{t('Plan your season, predict yields, and connect with buyers.')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Image src={businessImage} alt={t('Farm Business')} width={168} height={112} className="rounded-2xl aspect-[3/2] object-cover" />
          <Badge variant="outline" className="px-3 py-2 flex items-center gap-2 bg-white/50 rounded-xl">
            <MapPin className="h-4 w-4 text-primary" />
            {[formState.district, formState.state && t(formState.state)].filter(Boolean).join(', ') || context?.split(',')[0] || profile?.farmLocation || t("Location not provided")}
          </Badge>
        </div>
      </header>

      {setupMode && <Card className="border-primary/20 bg-primary/5 rounded-3xl p-5"><p className="font-bold">{setupMode === 'choose' ? t('Add the details you know, then compare a few suitable crops.') : t('Enter the crop you are growing and your land area. Other details can be added later.')}</p></Card>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="min-w-0 lg:col-span-4 space-y-6">
          <Card className="border-none shadow-xl rounded-3xl overflow-hidden">
            <CardHeader className="bg-primary p-8 text-white">
              <CardTitle className="flex items-center gap-3 text-2xl font-black">
                <Leaf className="h-6 w-6" />
                {t('Your crop')}
              </CardTitle>
              <CardDescription className="text-white/80">{t('Tell us about your next cultivation.')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6 p-8 pt-10">
              <div className="space-y-2">
                <Label className="text-xs font-black uppercase text-muted-foreground">{t('What are you growing?')}</Label>
                <Input 
                  list="planning-crops"
                  aria-label={t('What are you growing?')}
                  value={formState.cropName} 
                  onChange={e => setFormState({...formState, cropName: e.target.value})}
                  placeholder={t("e.g. Maize, Basmati Rice")}
                  className="bg-muted/30 border-none h-12 text-lg font-bold focus-visible:ring-primary"
                />
                <datalist id="planning-crops">{searchableCrops.map(crop => <option key={crop.id} value={t(crop.canonicalName)}>{t(crop.canonicalName)}</option>)}</datalist>
              </div>
              <div className="space-y-2">
                <div className="space-y-2">
                  <Label className="text-xs font-black uppercase text-muted-foreground">{t('Total Land')} ({t(formState.unit)})</Label>
                  <Input 
                    type="number"
                    value={formState.landSize} 
                    onChange={e => setFormState({...formState, landSize: e.target.value})}
                    placeholder={t("e.g. 5")}
                    className="bg-muted/30 border-none h-12"
                  />
                </div>
              </div>
              <Label>{t("Area unit")}</Label><select aria-label={t("Area unit")} className="w-full p-3 rounded-xl bg-muted" value={formState.unit} onChange={e => setFormState({ ...formState, unit: e.target.value as 'acre' | 'hectare' })}><option value="acre">{t("Acres")}</option><option value="hectare">{t("Hectares")}</option></select>
              <Label htmlFor="budget-state">{t('State / union territory')}</Label><select id="budget-state" className="w-full p-3 rounded-xl bg-muted" value={formState.state} onChange={e=>setFormState({...formState,state:e.target.value,district:''})}><option value="">{t('Location not provided')}</option>{indiaRegions.map(state=><option key={state} value={state}>{t(state)}</option>)}</select>
              <Label htmlFor="budget-district">{t('District (optional)')}</Label><Input id="budget-district" list="budget-districts" value={formState.district} onChange={e=>setFormState({...formState,district:e.target.value})}/><datalist id="budget-districts">{(districtSuggestions[formState.state] ?? []).map(d=><option key={d} value={d}/>)}</datalist>
              <details className="border rounded-xl p-4"><summary>{t('Season and production system')}</summary><div className="space-y-3 pt-3"><Label htmlFor="budget-season">{t('Season')}</Label><select id="budget-season" className="w-full p-3 bg-muted rounded-xl" value={formState.season} onChange={e=>setFormState({...formState,season:e.target.value})}>{['','kharif','rabi','zaid','autumn','winter','summer','annual'].map(v=><option key={v} value={v}>{t(v || 'Not specified')}</option>)}</select><Label htmlFor="budget-method">{t('Cultivation method')}</Label><select id="budget-method" className="w-full p-3 bg-muted rounded-xl" value={formState.method} onChange={e=>setFormState({...formState,method:e.target.value})}>{['unspecified','open-field','organic','protected'].map(v=><option key={v} value={v}>{t(v)}</option>)}</select></div></details>
              {cropIdentity?.clarificationOptions && <div className="space-y-2"><p>{t('Which crop do you mean?')}</p><div className="flex flex-wrap gap-2">{cropIdentity.clarificationOptions.map(crop => <Button key={crop} variant="outline" type="button" onClick={() => setFormState({ ...formState, cropName: crop })}>{t(crop)}</Button>)}</div></div>}
              {cropIdentity && <details open={draftStatus === 'needs-assumptions' || cropIdentity.kind === 'perennial' || insights?.missingInputs?.length > 0} className="rounded-2xl border p-4">
                <summary className="font-bold cursor-pointer">{t('Your planning assumptions')}</summary>
                <div className="space-y-4 pt-4">
                  <p className="text-sm">{t('Enter local values you expect. These are your assumptions, not live market prices.')}</p>
                  {planningReferencesFor(cropIdentity.id).map(reference => <details key={reference.id} className="text-sm border rounded-xl p-3">
                    <summary className="cursor-pointer">{reference.source} — {t('Reference estimate')}</summary>
                    <p className="mt-2">{t('Historical model; not current local yield or market prices.')}</p>
                    <p>{t('Reference year')}: {reference.publicationYear ?? t('Undocumented')}</p>
                    <a className="underline" href={reference.url} target="_blank" rel="noopener noreferrer">{t('Open official site')}</a>
                    {reference.yield && formState.orchardStatus === 'bearing' && Number(formState.orchardAgeYears) >= 6 && <Button type="button" variant="outline" className="mt-3 h-auto whitespace-normal" onClick={() => setFormState({ ...formState, expectedYield: String(reference.yield!.value), yieldUnit: reference.yield!.unit, yieldSourceId: reference.id })}>{t('Use historical yield as an editable assumption')}</Button>}
                  </details>)}
                  {cropIdentity.kind === 'perennial' && <>
                    <Label htmlFor="orchard-status">{t(orchardLabel)}</Label>
                    <select id="orchard-status" className="w-full p-3 rounded-xl bg-muted" value={formState.orchardStatus} onChange={e => setFormState({ ...formState, orchardStatus: e.target.value as OrchardStatus })}>
                      <option value="">{t('Select orchard status')}</option><option value="new">{t('New orchard / establishment')}</option><option value="non-bearing">{t('Existing orchard, not bearing')}</option><option value="bearing">{t('Existing bearing orchard')}</option>
                    </select>
                    <Label htmlFor="orchard-age">{t('Orchard age (years)')}</Label><Input id="orchard-age" type="number" min="0" value={formState.orchardAgeYears} onChange={e => setFormState({ ...formState, orchardAgeYears: e.target.value })}/>
                  </>}
                  {(cropIdentity.kind !== 'perennial' || formState.orchardStatus === 'bearing') && <>
                    <Label htmlFor="planning-yield">{t('Expected yield per area')}</Label><Input id="planning-yield" type="number" min="0" value={formState.expectedYield} onChange={e => setFormState({ ...formState, expectedYield: e.target.value, yieldSourceId: '' })}/>
                    <select aria-label={t('Yield unit')} className="w-full p-3 rounded-xl bg-muted" value={formState.yieldUnit} onChange={e => setFormState({ ...formState, yieldUnit: e.target.value as YieldUnit })}>{(['kg-per-acre','quintal-per-acre','kg-per-hectare','quintal-per-hectare','tonne-per-hectare'] as const).map(unit => <option key={unit} value={unit}>{t(unit)}</option>)}</select>
                    <Label htmlFor="planning-price">{t('Expected selling price')}</Label><Input id="planning-price" type="number" min="0" value={formState.sellingPrice} onChange={e => setFormState({ ...formState, sellingPrice: e.target.value })}/>
                    <select aria-label={t('Price unit')} className="w-full p-3 rounded-xl bg-muted" value={formState.priceUnit} onChange={e => setFormState({ ...formState, priceUnit: e.target.value as PriceUnit })}><option value="inr-per-kg">{t('inr-per-kg')}</option><option value="inr-per-quintal">{t('inr-per-quintal')}</option></select>
                  </>}
                  <Label htmlFor="expense-mode">{t('Expense entry')}</Label><select id="expense-mode" className="w-full p-3 bg-muted rounded-xl" value={formState.expenseMode} onChange={e=>setFormState({...formState,expenseMode:e.target.value as 'aggregate'|'components'})}><option value="aggregate">{t('Aggregate cost')}</option><option value="components">{t('Expense breakdown')}</option></select>
                  {formState.expenseMode==='components' && <ExpenseEditor value={formState.expenses} onChange={expenses=>setFormState({...formState,expenses})} t={t}/>}
                  <Label htmlFor="planning-cost">{t('Applicable cultivation cost')}</Label><Input id="planning-cost" disabled={formState.expenseMode==='components'} type="number" min="0" value={formState.cultivationCost} onChange={e => setFormState({ ...formState, cultivationCost: e.target.value })}/>
                  <select aria-label={t('Cost basis')} className="w-full p-3 rounded-xl bg-muted" value={formState.costBasis} onChange={e => setFormState({ ...formState, costBasis: e.target.value as CostBasis })}>{(['total-cycle','per-acre','per-hectare'] as const).map(unit => <option key={unit} value={unit}>{t(unit)}</option>)}</select>
                  <Label htmlFor="budget-establishment">{t('Establishment cost')}</Label><Input id="budget-establishment" type="number" min="0" value={formState.establishmentCost} onChange={e=>setFormState({...formState,establishmentCost:e.target.value})}/><Label htmlFor="budget-finance">{t('Financing costs')}</Label><Input id="budget-finance" type="number" min="0" disabled={!!insights?.regionalReference && formState.cultivationCost==='' && formState.expenseMode==='aggregate'} value={formState.financingCost} onChange={e=>setFormState({...formState,financingCost:e.target.value})}/><Label htmlFor="budget-duration">{t('Planning duration (days)')}</Label><Input id="budget-duration" type="number" min="1" value={formState.durationDays} onChange={e=>setFormState({...formState,durationDays:e.target.value})}/><Label htmlFor="budget-variation">{t('Sensitivity variation (%)')}</Label><Input id="budget-variation" type="number" min="0" max="100" value={formState.scenarioVariationPercent} onChange={e=>setFormState({...formState,scenarioVariationPercent:e.target.value})}/>
                  <p className="text-xs text-muted-foreground">{t('Include all applicable costs once. Do not add the same establishment cost again as an annual cost.')}</p>
                </div>
              </details>}
              <details className="rounded-2xl border p-4 space-y-4">
                <summary className="cursor-pointer font-black">{t('Improve estimate')}</summary>
                <div className="space-y-4 pt-4">
                  <div><Label>{t('Variety (Optional)')}</Label><Input value={formState.variety} onChange={e => setFormState({...formState, variety: e.target.value})} placeholder={t("e.g. Hybrid-X2")}/></div>
                  <div><Label>{t('Sowing Date')}</Label><Input type="date" value={formState.sowingDate} onChange={e => setFormState({...formState, sowingDate: e.target.value})}/></div>
                  {([['soilType', 'Soil type'], ['irrigationAvailability', 'Irrigation availability (e.g. rainfed, canal)'], ['previousCrop', 'Previous crops (comma separated)'], ['budget', 'Available budget (INR, optional)'], ['rainfall', 'Expected seasonal rainfall (mm, optional)'], ['farmLocation', 'Farm village / district']] as const).map(([key, label]) => <div key={key}><Label htmlFor={key}>{t(label)}</Label><Input id={key} value={formState[key]} onChange={e => setFormState({ ...formState, [key]: e.target.value })}/></div>)}
                  <Button type="button" variant="outline" onClick={saveFarmDetails}>{t("Confirm & save farm details")}</Button>
                </div>
              </details>
              {sessions && <div><Label>{t("Switch saved crop")}</Label><select aria-label={t("Switch saved crop")} value={session?.id ?? ''} className="w-full p-3 rounded-xl bg-muted" onChange={e => { const id = e.target.value; const uid = user?.uid; if (id && uid) startTransition(async () => { try { await activateCropSession(firestore, uid, id); } catch (err) { if (currentUid.current === uid && !reportSessionPermissionError(err, uid)) toast({ variant: 'destructive', title: t('Error'), description: err instanceof Error ? t(err.message) : t('The saved crop could not be selected. Please try again.') }); } }); }}><option value="">{t("Select a crop")}</option>{sessions.filter(s => s.farmerId === user?.uid).map(s => <option key={s.id} value={s.id}>{localizedLabel(s.crop, t)} — {s.farmArea.toLocaleString(languageConfig.locale)} {t(s.farmAreaUnit)} — {s.sowingDate ? new Date(s.sowingDate + 'T12:00:00').toLocaleDateString(languageConfig.locale) : t('Planned')}</option>)}</select></div>}
              <p className="text-sm text-muted-foreground">{t('The estimate uses the crop, area and unit currently entered above. Saving a crop is a separate step.')}</p>
              <div className="flex flex-col gap-3 pt-4">
                <Button disabled={isPending} onClick={handleStartSession} size="lg" className="w-full whitespace-normal min-h-14 h-auto py-3 bg-primary rounded-2xl font-black shadow-lg">
                  {t('Start Growing')}
                </Button>
                <Button onClick={handleCompare} variant="ghost" className="w-full whitespace-normal min-h-10 h-auto py-2 font-bold" disabled={isPending}>{t("Compare crop budgets")}</Button>
                <Button onClick={handleFetchInsights} variant="outline" className="w-full whitespace-normal min-h-14 h-auto py-3 rounded-2xl font-black border-primary text-primary hover:bg-primary/5" disabled={isPending}>
                  {isPending ? <Loader2 className="animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                  {t('Calculate estimate')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 lg:col-span-8 space-y-8">
          <RegionalCostComparison key={JSON.stringify(budgetContext)} area={Number(formState.landSize)} unit={formState.unit} context={budgetContext}
            plan={insights?.identity?.id === cropIdentity?.id ? insights : null} open={comparisonOpen} onToggle={setComparisonOpen} onChoose={chooseComparisonCrop}
            budget={formState.budget !== '' && Number.isFinite(Number(formState.budget)) && Number(formState.budget) >= 0 ? Number(formState.budget) : undefined}
            t={t} locale={languageConfig.locale} />
          <HistoricalInvestment plan={insights} t={t} locale={languageConfig.locale} />
          {insights && <BudgetDetails plan={insights} t={t} locale={languageConfig.locale} onReferenceChange={(key,value)=>{const overrides={...formState.referenceComponentOverrides};if(value===undefined)delete overrides[key];else overrides[key]=value;setFormState({...formState,referenceComponentOverrides:overrides,referenceOverrideSourceId:insights.regionalReference?.reference.id ?? ''});}}/>}
          {insights && !hasCompleteFinancials && <Card className="rounded-3xl p-6 space-y-4" data-testid="partial-crop-plan">
            <CardTitle>{localizedLabel(insights.identity.canonicalName, t)} — {t('Planning draft')}</CardTitle>
            {insights.missingInputs.length > 0 && <><p>{t('Add the missing planning assumptions below to complete this estimate.')}</p><ul className="list-disc pl-5">{insights.missingInputs.map((field: string) => <li key={field}>{t(({ cropClarification: 'Which crop do you mean?', orchardStatus: 'Mango orchard status', orchardAgeYears: 'Orchard age (years)', yieldPerArea: 'Expected yield per area', sellingPrice: 'Expected selling price', cultivationCost: 'Applicable cultivation cost' } as Record<string,string>)[field])}</li>)}</ul></>}
            {Number.isFinite(insights.totalCostMin) && <p>{t('Estimated investment')}: {formatInr(insights.totalCostMin, languageConfig.locale)}</p>}
            {Number.isFinite(insights.totalYieldMin) && <p>{t('Predicted Yield')}: {insights.totalYieldMin.toLocaleString(languageConfig.locale)} {t('Qtl')}</p>}
            {Number.isFinite(insights.revenueMin) && <p>{t('Expected revenue')}: {formatInr(insights.revenueMin, languageConfig.locale)}</p>}
            {!insights.immediateHarvestExpected && <p>{t(noHarvestLabel)}</p>}
            <p className="text-sm">{t(insights.historicalCostReference ? 'Historical model; not current local yield or market prices.' : insights.regionalReference?'Selling price is a farmer assumption, not a guaranteed harvest price.':'Farmer-provided assumptions. Saving is a separate step; the active crop is unchanged.')}</p>
          </Card>}
          {hasCompleteFinancials ? (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-8">
              <div className="grid md:grid-cols-2 gap-6">
                <Card className="border-none shadow-xl rounded-[2rem] bg-card p-6">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg flex items-center gap-2">
                      <BarChart3 className="h-5 w-5 text-primary" />
                      {t('Investment, revenue and return')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <FinancialComparisonChart data={comparisonData} label={t('Bar chart comparing estimated investment, expected revenue and expected profit or loss')} />
                  </CardContent>
                </Card>

                <Card className="border-none shadow-xl rounded-[2rem] bg-card p-6">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg flex items-center gap-2">
                      <ArrowUpRight className="h-5 w-5 text-accent" />
                      {t('Yield Analysis')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="bg-muted/30 p-4 rounded-2xl space-y-2">
                       <p className="text-xs font-black text-muted-foreground uppercase">{t('Predicted Yield')}</p>
                       <p className="text-3xl font-black text-primary">{yieldLabel} <span className="text-sm">{t("Qtl")}</span></p>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground/80">
                      {t(insights.historicalCostReference ? 'Historical model; not current local yield or market prices.' : farmerAssumptions ? 'Farmer-provided assumptions. Saving is a separate step; the active crop is unchanged.' : 'Illustrative reference yield, not a measured or guaranteed harvest.')}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <p className="text-sm">{t(insights.historicalCostReference ? 'Historical model; not current local yield or market prices.' : farmerAssumptions ? 'Farmer-provided assumptions. Saving is a separate step; the active crop is unchanged.' : 'All values are illustrative INR reference assumptions. Profit is uncertain and can be negative.')}</p>
              <div className="grid md:grid-cols-3 gap-4">
                <Card className="border-none shadow-lg rounded-3xl p-5"><p className="text-xs font-black text-muted-foreground uppercase">{t("Estimated investment")}</p><p className="text-xl font-black">{formatInrRange(insights.totalCostMin, insights.totalCostMax, languageConfig.locale)}</p></Card>
                <Card className="border-none shadow-lg rounded-3xl p-5"><p className="text-xs font-black text-muted-foreground uppercase">{t("Expected revenue")}</p><p className="text-xl font-black">{formatInrRange(insights.revenueMin, insights.revenueMax, languageConfig.locale)}</p></Card>
                <Card className="border-none shadow-lg rounded-3xl p-5"><p className="text-xs font-black text-muted-foreground uppercase">{t(outcomeLabel)}</p><p className={`text-xl font-black ${outcome?.kind === 'loss' ? 'text-destructive' : 'text-primary'}`}>{outcome?.kind === 'mixed' ? `${t('Loss')} ${outcome.loss} → ${t('Profit')} ${outcome.profit}` : outcome?.value}</p><p className="text-xs text-muted-foreground">{t("ROI")} {roiLabel}</p></Card>
              </div>
            </div>
          ) : !insights ? (
            <div className="flex flex-col items-center justify-center min-h-[500px] text-muted-foreground p-6 sm:p-12 border-4 border-dashed rounded-[3rem] bg-white/30 space-y-6">
              <div className="bg-primary/10 p-10 rounded-full animate-pulse">
                <TrendingUp className="h-24 w-24 text-primary/40" />
              </div>
              <div className="text-center space-y-2">
                <h3 className="text-3xl font-black text-foreground" data-testid="business-draft-state">{draftMessage}</h3>
                <p className="max-w-md mx-auto text-lg">{t('Choose or add a crop on the left to see cultivation costs and possible returns.')}</p>
              </div>
              <Button onClick={() => handleFetchInsights()} size="lg" className="max-w-full whitespace-normal rounded-2xl min-h-16 h-auto py-4 px-6 sm:px-12 font-black text-lg shadow-xl">
                {t('Generate Prediction')}
              </Button>
            </div>
          ) : null}
              <section id="market-intelligence" className="scroll-mt-16 space-y-6">
                <div className="flex items-center justify-between">
                   <h2 className="text-2xl font-black flex items-center gap-2">
                      <Store className="h-6 w-6 text-primary" />
                       {t('Market Intelligence')}
                   </h2>
                   <Badge variant="outline" className="font-bold">{t('Estimated / reference values')}</Badge>
                </div>
                <SaleOutcome plan={insights} t={t} locale={languageConfig.locale} showBreakEven />
                <HistoricalInvestment plan={insights} t={t} locale={languageConfig.locale} />
                {insights?.profitMin == null && <p className="text-sm">{t(formState.cropName.trim() ? 'Add the missing planning assumptions below to complete this estimate.' : 'No crop selected yet')}</p>}
                {cropIdentity && <HarvestSaleCalculator key={`${user.uid}:${cropIdentity.id}:${formState.landSize}:${formState.unit}:${formState.state}:${formState.district}:${formState.season}`} plan={insights} t={t} locale={languageConfig.locale} />}
                <h3 className="font-bold">{t('Where can I sell?')}</h3>
                <p className="text-sm" data-testid="market-search-location">{t('Crop')}: {localizedLabel(marketCrop, t) || t('No crop selected yet')} · {marketLocation || t('Location not provided')}</p>
                <p className="text-sm text-muted-foreground">{t('Use your crop, state and district to check the official market listings before travelling.')}</p>
                <ul className="flex flex-wrap gap-4">
                  {marketInformationSites.map(site => <li key={site.url}><a className="text-sm text-primary underline" href={site.url} target="_blank" rel="noopener noreferrer">{site.name}</a></li>)}
                </ul>
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="bg-card p-6 rounded-3xl border-none shadow-lg md:col-span-2"><p className="font-black text-lg mb-2">{t("Market data status")}</p><p className="text-muted-foreground">{t(insights?.marketMessage ?? 'Live market prices are not loaded. Use the official links below to check current mandi prices.')}</p>{insights?.referencePriceMin != null && <p className="text-sm mt-3">{t(sellingPriceLabel)}: {formatInrRangePerUnit(insights.referencePriceMin, insights.referencePriceMax, t('per quintal'), languageConfig.locale)}. {t('Break-even price')}: {formatInrRangePerUnit(insights.breakEvenPriceMin, insights.breakEvenPriceMax, t('per quintal'), languageConfig.locale)}.</p>}<details className="text-xs text-muted-foreground mt-3"><summary className="cursor-pointer font-bold">{t('Assumptions & limitations')}</summary><p className="mt-2">{insights?.regionalReference ? <>{t('Official cultivation-cost reference')}: {t(insights.regionalReference.reference.state)}, {insights.regionalReference.reference.dataYear}. {t('Historical survey costs; not adjusted to current prices.')} {t('Selling price is a farmer assumption, not a guaranteed harvest price.')}</> : insights?.historicalCostReference ? t('Historical model; not current local yield or market prices.') : insights?.basis !== 'project-reference' ? t('Farmer-provided assumptions. Saving is a separate step; the active crop is unchanged.') : <>{t('Project estimate')}: {t('Smart Crop project planning assumptions')}. {t('Geography')}: {t('India-wide illustrative range')}. {t('Reference year')}: {t('Undocumented')}.</>} {t('Verify the estimate with current official mandi data before investing.')}</p></details></div>
                  {buyerChannels.map(option => <details key={option.id} className="bg-card p-5 rounded-2xl shadow-md md:col-span-2">
                    <summary className="cursor-pointer font-black flex items-center justify-between gap-3">{option.id === 'enam' ? t(option.organization) : option.organization}<span className="text-sm text-primary">{t(option.action)}</span></summary>
                    <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-3 mt-5 text-sm">
                      <div><dt className="font-bold">{t('Accepts')}</dt><dd>{localizedLabel(option.accepts, t)}</dd></div>
                      <div><dt className="font-bold">{t('Channel')}</dt><dd>{t(option.channel)}</dd></div>
                      <div><dt className="font-bold">{t('Pricing')}</dt><dd>{t(option.pricing)}</dd></div>
                      <div className="sm:col-span-2"><dt className="font-bold">{t('Why consider')}</dt><dd>{t(option.whyConsider)}</dd></div>
                      <div className="sm:col-span-2"><dt className="font-bold">{t('Eligibility')}</dt><dd>{t(option.eligibility)}</dd></div>
                    </dl>
                    <p className="text-xs text-muted-foreground mt-4">{t('Source checked')}: {new Date(option.lastVerified + 'T12:00:00').toLocaleDateString(languageConfig.locale)}</p>
                    {option.supportingLinks && <div className="flex flex-wrap gap-3 mt-4">{option.supportingLinks.map(link => <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">{t(link.label)}</a>)}</div>}
                    <Button asChild className="mt-5"><a href={option.officialUrl} target="_blank" rel="noopener noreferrer">{t('Open official site')}<ExternalLink className="ml-2 h-4 w-4"/></a></Button>
                  </details>)}
                </div>
                <div className="rounded-2xl border p-4 space-y-3">
                  <h3 className="font-bold">{t('Export options')}</h3>
                  <p className="text-sm text-muted-foreground">{t('Check the crop and state in APEDA. Confirm current export rules and get a written quote before comparing profit.')}</p>
                  <ul className="flex flex-wrap gap-4">
                    {exportInformationSites.map(site => <li key={site.url}><a className="text-sm text-primary underline" href={site.url} target="_blank" rel="noopener noreferrer">{site.name}</a></li>)}
                  </ul>
                </div>
              </section>
        </div>
      </div>

      {yieldRecords && yieldRecords.length > 0 && (
        <section className="pt-12">
          <div className="flex items-center justify-between mb-8">
             <h2 className="text-3xl font-black flex items-center gap-3">
                <History className="h-8 w-8 text-primary" />
                {t('Farm History')}
             </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {[...yieldRecords].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).map((record) => (
              <Card key={record.id} className="rounded-3xl border-none shadow-xl hover:shadow-2xl transition-all p-6 space-y-4">
                <Badge className="bg-muted text-muted-foreground border-none font-bold uppercase text-[10px]">
                  {new Date(record.timestamp).toLocaleDateString(languageConfig.locale)}
                </Badge>
                <div>
                   <p className="text-2xl font-black">{localizedLabel(record.cropName, t)}</p>
                   <p className="text-sm font-bold text-muted-foreground">{record.landSize} {t('Acres')}</p>
                </div>
                <div className="pt-4 border-t flex items-baseline gap-1">
                   <span className="text-4xl font-black text-primary">{record.amount}</span>
                   <span className="text-xs font-bold text-muted-foreground uppercase">{t("Qtl")}</span>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
