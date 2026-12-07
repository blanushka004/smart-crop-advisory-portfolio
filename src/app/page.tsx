
'use client';
import { localizedLabel } from '@/lib/localized-label';
import { useFarmer } from '@/hooks/use-farmer';

import Image from 'next/image';
import Link from 'next/link';
import { 
  Bot, 
  ScanSearch, 
  Sprout, 
  CloudSun, 
  Calendar, 
  ChevronRight,
  TrendingUp,
  ShieldAlert,
  Sparkles,
  MapPin,
  ArrowRight,
  Droplets,
  Zap,
  Tractor,
  Wheat,
  CircleDollarSign
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { useLocationContext } from '@/components/features/permissions-manager';
import { useUser } from '@/firebase';
import { differenceInDays, isValid } from 'date-fns';
import { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { areaToAcres, buildFarmerContext, calculateFinancialEstimate } from '@/lib/farmer';
import { BUSINESS_ESTIMATE_EVENT, loadBusinessEstimateSnapshot, type BusinessEstimateSnapshot } from '@/lib/business-estimate-storage';
import { formatInrRange } from '@/lib/formatting';
import { SaleOutcome } from '@/components/features/sale-outcome';
import type { CropPlanEstimate } from '@/lib/crop-planning';

type WeatherLoadState = 'idle' | 'loading' | 'success' | 'error';

export default function DashboardPage() {
  const { t, location, language, languageConfig } = useLocationContext();
  const { user } = useUser();
  const [weatherData, setWeatherData] = useState<any>(null);
  const [weatherState, setWeatherState] = useState<WeatherLoadState>('idle');
  const [draftEstimate, setDraftEstimate] = useState<BusinessEstimateSnapshot | null>(null);
  const [mounted, setMounted] = useState(false);
  const [cropAge, setCropAge] = useState(0);

  const { farmer: farmerData, session } = useFarmer();
  const ownedDraft = draftEstimate?.ownerUid === user?.uid ? draftEstimate : null;
  const [savedEstimate, setSavedEstimate] = useState<{
    uid: string;
    session: typeof session;
    estimate: CropPlanEstimate;
  } | null>(null);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || !session || ownedDraft) return;
    let cancelled = false;

    import('@/lib/crop-planning').then(({ createCropPlan }) => {
      if (cancelled) return;
      const estimate = createCropPlan({
        crop: session.crop,
        area: session.farmArea,
        areaUnit: session.farmAreaUnit,
        assumptions: session.planningAssumptions,
        budgetContext: session.budgetContext,
      });
      setSavedEstimate({ uid, session, estimate });
    }).catch(() => {
      if (!cancelled) setSavedEstimate(null);
    });

    return () => { cancelled = true; };
  }, [ownedDraft, session, user?.uid]);

  const businessEstimate = ownedDraft?.estimate ?? (
    savedEstimate && savedEstimate.uid === user?.uid && savedEstimate.session === session
      ? savedEstimate.estimate
      : null
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const uid = user?.uid;
    setDraftEstimate(uid ? loadBusinessEstimateSnapshot(uid) : null);
    const receive = (event: Event) => {
      const snapshot = (event as CustomEvent<BusinessEstimateSnapshot>).detail;
      if (snapshot?.ownerUid === uid) setDraftEstimate(snapshot);
    };
    window.addEventListener(BUSINESS_ESTIMATE_EVENT, receive);
    return () => window.removeEventListener(BUSINESS_ESTIMATE_EVENT, receive);
  }, [user?.uid]);

  useEffect(() => {
    let cancelled = false;
    let timedOut = false;
    const request = new AbortController();
    setWeatherData(null);
    if (!location || !mounted) { setWeatherState('idle'); return () => { cancelled = true; }; }
    setWeatherState('loading');
    const timeout = window.setTimeout(() => {
      timedOut = true;
      request.abort();
      if (!cancelled) setWeatherState('error');
    }, 20000);
    if (location && mounted) {
      const formData = new FormData();
      formData.append('latitude', String(location.coords.latitude));
      formData.append('longitude', String(location.coords.longitude));
       formData.append('language', language);
       formData.append('farmerContext', JSON.stringify(buildFarmerContext(farmerData)));
      import('@/lib/browser-weather').then(({ getWeatherWithFallback }) => getWeatherWithFallback(formData, request.signal)).then(res => {
        if (cancelled || timedOut) return;
        window.clearTimeout(timeout);
        if (res?.weather) { setWeatherData(res.weather); setWeatherState('success'); }
        else setWeatherState('error');
      }).catch(() => { if (!cancelled && !timedOut) { window.clearTimeout(timeout); setWeatherData(null); setWeatherState('error'); } });
    }
    return () => { cancelled = true; request.abort(); window.clearTimeout(timeout); };
  }, [location, language, mounted, farmerData]);

  useEffect(() => {
    setCropAge(0);
    if (farmerData?.sowingDate) {
      const sowing = new Date(farmerData.sowingDate);
      if (isValid(sowing)) {
        setCropAge(differenceInDays(new Date(), sowing));
      }
    }
  }, [farmerData]);

  if (!mounted) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Bot className="h-10 w-10 animate-pulse text-primary/20" />
      </div>
    );
  }

  const agriFeatures = [
    { 
      title: t('AI Farming Companion'), 
      href: '/chat', 
      icon: Bot, 
      description: t('Ask anything about crops, farming, pests, fertilizers, irrigation, or weather.'),
      imageId: 'feature-chat',
      color: 'bg-primary'
    },
    { 
      title: t('Crop & Pest Diagnosis'), 
      href: '/pest-diagnosis', 
      icon: ScanSearch, 
      description: t('Upload a plant image to identify diseases, pests, and get treatment.'),
      imageId: 'feature-pest',
      color: 'bg-accent'
    },
    { 
      title: t('Soil Health Analysis'), 
      href: '/soil-health', 
      icon: Sprout, 
      description: t('Analyze soil nutrients and receive expert fertilizer recommendations.'),
      imageId: 'feature-soil',
      color: 'bg-secondary'
    },
    { 
      title: t('Weather Dashboard'), 
      href: '/weather', 
      icon: CloudSun, 
      description: t('View today\'s weather and localized crop-specific alerts.'),
      imageId: 'feature-weather',
      color: 'bg-blue-600'
    },
  ];

  return (
    <div className="flex flex-col min-h-screen bg-background pb-12 w-full">
      <main className="flex-1 p-4 md:p-10 max-w-[1600px] mx-auto w-full space-y-8">
        
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-6">
            <div className="p-4 bg-primary rounded-3xl shadow-lg text-white">
              <Tractor className="h-8 w-8" />
            </div>
            <div>
              <h1 className="font-headline text-3xl md:text-4xl font-black tracking-tight text-foreground">
                {farmerData?.nameConfirmedBy === user?.uid && farmerData?.name ? `${t('Namaste')}, ${farmerData.name}` : t("Smart Crop Advisory")}
              </h1>
              <div className="flex items-center gap-3 mt-1">
                 <Badge variant="outline" className="bg-white/50 border-primary/20 flex items-center gap-2 py-1 px-3 rounded-full">
                    <MapPin className="h-3 w-3 text-primary" />
                    <span className="text-[9px] font-black uppercase tracking-widest">{weatherData?.location?.split(',')[0] || t('Location not provided')}</span>
                 </Badge>
              </div>
            </div>
          </div>
          {weatherData && (
            <div className="bg-card border border-border/40 rounded-2xl p-4 flex items-center gap-4 shadow-md">
               <div className="text-right">
                  <p className="text-2xl font-black text-primary leading-none">{weatherData.temp}{t("°C")}</p>
                  <p className="text-[9px] font-black text-muted-foreground uppercase mt-0.5 tracking-widest">{t(weatherData.condition)}</p>
               </div>
               <div className="p-2 bg-accent/10 rounded-xl">
                  <CloudSun className="h-6 w-6 text-accent" />
               </div>
            </div>
          )}
        </header>

        {weatherData?.alerts?.length > 0 && (
          <section className="animate-in slide-in-from-top-4 duration-300">
             <div className="bg-secondary p-6 rounded-[2rem] flex flex-col md:flex-row items-center gap-6 shadow-lg text-white">
                <div className="p-3 bg-white/20 rounded-xl shadow-md">
                   <ShieldAlert className="h-8 w-8" />
                </div>
                <div className="flex-1 text-center md:text-left space-y-0.5">
                   <h3 className="font-black text-xl">{t('Weather Alert')}</h3>
                   <p className="font-bold text-base opacity-90">{weatherData.alerts[0]}</p>
                </div>
                <Button asChild size="lg" className="bg-white text-secondary hover:bg-white/90 rounded-xl h-12 px-6 font-black shadow-md">
                   <Link href="/weather">{t('Check Forecast')}</Link>
                </Button>
             </div>
          </section>
        )}

        {farmerData?.currentCrop && weatherData?.cropActionForecast?.[0] && (
          <Card className="border-none shadow-lg rounded-[2rem] p-6 bg-card"><CardHeader className="p-0 pb-3"><CardTitle className="text-lg font-black">{t('Today’s Farm Plan')}</CardTitle></CardHeader><CardContent className="p-0 grid md:grid-cols-3 gap-4"><div><p className="font-bold">{localizedLabel(farmerData.currentCrop, t)}</p><p className="text-sm text-muted-foreground">{localizedLabel(farmerData.growthStage, t) || t("Growth stage to be updated")} · {cropAge}{t("days")}</p></div><div><p className="text-xs font-black uppercase text-muted-foreground">{t("Weather")}</p><p>{t(weatherData.condition)}, {weatherData.temp}{t("°C")}</p></div><div><p className="text-xs font-black uppercase text-muted-foreground">{t('Crop Actions')}</p>{weatherData.cropActionForecast[0].actions.slice(0, 2).map((action: string) => <p key={action} className="text-sm">• {action}</p>)}</div></CardContent></Card>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
           <div className="lg:col-span-7">
              {farmerData?.intendedCrop ? (
                <Card className="border-none shadow-xl bg-gradient-to-br from-primary via-primary/95 to-primary/90 text-primary-foreground overflow-hidden relative rounded-[2.5rem] h-full min-h-[350px] flex flex-col justify-center">
                  <div className="absolute top-0 right-0 p-8 opacity-5 scale-125">
                    <Wheat className="h-48 w-48" />
                  </div>
                  <CardContent className="p-8 md:p-12">
                    <div className="flex flex-col md:flex-row justify-between gap-8 relative z-10">
                      <div className="space-y-4 flex-1">
                        <Badge variant="secondary" className="bg-white/20 text-white border-none px-3 py-1 font-black uppercase text-[9px] tracking-[0.2em]">
                          {t('Active Session')}
                        </Badge>
                        <h2 className="text-4xl md:text-5xl font-black tracking-tighter leading-none">{localizedLabel(farmerData.intendedCrop, t)}</h2>
                        <div className="flex items-center gap-3 bg-black/10 px-4 py-2 rounded-xl border border-white/10 w-fit">
                          <Calendar className="h-4 w-4" />
                          <span className="text-base font-black">{farmerData.sowingDate ? `${Math.max(0, cropAge)} ${t('Days Old')}` : t('Planned — sowing date not recorded')}</span>
                        </div>
                      </div>

                      <div className="bg-white/10 backdrop-blur-lg rounded-[2rem] p-6 flex-1 max-w-sm space-y-4 border border-white/20 shadow-lg">
                        <div className="flex items-center justify-between">
                          <span className="text-[9px] font-black uppercase tracking-[0.2em] opacity-80">{t('Growth Stage')}</span>
                          <span className="text-base font-black">{farmerData.growthStage || t('Stage not recorded')}</span>
                        </div>
                        <p className="text-xs text-white/80">{t('Growth stage depends on crop, variety and field conditions.')}</p>
                        <div className="pt-3 border-t border-white/10">
                           <p className="text-xs font-bold flex items-center gap-2 leading-relaxed opacity-90 italic">
                              <Sparkles className="h-3.5 w-3.5 text-accent shrink-0" />
                              {weatherData?.alerts?.[0] || t('Proactive Tip: Monitor soil moisture levels today.')}
                           </p>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-2 border-dashed border-primary/20 bg-primary/5 p-8 flex flex-col items-center text-center space-y-4 rounded-[2.5rem] h-full justify-center">
                   <div className="p-4 bg-primary/10 rounded-full shadow-inner">
                      <Sprout className="h-12 w-12 text-primary" />
                   </div>
                   <div className="space-y-1.5">
                      <h3 className="text-2xl font-black tracking-tight">{t('Plan Your Season')}</h3>
                      <p className="text-muted-foreground max-w-md text-base leading-relaxed">
                         {t('Talk to our AI to find the best crop for your location and weather.')}
                      </p>
                   </div>
                   <Button asChild size="lg" className="rounded-xl px-10 h-14 font-black text-lg shadow-md">
                      <Link href="/chat">{t('Get Started')}</Link>
                   </Button>
                </Card>
              )}
           </div>

           <div className="lg:col-span-5">
              <Card className="border-none shadow-lg rounded-[2.5rem] bg-card h-full overflow-hidden">
                <CardHeader className="p-6 pb-2">
                   <div className="flex items-center justify-between">
                      <CardTitle className="text-lg font-black flex items-center gap-2">
                         <TrendingUp className="h-4 w-4 text-primary" />
                         {t('Dashboard BI')}
                      </CardTitle>
                      <Link href="/weather">
                        <Button variant="ghost" size="sm" className="rounded-full text-[9px] font-black uppercase tracking-widest h-8">
                           {t('Full Report')} <ChevronRight className="h-3 w-3 ml-1" />
                        </Button>
                      </Link>
                   </div>
                </CardHeader>
                <CardContent className="px-6 pb-6">
                  {businessEstimate && [businessEstimate.totalCostMin, businessEstimate.revenueMin, businessEstimate.profitMin].some(Number.isFinite) && <div className="grid grid-cols-3 gap-2 mb-4" aria-label={t('Current crop business estimate')}>
                     {Number.isFinite(businessEstimate.totalCostMin) && <div className="rounded-xl bg-muted/30 p-3"><p className="text-[9px] font-black uppercase">{t('Investment')}</p><p className="text-sm font-black">{formatInrRange(businessEstimate.totalCostMin!, businessEstimate.totalCostMax!, languageConfig.locale)}</p></div>}
                     {Number.isFinite(businessEstimate.revenueMin) && <div className="rounded-xl bg-muted/30 p-3"><p className="text-[9px] font-black uppercase">{t('Revenue')}</p><p className="text-sm font-black">{formatInrRange(businessEstimate.revenueMin!, businessEstimate.revenueMax!, languageConfig.locale)}</p></div>}
                     {Number.isFinite(businessEstimate.profitMin) && <div className="rounded-xl bg-muted/30 p-3"><p className="text-[9px] font-black uppercase">{t((businessEstimate.profitMax ?? 0) < 0 ? 'Loss' : 'Profit')}</p><p className={`text-sm font-black ${(businessEstimate.profitMax ?? 0) < 0 ? 'text-destructive' : 'text-primary'}`}>{formatInrRange(businessEstimate.profitMin!, businessEstimate.profitMax!, languageConfig.locale)}</p></div>}
                  </div>}
                  {businessEstimate && (session || draftEstimate) && <p className="mb-4 text-xs font-bold text-muted-foreground" data-testid="dashboard-business-context">
                    {draftEstimate?.ownerUid === user?.uid && t('Planning draft')} ·
                    {t('Crop')}: {localizedLabel(draftEstimate?.crop ?? session?.crop ?? '', t)} · {t('Total Land')}: {(draftEstimate?.area ?? session?.farmArea)?.toLocaleString(languageConfig.locale)} {t(draftEstimate?.areaUnit ?? session?.farmAreaUnit ?? 'acre')}
                  </p>}
                  {weatherState === 'success' && weatherData ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-7 gap-1" aria-label={t('Forecast')}>
                        {weatherData.forecast.map((day: any) => <div key={day.date} className="rounded-xl bg-muted/30 p-2 text-center"><p className="text-[9px] font-black">{new Date(day.date + 'T12:00:00').toLocaleDateString(languageConfig.locale, { weekday: 'short' })}</p><p className="text-sm font-black text-primary">{day.temp}°</p></div>)}
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-muted/30 p-4 rounded-[1.5rem] flex items-center gap-3">
                           <div className="p-2 bg-accent/20 rounded-lg"><Droplets className="h-4 w-4 text-accent" /></div>
                           <div>
                              <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest">{t('Humidity')}</p>
                              <p className="text-lg font-black">{weatherData.humidity}%</p>
                           </div>
                        </div>
                        <div className="bg-muted/30 p-4 rounded-[1.5rem] flex items-center gap-3">
                           <div className="p-2 bg-orange-100 rounded-lg"><Zap className="h-4 w-4 text-orange-600" /></div>
                           <div>
                              <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest">{t('UV Index')}</p>
                              <p className="text-lg font-black">{weatherData.uvIndex}</p>
                           </div>
                        </div>
                      </div>
                    </div>
                  ) : <div className="min-h-[180px] flex flex-col items-center justify-center gap-3 p-5 text-center text-muted-foreground font-bold text-sm" role={weatherState === 'error' ? 'alert' : 'status'}>
                    {weatherState === 'loading' ? <><CloudSun className="h-7 w-7 animate-pulse"/><span>{t('Loading weather forecast…')}</span></> : weatherState === 'error' ? <><ShieldAlert className="h-7 w-7"/><span>{t('Weather could not be loaded. Open Weather to retry or enter a location.')}</span><Button asChild variant="outline" size="sm"><Link href="/weather">{t('Weather')}</Link></Button></> : <><MapPin className="h-7 w-7"/><span>{t('Add a location to see weather information.')}</span><Button asChild variant="outline" size="sm"><Link href="/weather">{t('Weather')}</Link></Button></>}
                  </div>}
                </CardContent>
              </Card>
           </div>
        </div>

        <section className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {agriFeatures.map((feature) => {
            const imageData = PlaceHolderImages.find(img => img.id === feature.imageId);
            return (
              <Link key={feature.title} href={feature.href} prefetch={false} className="group flex">
                <Card className="hover:shadow-xl transition-all duration-200 overflow-hidden flex flex-col border-none shadow-md bg-card rounded-[2rem] w-full">
                  <div className="relative h-40 w-full overflow-hidden">
                    {imageData && (
                      <Image 
                        src={imageData.imageUrl} 
                        alt={feature.title} 
                        fill
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                        data-ai-hint={imageData.imageHint}
                      />
                    )}
                    <div className="absolute inset-0 bg-black/5" />
                    <div className={cn("absolute top-4 left-4 p-2 rounded-xl text-white shadow-md", feature.color)}>
                      <feature.icon className="h-5 w-5" />
                    </div>
                  </div>

                  <div className="flex flex-col flex-1 p-5">
                    <CardHeader className="p-0 mb-2">
                      <CardTitle className="text-lg font-black tracking-tight leading-tight group-hover:text-primary transition-colors">{feature.title}</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0 flex-1">
                      <p className="text-muted-foreground leading-relaxed text-xs mb-4">
                        {feature.description}
                      </p>
                    </CardContent>
                    <CardFooter className="p-0">
                      <div className="w-full flex items-center justify-between text-primary font-black uppercase tracking-[0.2em] text-[9px]">
                        {t('Explore')} <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </CardFooter>
                  </div>
                </Card>
              </Link>
            );
          })}
        </section>

        <section className="pt-4">
          <Card className="bg-card border-none rounded-[2.5rem] p-8 flex flex-col md:flex-row items-center gap-8 shadow-lg group overflow-hidden relative transition-all hover:bg-muted/5">
              <div className="absolute top-0 right-0 p-8 opacity-5 -rotate-12 translate-x-8 -translate-y-8 group-hover:scale-105 transition-transform">
                 <CircleDollarSign className="h-48 w-48 text-secondary" />
              </div>
              <div className="relative w-full md:w-56 aspect-[3/2] shrink-0 overflow-hidden rounded-2xl">
                <Image src={PlaceHolderImages.find(image => image.id === 'feature-market')!.imageUrl} alt={t('Market Intelligence')} fill sizes="(max-width: 768px) 90vw, 224px" className="object-cover" />
              </div>
              <div className="space-y-3 flex-1 relative z-10 text-center md:text-left">
                <h2 className="text-3xl font-black text-secondary tracking-tighter">{t('Farm Business Hub')}</h2>
                <p className="text-muted-foreground text-lg max-w-2xl leading-relaxed">
                  {t('Predict yields, track costs, and connect with direct buyers in our agriculture marketplace.')}
                </p>
                {businessEstimate && <div className="max-w-lg text-left"><SaleOutcome plan={businessEstimate} t={t} locale={languageConfig.locale} /></div>}
                <div className="flex flex-col sm:flex-row gap-3 justify-center md:justify-start">
                  <Button asChild variant="outline" className="border-2 border-secondary text-secondary hover:bg-secondary hover:text-white rounded-xl h-12 px-8 font-black text-base shadow-md">
                    <Link href="/business#market-intelligence">{t('Market Intelligence')}</Link>
                  </Button>
                  <Button asChild className="bg-accent text-white hover:bg-accent/90 rounded-xl h-12 px-8 font-black text-base shadow-md border-none">
                    <Link href="/business"><CircleDollarSign className="mr-2 h-4 w-4" />{t('Profit Estimation')}</Link>
                  </Button>
                </div>
              </div>
            </Card>
        </section>
      </main>
    </div>
  );
}
