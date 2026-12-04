
'use client';
import { AdviceVoice } from '@/components/features/advice-voice';
import { stopAdviceAudio } from '@/lib/advice-audio';

import { useFarmer } from '@/hooks/use-farmer';
import { buildFarmerContext } from '@/lib/farmer';
import { saveAnalysis } from '@/firebase/farmer-writes';

import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import { classifyCropImageAction, explainCropDiagnosisAction } from '@/app/actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Upload, Loader2, Percent, X, Image as ImageIcon, TriangleAlert, Leaf, ShieldCheck, Bug, Bot } from 'lucide-react';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { ScrollArea } from '../ui/scroll-area';
import { useLocationContext } from '@/components/features/permissions-manager';
import { useFirestore, useUser } from '@/firebase';
import { collection, doc } from 'firebase/firestore';
import { addDocumentNonBlocking, setDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { diagnosisGuidanceItems } from '@/lib/diagnosis-guidance';

type DiagnosisResult = {
  classifier?: { status: string; top: Array<{ classId: string; score: number }>; modelRevision?: string; threshold: number; method: string };
  identification: {
    isPlant: boolean;
    commonName: string;
    latinName: string;
  };
  diagnosis: {
    isHealthy: boolean;
    issue: string;
    confidence: number;
    remedy: string;
    remedyLocal: string;
  };
};

export function PestDiagnosisForm() {
  const [preview, setPreview] = useState<string | null>(null);
  const [dataUri, setDataUri] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [result, setResult] = useState<DiagnosisResult | null>(null);
  const [isClassifying, setIsClassifying] = useState(false);
  const [isExplaining, setIsExplaining] = useState(false);
  const isPending = isClassifying || isExplaining;
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t, language } = useLocationContext();
  const firestore = useFirestore();
  const { user } = useUser();
  const { farmer, session } = useFarmer();
  const identity = `${user?.uid ?? ''}:${session?.id ?? ''}:${language}`;
  const latest = useRef(identity);
  latest.current = identity;

  const uploadGeneration = useRef(0);
  useEffect(() => {
    const requestGeneration = uploadGeneration;
    requestGeneration.current++;
    setResult(null); setPreview(null); setDataUri(null); setDescription('');
    return () => { requestGeneration.current++; };
  }, [identity]);
  const placeholderImage = PlaceHolderImages.find(p => p.id === 'pest-upload-placeholder');
  const displayedGuidance = result ? (language === 'en' ? result.diagnosis.remedy : result.diagnosis.remedyLocal || t('Advice is not available in your selected language. Please retry.')) : '';
  const guidanceItems = diagnosisGuidanceItems(displayedGuidance);
  const diagnosisVoiceText = result && !isExplaining ? [
    result.diagnosis.issue,
    displayedGuidance,
    t('Only tomato two-spotted spider mite is an explicit pest class. Other pests, unsupported crops and unclear images need specialist review.'),
    t('The acceptance threshold is 0.85. It is a conservative product setting, not a clinically or agronomically validated cutoff.'),
  ].filter(Boolean).join(' ') : '';

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const generation = ++uploadGeneration.current;
      setPreview(null); setDataUri(null); setResult(null);
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast({ variant: 'destructive', title: t("Unsupported file"), description: t("Select JPEG, PNG or WebP.") }); return; }
      if (file.size > 4 * 1024 * 1024) { // 4MB limit for GenAI API
        toast({
          variant: 'destructive',
          title: t("File too large"),
          description: t("Please upload an image smaller than 4MB."),
        });
        return;
      }
      const reader = new FileReader();
      const readStarted = performance.now();
      reader.onerror = () => toast({ variant: 'destructive', title: t("Read failed"), description: t("Please select the image again.") });
      reader.onload = () => {
        if (generation !== uploadGeneration.current) return;
        performance.measure('diagnosis.image-read', { start: readStarted, end: performance.now() });
        setPreview(reader.result as string);
        setDataUri(reader.result as string);
      };
      reader.readAsDataURL(file);
      setResult(null); // Reset result when new image is selected
    }
  };
  
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dataUri) {
      toast({
        variant: 'destructive',
        title: t("No image selected"),
        description: t("Please select an image to diagnose."),
      });
      return;
    }
    
    stopAdviceAudio();
    const formData = new FormData();
    formData.append('photoDataUri', dataUri);
    formData.append('description', description);
    formData.append('language', language);
    formData.append('farmerContext', JSON.stringify(buildFarmerContext(farmer)));
    const requestIdentity = identity;
    const requestUid = user?.uid;
    const requestUpload = uploadGeneration.current;

    setIsClassifying(true);
    const classifyStarted = performance.now();
    void (async () => {
      const response = await classifyCropImageAction(formData).catch(() => ({ error: 'Image processing failed. Check that the image is JPEG, PNG or WebP and under 4 MB, then retry.', identification: undefined, diagnosis: undefined, classifier: undefined }));
      if (latest.current !== requestIdentity || requestUpload !== uploadGeneration.current) return;
      performance.measure('diagnosis.classifier-visible', { start: classifyStarted, end: performance.now() });
      setIsClassifying(false);
      if (response.error) {
        toast({
          variant: 'destructive',
          title: t("Diagnosis Failed"),
          description: t(response.error),
        });
        setResult(null);
      } else if (response.identification && response.diagnosis && response.classifier) {
        const classifierResult = {
          classifier: response.classifier,
          identification: response.identification,
          diagnosis: response.diagnosis,
          description, language,
          createdAt: new Date().toISOString(),
        };
        setResult(classifierResult);
        if (response.classifier.status === 'classified') {
          setIsExplaining(true);
          const explanationStarted = performance.now();
          const explained = await explainCropDiagnosisAction(formData, response).catch(() => response);
          if (latest.current !== requestIdentity || requestUpload !== uploadGeneration.current) return;
          performance.measure('diagnosis.guidance-ready', { start: explanationStarted, end: performance.now() });
          setIsExplaining(false);
          if (!('error' in explained) && explained.identification && explained.diagnosis) {
            classifierResult.identification = explained.identification;
            classifierResult.diagnosis = explained.diagnosis;
            setResult({ ...classifierResult });
          }
        }
        if (requestUid) {
          try { await saveAnalysis(firestore, requestUid, session?.id ?? null, 'diagnoses', classifierResult); }
          catch { if (latest.current === requestIdentity) toast({ variant: 'destructive', title: t("Result not saved"), description: t('Your information could not be saved right now. Check your connection and try again.') }); }

        }
      }
    })().finally(() => { if (latest.current === requestIdentity) { setIsClassifying(false); setIsExplaining(false); } });
  };

  const handleReset = () => {
    uploadGeneration.current++;
    setPreview(null);
    setDataUri(null);
    setResult(null);
    setDescription('');
    if(fileInputRef.current) {
        fileInputRef.current.value = "";
    }
  }

  return (
    <div className="grid md:grid-cols-2 gap-8 max-w-6xl mx-auto animate-in fade-in duration-700">
      <Card className="bg-card border-none shadow-xl rounded-[2.5rem] overflow-hidden">
        <CardHeader className="bg-primary/5 p-8 border-b">
          <CardTitle className="text-2xl font-black">{t('Upload Plant Image')}</CardTitle>
          <CardDescription className="text-muted-foreground">{t('Select a clear photo of the plant for AI analysis.')}</CardDescription>
        </CardHeader>
        <CardContent className="p-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="relative border-4 border-dashed border-muted rounded-[2rem] p-4 h-80 flex items-center justify-center text-center group transition-colors hover:border-primary/50">
              {preview ? (
                <>
                  <Image src={preview} alt={t("Plant preview")} fill className="object-cover rounded-[1.5rem]" />
                  <Button type="button" variant="destructive" size="icon" className="absolute top-4 right-4 h-10 w-10 z-10 rounded-full shadow-lg" onClick={handleReset}>
                    <X className="h-5 w-5" />
                    <span className="sr-only">{t("Remove image")}</span>
                  </Button>
                </>
              ) : (
                <div className="flex flex-col items-center gap-4 text-muted-foreground">
                  <Leaf aria-hidden="true" className="h-32 w-32 text-primary/30" />
                  <div className="space-y-1">
                    <p className="font-black text-lg">{t('Tap to select plant image')}</p>
                    <p className="text-xs uppercase tracking-widest font-bold opacity-60">{t("Max size 4MB")}</p>
                  </div>
                </div>
              )}
              <Input
                ref={fileInputRef}
                id="picture"
                name="picture"
                type="file"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                accept="image/png, image/jpeg, image/webp"
                onChange={handleFileChange}
                disabled={isPending}
              />
            </div>

            <div className="space-y-2">
                <Label htmlFor="description" className="text-xs font-black uppercase text-muted-foreground tracking-widest">{t('Optional Symptoms')}</Label>
                <Textarea
                id="description"
                name="description"
                placeholder={t("e.g., 'Yellow spots on lower leaves...'")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isPending}
                className="rounded-2xl bg-muted/30 border-none h-24 text-base p-4"
                />
            </div>
            
            <Button type="submit" className="w-full h-14 rounded-2xl text-lg font-black shadow-xl" disabled={!preview || isPending}>
              {isPending ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Upload className="mr-2 h-5 w-5" />}
              {t('Start AI Diagnosis')}
            </Button>
          </form>
        </CardContent>
      </Card>
      
      <Card className="bg-card border-none shadow-xl rounded-[2.5rem] flex flex-col overflow-hidden">
        <CardHeader className="bg-primary/5 p-8 border-b">
          <CardTitle className="text-2xl font-black">{t('Diagnosis Result')}</CardTitle>
          <CardDescription className="text-muted-foreground">{t('AI image assessment and suggested next steps.')}</CardDescription>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col items-center justify-center p-8">
          {isClassifying && (
            <div className="flex flex-col items-center gap-6 text-muted-foreground">
              <div className="relative">
                <Loader2 className="h-16 w-16 animate-spin text-primary opacity-20" />
                <Bot className="h-8 w-8 text-primary absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
              </div>
              <div className="text-center">
                <p className="font-black text-2xl text-foreground">{t('Analyzing Plant...')}</p>
                <p className="text-sm italic">{t('Reviewing the image...')}</p>
              </div>
            </div>
          )}
          {!isClassifying && result && (
             <div className="w-full h-full flex flex-col space-y-6">
                {result.classifier?.status === 'unknown' || !result.identification.isPlant ? (
                    <div className="flex flex-col items-center gap-6 text-muted-foreground text-center py-10">
                        <TriangleAlert className="h-16 w-16 text-destructive" />
                        <div>
                          <p className="font-black text-2xl text-foreground">{t('Unsupported or uncertain image')}</p>
                          <p className="text-sm">{t('Please ensure the plant is centered and clearly visible.')}</p><AdviceVoice text={language === 'en' ? result.diagnosis.remedy : result.diagnosis.remedyLocal} requestKey={identity} />
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="bg-muted/30 p-6 rounded-[2rem] flex items-center gap-4">
                            <div className="p-4 bg-primary/10 rounded-2xl">
                              <Leaf className="h-10 w-10 text-primary" />
                            </div>
                            <div>
                                <h4 className="text-2xl font-black">{result.identification.commonName}</h4>
                                <p className="text-sm font-bold text-muted-foreground italic uppercase tracking-wider">{result.identification.latinName}</p>
                            </div>
                        </div>

                        {result.classifier && <details className="text-sm break-words"><summary>{t('Supported model and alternative classes')}</summary><p>{result.classifier.method}</p><ul>{result.classifier.top.map(item => <li key={item.classId}>{t(item.classId.replaceAll('___', ': ').replaceAll('_', ' '))}: {(item.score * 100).toFixed(1)}%</li>)}</ul></details>}
                        <div className="text-center space-y-2 py-4">
                            <div className="mx-auto h-20 w-20 rounded-full bg-muted/50 flex items-center justify-center mb-2">
                               {result.diagnosis.isHealthy ? <ShieldCheck className="h-12 w-12 text-primary" /> : <Bug className="h-12 w-12 text-destructive" />}
                            </div>
                            <h3 className="text-3xl font-black">{result.diagnosis.issue}</h3>
                            {!result.diagnosis.isHealthy && (
                            <div className="flex items-center justify-center gap-2">
                                <Badge variant="secondary" className="bg-primary/10 text-primary border-none font-black px-4 py-1">
                                  {t('Uncalibrated classifier score')}: {(result.diagnosis.confidence * 100).toFixed(0)}%
                                </Badge>
                            </div>
                            )}
                        </div>
                        
                        <Card className="flex-1 bg-muted/20 border-none rounded-[2rem]">
                            <CardHeader className="p-6 pb-2">
                                <CardTitle className="text-lg font-black flex items-center gap-2 uppercase tracking-widest text-primary">
                                    <Bot className="h-5 w-5"/>
                                    {t(result.diagnosis.isHealthy ? t("Plant Care Tips") : t("Recommended Action"))}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="p-6 pt-2">
                                {isExplaining && <p role="status" className="text-sm text-muted-foreground mb-3"><Loader2 className="inline mr-2 h-4 w-4 animate-spin" />{t('Preparing detailed guidance...')}</p>}
                                <p className="text-sm text-muted-foreground mb-3">{t('The classifier prediction is shown above. Review these actions before treatment:')}</p>
                                <ScrollArea className="max-h-56">
                                  <ol className="space-y-3 pl-5 list-decimal" data-testid="diagnosis-actions">
                                    {guidanceItems.map((item, index) => <li key={`${index}:${item.slice(0, 24)}`} className="text-base font-bold text-foreground/80 leading-relaxed pl-1">{item}</li>)}
                                  </ol>
                                </ScrollArea>
                                <div className="mt-5 rounded-xl border bg-background/70 p-4">
                                  <h4 className="font-black mb-2">{t('Limitations')}</h4>
                                  <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
                                    <li>{t('Only tomato two-spotted spider mite is an explicit pest class. Other pests, unsupported crops and unclear images need specialist review.')}</li>
                                    <li>{t('The acceptance threshold is 0.85. It is a conservative product setting, not a clinically or agronomically validated cutoff.')}</li>
                                  </ul>
                                </div>
                                <div data-testid="diagnosis-voice"><AdviceVoice text={diagnosisVoiceText} language={language} requestKey={identity + ':' + uploadGeneration.current} /></div>
                            </CardContent>
                        </Card>
                    </>
                )}
             </div>
          )}
          {!isClassifying && !result && (
            <div className="flex flex-col items-center gap-6 text-muted-foreground/40 py-20">
              <div className="p-10 bg-muted/20 rounded-full">
                <ImageIcon className="h-20 w-20" />
              </div>
              <p className="font-black text-xl text-center max-w-xs">{t('Awaiting plant image for strategic diagnosis.')}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
