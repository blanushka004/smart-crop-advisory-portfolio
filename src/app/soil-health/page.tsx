'use client';
import { AdviceVoice } from '@/components/features/advice-voice';
import { stopAdviceAudio } from '@/lib/advice-audio';
import { useFarmer } from '@/hooks/use-farmer';
import { buildFarmerContext } from '@/lib/farmer';
import { saveAnalysis } from '@/firebase/farmer-writes';

import { useState, useRef, useEffect, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { TestTube, FlaskConical, Leaf, Droplets, Loader2, Bot } from 'lucide-react';
import { getSoilAdvice } from '@/app/actions';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { useLocationContext } from '@/components/features/permissions-manager';
import { useFirestore, useUser } from '@/firebase';
import { collection, doc } from 'firebase/firestore';
import { addDocumentNonBlocking, setDocumentNonBlocking } from '@/firebase/non-blocking-updates';

type Recommendation = {
  title: string;
  level: 'low' | 'optimal' | 'high' | 'acidic' | 'neutral' | 'alkaline' | 'recorded';
  recommendation: string;
  recommendationLocal: string;
};

const levelIconMap: { [key: string]: React.ElementType } = {
  'Nitrogen (N)': Leaf,
  'Phosphorus (P)': FlaskConical,
  'Potassium (K)': TestTube,
  'pH Level': Droplets,
};

const levelColorClasses: { [key: string]: string } = {
    low: 'bg-yellow-100 border-yellow-400',
    acidic: 'bg-yellow-100 border-yellow-400',
    optimal: 'bg-green-100 border-green-400',
    neutral: 'bg-green-100 border-green-400',
    high: 'bg-red-100 border-red-400',
    alkaline: 'bg-red-100 border-red-400'
    ,recorded: 'bg-blue-50 border-blue-300'
};

const levelIconColorClasses: { [key: string]: string } = {
    low: 'text-yellow-600',
    acidic: 'text-yellow-600',
    optimal: 'text-green-600',
    neutral: 'text-green-600',
    high: 'text-red-600',
    alkaline: 'text-red-600'
    ,recorded: 'text-blue-600'
};


export default function SoilHealthPage() {
  const [recommendations, setRecommendations] = useState<Recommendation[] | null>(null);
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();
  const { t, language } = useLocationContext();
  const formSchema = z.object({
  nitrogen: z.coerce.number().min(0, t("Must be positive.")),
  phosphorus: z.coerce.number().min(0, t("Must be positive.")),
  potassium: z.coerce.number().min(0, t("Must be positive.")),
  ph: z.coerce.number().min(0).max(14, t("pH must be between 0 and 14.")),
});


  const firestore = useFirestore();
  const { user } = useUser();
  const { farmer, session } = useFarmer();
  const identity = `${user?.uid ?? ''}:${session?.id ?? ''}:${language}`;
  const generation = useRef(0);
  const latest = useRef(identity);
  if (latest.current !== identity) generation.current++;
  latest.current = identity;

  const [unit, setUnit] = useState<'ppm' | 'kg/ha'>('ppm');
  useEffect(() => {
    const requestGeneration = generation;
    setRecommendations(null);
    return () => { requestGeneration.current++; };
  }, [identity]);
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      nitrogen: undefined,
      phosphorus: undefined,
      potassium: undefined,
      ph: undefined,
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    stopAdviceAudio();
    const formData = new FormData();
    Object.entries(values).forEach(([key, value]) => {
      formData.append(key, String(value));
    });
    formData.append('language', language);
    formData.append('farmerContext', JSON.stringify(buildFarmerContext(farmer)));
    const requestIdentity = identity;
    const requestUid = user?.uid;
    const ticket = ++generation.current;

    startTransition(async () => {
      formData.append('unit', unit);
      const result = await getSoilAdvice(formData).catch(() => ({ error: 'Soil analysis failed. Check all values and units, then retry.', recommendations: undefined }));
      if (latest.current !== requestIdentity || ticket !== generation.current) return;
      if (result.error) {
        toast({
          variant: "destructive",
          title: t("Analysis Failed"),
          description: t(result.error),
        });
        setRecommendations(null);
      } else if (result.recommendations) {
        setRecommendations(result.recommendations as Recommendation[]);
        if (result.warning) toast({ title: t('AI Recommendations'), description: t(result.warning) });
        if (requestUid) {
          const analysis = { ...values, unit, language, recommendations: result.recommendations, createdAt: new Date().toISOString() };
          try { await saveAnalysis(firestore, requestUid, session?.id ?? null, 'soil_analyses', analysis); }
          catch { if (latest.current === requestIdentity) toast({ variant: 'destructive', title: t("Result not saved"), description: t('Your information could not be saved right now. Check your connection and try again.') }); }

        }
      }
    });
  }

  return (
    <div>
      <header className="p-4 md:p-6 border-b bg-card">
        <h1 className="font-headline text-2xl font-bold tracking-tight">{t('Soil Health Analysis')}</h1>
        <p className="text-muted-foreground">{t('Analyze soil nutrients and receive expert fertilizer recommendations.')}</p>
      </header>
      <div className="p-4 md:p-6 grid md:grid-cols-2 gap-8 max-w-6xl mx-auto">
        <Card className="bg-card">
          <CardHeader>
            <CardTitle>{t('Soil Data Input')}</CardTitle>
            <CardDescription>{t("Select the units printed on your soil test. ppm and kg/ha are not interchangeable.")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <label>{t("Soil test units")}<select aria-label={t("Soil test units")} className="ml-3 p-2" value={unit} onChange={e => { generation.current++; stopAdviceAudio(); setUnit(e.target.value as 'ppm' | 'kg/ha'); setRecommendations(null); }}><option value="ppm">{t("ppm")}</option><option value="kg/ha">{t("kg/ha")}</option></select></label>
                <FormField control={form.control} name="nitrogen" render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Nitrogen (N)')}</FormLabel>
                    <FormControl><Input type="number" placeholder={t("e.g., 100")} {...field} value={field.value ?? ''} required disabled={isPending} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="phosphorus" render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Phosphorus (P)')}</FormLabel>
                    <FormControl><Input type="number" placeholder={t("e.g., 50")} {...field} value={field.value ?? ''} required disabled={isPending} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="potassium" render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Potassium (K)')}</FormLabel>
                    <FormControl><Input type="number" placeholder={t("e.g., 75")} {...field} value={field.value ?? ''} required disabled={isPending} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="ph" render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Soil pH')}</FormLabel>
                    <FormControl><Input type="number" step="0.1" placeholder={t("e.g., 6.5")} {...field} value={field.value ?? ''} required disabled={isPending} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <Button type="submit" className="w-full" disabled={isPending}>
                  {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bot className="mr-2 h-4 w-4" />}
                  {t('Generate AI Recommendations')}
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardHeader>
            <CardTitle>{t('AI Recommendations')}</CardTitle>
            <CardDescription>{t('Based on your input data.')}</CardDescription>
          </CardHeader>
          <CardContent>
            {isPending ? (
                 <div className="text-center text-muted-foreground h-full flex flex-col justify-center items-center">
                    <Loader2 className="h-12 w-12 mb-4 animate-spin text-primary" />
                    <p className='font-semibold'>{t('Our AI is analyzing your soil...')}</p>
                 </div>
            ) : recommendations ? (
              <div className="space-y-4">
                <AdviceVoice text={recommendations.map(rec => language === 'en' ? rec.recommendation : rec.recommendationLocal).filter(Boolean).join('\n\n')} requestKey={identity} />
                {recommendations.map((rec) => {
                  const Icon = levelIconMap[rec.title];
                  const colorClass = levelColorClasses[rec.level] || "bg-gray-100 border-gray-400";
                  const iconColorClass = levelIconColorClasses[rec.level] || 'text-gray-600';
                  const recommendationText = language === 'en' ? rec.recommendation : rec.recommendationLocal || t('Advice is not available in your selected language. Please retry.');
                  return (
                    <div key={rec.title} className={cn("flex items-start gap-4 p-3 rounded-lg border", colorClass)}>
                      <div className="p-2 bg-background/50 rounded-full">
                         {Icon && <Icon className={cn("h-6 w-6", iconColorClass)} />}
                      </div>
                      <div>
                        <h4 className="font-semibold">{t(rec.title as any)} - <span className='capitalize'>{rec.level === 'recorded' ? t('Based on your input data.') : t(rec.level)}</span></h4>
                        <p className="text-sm text-muted-foreground">{recommendationText}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center text-muted-foreground h-full flex flex-col justify-center items-center">
                <FlaskConical className="h-12 w-12 mb-4" />
                <p>{t('Analyze soil nutrients and receive expert fertilizer recommendations.')}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
