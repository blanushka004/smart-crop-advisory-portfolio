'use client';
import { AdviceVoice } from '@/components/features/advice-voice';
import { stopAdviceAudio } from '@/lib/advice-audio';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useFarmer } from '@/hooks/use-farmer';

import { useState, useEffect, useTransition } from 'react';
import { useLocationContext } from '@/components/features/permissions-manager';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { 
  Sun, 
  Cloud, 
  CloudRain, 
  CloudSun, 
  Wind, 
  Droplets, 
  Loader2, 
  AlertTriangle, 
  Zap,
  Thermometer,
  CloudLightning,
  MapPin,
  Sparkles,
  CheckCircle2,
  CalendarDays
} from 'lucide-react';
import { getWeatherWithFallback } from '@/lib/browser-weather';
import { type WeatherData } from '@/ai/types';
import { Badge } from '@/components/ui/badge';
import { buildFarmerContext } from '@/lib/farmer';
import { useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { doc } from 'firebase/firestore';

const weatherIcons: { [key: string]: React.ElementType } = {
  Sunny: Sun,
  Clear: Sun,
  'Partly Cloudy': CloudSun,
  Clouds: Cloud,
  Rain: CloudRain,
  Drizzle: CloudRain,
  Thunderstorm: CloudLightning,
  Mist: Cloud,
  Haze: Cloud,
};

export default function WeatherPage() {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [refresh, setRefresh] = useState(0);
  const { location, permissionState, t, language, languageConfig, setManualLocation, requestLocation } = useLocationContext();
  const { user } = useUser();
  const firestore = useFirestore();
  const farmerRef = useMemoFirebase(() => user && firestore ? doc(firestore, 'farmers', user.uid) : null, [user, firestore]);
  const { farmer } = useFarmer();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const request = new AbortController();
    stopAdviceAudio(); setWeather(null); setError(null);
    if (!mounted || !location) return;
    const formData = new FormData();
    formData.append('latitude', String(location.coords.latitude));
    formData.append('longitude', String(location.coords.longitude));
    formData.append('language', language);
    formData.append('farmerContext', JSON.stringify(buildFarmerContext(farmer)));
    startTransition(async () => {
      try {
        const result = await getWeatherWithFallback(formData, request.signal);
        if (request.signal.aborted) return;
        if (result?.weather) setWeather(result.weather);
        else setError(t(result?.error || 'Weather service is unavailable. Please retry.'));
      } catch { if (!request.signal.aborted) setError(t('Weather service is unavailable. Please retry.')); }
    });
    return () => request.abort();
  }, [location, language, mounted, farmer, refresh, t]);

  if (!mounted) return null;

  const TodayIcon = weather?.condition ? (weatherIcons[weather.condition] || Cloud) : null;
  const isLoading = isPending;

  return (
    <div className="min-h-full bg-background/50 p-4 md:p-8 space-y-8 max-w-7xl mx-auto">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-headline text-4xl font-black tracking-tight flex items-center gap-3">
             <CloudSun className="h-10 w-10 text-primary" />
             {t('Agricultural Weather Report')}
          </h1>
          <p className="text-muted-foreground text-lg">{t('Detailed environmental data from local API stations.')}</p>
        </div>
        {weather && (
          <div className="flex gap-2">
            <Badge variant="outline" className="px-4 py-2 flex items-center gap-2 bg-white/80 backdrop-blur rounded-xl shadow-sm border-primary/20">
              <MapPin className="h-4 w-4 text-primary" />
              <span className="font-bold">{weather.location?.split(',')[0]}</span>
            </Badge>
          </div>
        )}
      </header>

      <main className="space-y-8">
        <div className="flex flex-wrap items-center gap-3"><Button onClick={requestLocation}>{t("Use my location")}</Button><Input aria-label={t("Latitude")} className="w-36" type="number" placeholder={t("Latitude")} value={latitude} onChange={e => setLatitude(e.target.value)}/><Input aria-label={t("Longitude")} className="w-36" type="number" placeholder={t("Longitude")} value={longitude} onChange={e => setLongitude(e.target.value)}/><Button variant="outline" onClick={async () => { try { if (!latitude.trim() || !longitude.trim()) throw new Error(t("Enter both coordinates.")); await setManualLocation(Number(latitude), Number(longitude)); setRefresh(v => v + 1); } catch (e) { setError(e instanceof Error ? e.message : t("Location could not be saved.")); } }}>{t("Save manual location")}</Button><Button variant="outline" disabled={!location || isPending} onClick={() => setRefresh(v => v + 1)}>{t("Refresh forecast")}</Button></div>
        {!location && <p>{t("Allow location or enter your farm coordinates for a forecast. Location access is optional.")}</p>}
        {weather && <p className="text-sm text-muted-foreground">{t("Open-Meteo forecast •")} {weather.timezone}{t("• Retrieved")} {weather.fetchedAt ? new Date(weather.fetchedAt).toLocaleString(languageConfig.locale) : t('Unknown')}. {t(weather.adviceStatus || "") }</p>}
        {isLoading ? (
           <div className="flex flex-col items-center justify-center min-h-[500px] text-muted-foreground gap-6">
             <div className="relative">
                <Loader2 className="h-20 w-20 animate-spin text-primary opacity-20" />
                <CloudSun className="h-10 w-10 text-primary absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 animate-bounce" />
             </div>
             <span className="text-2xl font-black animate-pulse tracking-tight">{t('Syncing API Data...')}</span>
           </div>
        ) : error ? (
           <Card className="bg-destructive/5 border-destructive shadow-2xl rounded-3xl">
             <CardContent className="p-12 flex flex-col items-center text-center gap-6">
                <div className="p-6 bg-destructive/10 rounded-full">
                  <AlertTriangle className="h-16 w-16 text-destructive" />
                </div>
                <div>
                    <CardTitle className="text-destructive text-3xl font-black mb-2">{t("Weather unavailable")}</CardTitle>
                    <p className="text-destructive/80 text-xl max-w-md mx-auto">{t(error)}</p>
                </div>
             </CardContent>
           </Card>
        ) : weather && TodayIcon && (
           <div className="space-y-8 animate-in fade-in slide-in-from-bottom-6 duration-700">
              <section className="space-y-8" aria-label={t('Current Weather')}>
              <Card className="bg-card border-none shadow-2xl rounded-[3rem] overflow-hidden">
                <CardContent className="p-10">
                  <div className="flex flex-col md:flex-row items-center justify-between gap-12">
                    <div className="flex items-center gap-10">
                        <div className="p-10 bg-primary/5 rounded-[2.5rem] shadow-inner">
                          <TodayIcon className="h-40 w-40 text-primary drop-shadow-2xl" />
                        </div>
                        <div>
                            <p className="text-9xl font-black tracking-tighter text-foreground leading-none">{weather.temp}{t("°C")}</p>
                            <p className="text-4xl font-black text-muted-foreground capitalize mt-4">{t(weather.condition)}</p>
                        </div>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-x-12 gap-y-10 flex-1 max-w-sm">
                        <div className="space-y-2">
                          <p className="text-xs font-black text-muted-foreground uppercase tracking-widest">{t('Humidity')}</p>
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-blue-50 rounded-xl"><Droplets className="h-6 w-6 text-blue-500" /></div>
                            <span className="text-3xl font-black">{weather.humidity}%</span>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <p className="text-xs font-black text-muted-foreground uppercase tracking-widest">{t('Wind')}</p>
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-emerald-50 rounded-xl"><Wind className="h-6 w-6 text-emerald-500" /></div>
                            <span className="text-3xl font-black">{weather.wind} <span className="text-sm">{t("km/h")}</span></span>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <p className="text-xs font-black text-muted-foreground uppercase tracking-widest">{t('High/Low')}</p>
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-orange-50 rounded-xl"><Thermometer className="h-6 w-6 text-orange-500" /></div>
                            <span className="text-3xl font-black">{weather.high}°/{weather.low}°</span>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <p className="text-xs font-black text-muted-foreground uppercase tracking-widest">{t('UV Index')}</p>
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-yellow-50 rounded-xl"><Zap className="h-6 w-6 text-yellow-600" /></div>
                            <span className="text-3xl font-black">{weather.uvIndex}</span>
                          </div>
                        </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

               <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3" aria-label={t('Forecast')}>
                {weather.forecast.map((day, i) => {
                   const DayIcon = weatherIcons[day.condition] || Cloud;
                   return (
                     <Card key={i} className="border-none shadow-md rounded-2xl p-4 text-center space-y-3 bg-white/80">
                        <p className="font-black text-sm uppercase tracking-widest text-muted-foreground">{day.date ? new Date(day.date + 'T12:00:00').toLocaleDateString(languageConfig.locale, { weekday: 'short', month: 'short', day: 'numeric' }) : day.day}</p>
                        <div className="mx-auto p-3 bg-muted/30 rounded-2xl w-fit">
                           <DayIcon className="h-8 w-8 text-primary" />
                        </div>
                        <div>
                           <p className="text-2xl font-black">{day.temp}°</p>
                           <div className="flex items-center justify-center gap-1 mt-1">
                              <CloudRain className="h-3 w-3 text-blue-400" />
                              <span className="text-[10px] font-black">{day.rainProb}%</span>
                           </div>
                        </div>
                     </Card>
                   )
                })}
              </div>
             </section>

             <section className="space-y-6" aria-label={t('Smart Actions')}>
               <Card className="bg-primary p-6 md:p-8 rounded-[2rem] text-white shadow-xl space-y-6">
                 <div className="flex items-center gap-4">
                   <div className="p-4 bg-white/20 rounded-3xl"><Sparkles className="h-8 w-8" /></div>
                   <h3 className="text-2xl font-black">{t('Smart Actions')}</h3>
                 </div>
                 <AdviceVoice text={[...weather.cropRecommendations, ...weather.cropActionForecast.flatMap(day => day.actions)].join('\n')} requestKey={JSON.stringify(weather.cropActionForecast)} />
                 <div className="grid md:grid-cols-2 gap-4">
                   {weather.cropRecommendations.map((rec, i) => (
                     <div key={i} className="flex gap-4 rounded-2xl bg-white/10 p-4">
                       <div className="h-10 w-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0"><CheckCircle2 className="h-5 w-5" /></div>
                       <p className="text-base leading-relaxed font-bold">{rec}</p>
                     </div>
                   ))}
                 </div>
               </Card>
               <Card className="bg-card border-none shadow-xl rounded-[2rem] p-6 md:p-8">
                 <h3 className="text-xl font-black flex items-center gap-3 mb-6"><CalendarDays className="h-6 w-6 text-primary" />{t('Weather Summary')}</h3>
                 <div className="grid md:grid-cols-2 gap-4 text-muted-foreground leading-relaxed">
                   {weather.cropActionForecast.map(day => <p key={day.date} className="rounded-xl bg-muted/30 p-4"><strong>{new Date(day.date + 'T12:00:00').toLocaleDateString(languageConfig.locale)}</strong>: {day.actions.join(' ')}</p>)}
                 </div>
               </Card>
             </section>
             {weather.alerts.length > 0 && (
               <section className="grid gap-4" aria-label={t('Weather Risks')}>
                 {weather.alerts.map((alert, i) => <div key={i} className="bg-accent p-5 rounded-2xl flex items-center gap-4 text-white shadow-lg"><div className="bg-white/20 p-3 rounded-2xl"><AlertTriangle className="h-7 w-7" /></div><p className="font-black text-lg">{alert}</p></div>)}
               </section>
             )}
           </div>
        )}
      </main>
    </div>
  );
}
