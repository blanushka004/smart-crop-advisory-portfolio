
'use client';
import { AdviceVoice } from '@/components/features/advice-voice';
import { stopAdviceAudio } from '@/lib/advice-audio';

import { saveCropSession } from '@/firebase/farmer-writes';
import { reportSessionPermissionError } from '@/firebase/session-errors';
import { useFarmer } from '@/hooks/use-farmer';

import { useState, useRef, useEffect, useTransition, useCallback, useMemo } from 'react';
import { getAdvisory, translateChatMessagesAction } from '@/app/actions';
import { useLocationContext } from '@/components/features/permissions-manager';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Bot, User, Send, Loader2, Languages, Mic, HelpCircle, Sparkles, X, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getLanguage, languages } from '@/lib/languages';
import { buildFarmerContext } from '@/lib/farmer';
import { localizedLabel } from '@/lib/localized-label';
import { useFirestore, useUser, useMemoFirebase, useCollection } from '@/firebase';
import { collection, doc, setDoc } from 'firebase/firestore';
import { clearChatHistory, searchFarmerQuestions, saveChatMessage, saveChatTranslation, selectOwnedChatHistory, type StoredChatMessage } from '@/firebase/chat-history';
import { getWeatherAction } from '@/app/weather/actions';
import { boundedChatContext, chatDisplayText, chatLanguageStorageKey, chatOriginalText, chatSourceFingerprint, detectChatSourceLanguage, resolveChatLanguage } from '@/lib/chat-language';
import { useBrowserTranslation } from '@/lib/browser-translations';
import type { LanguageCode } from '@/lib/languages';
import { formatInrRange } from '@/lib/formatting';

type Message = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  contentLocal?: string;
  audioUrl?: string;
  language?: string;
  isClarification?: boolean;
  recommendations?: any[];
  proposedUpdates?: Record<string, unknown>;
  storageId?: string;
  translations?: Record<string, string>;
  translationSourceFingerprints?: Record<string, string>;
};


const SpeechRecognition =
  typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;

function withClientDeadline<T>(work: Promise<T>, fallback: T, timeoutMs = 45_000): Promise<T> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    work.then(value => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

export function ChatInterface() {
  const [messageState, setMessageState] = useState<{ scope: string; items: Message[] }>({ scope: '', items: [] });
  const [query, setQuery] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [isClearing, setIsClearing] = useState(false);
  const [, startTransition] = useTransition();
  const [isRecording, setIsRecording] = useState(false);
  const [weatherAlerts, setWeatherAlerts] = useState<string[]>([]);
  const [translationStatus, setTranslationStatus] = useState<Record<number, 'pending' | 'failed'>>({});
  const [translationRetry, setTranslationRetry] = useState(0);

  const { context, language: applicationLanguage, location } = useLocationContext();
  const { user } = useUser();
  const firestore = useFirestore();
  
  const farmerRef = useMemoFirebase(() => (user && firestore ? doc(firestore, 'farmers', user.uid) : null), [user, firestore]);
  const { farmer: farmerProfile, profile, session, isLoading: farmerLoading } = useFarmer();
  const [chatLanguage, setChatLanguageState] = useState<LanguageCode>('en');
  const chatLanguageOwner = useRef<string | null>(null);
  const languageConfig = getLanguage(chatLanguage);
  const t = useBrowserTranslation(chatLanguage);
  const ownedFarmerProfile = user && farmerProfile?.id === user.uid ? farmerProfile : null;
  const chatRef = useMemoFirebase(() => (user && firestore ? collection(firestore, 'farmers', user.uid, 'chat_messages') : null), [user, firestore]);
  const { data: savedMessages } = useCollection<any>(chatRef);
  const historyMatches = useMemo(
    () => user ? searchFarmerQuestions(user.uid, savedMessages ?? [], historySearch) : [],
    [user, savedMessages, historySearch],
  );
  const ownerScope = user ? `${user.uid}:${session?.id ?? 'general'}` : '';
  const messages = useMemo(
    () => (messageState.scope === ownerScope ? messageState.items : []),
    [messageState, ownerScope],
  );
  const setMessages = useCallback((update: Message[] | ((current: Message[]) => Message[])) => {
    setMessageState(previous => {
      const current = previous.scope === ownerScope ? previous.items : [];
      return { scope: ownerScope, items: typeof update === 'function' ? update(current) : update };
    });
  }, [ownerScope]);

  const { toast } = useToast();
  const recognitionRef = useRef<any>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const loadedScope = useRef<string | null>(null);
  const chatReady = Boolean(user && !farmerLoading && loadedScope.current === ownerScope && messageState.scope === ownerScope);
  const busy = useRef(false);
  const clearingScope = useRef<string | null>(null);
  const pendingWrites = useRef(new Map<string, Set<Promise<unknown>>>());
  const currentOwnerScope = useRef(ownerScope);
  currentOwnerScope.current = ownerScope;
  const identity = `${user?.uid ?? ''}:${session?.id ?? ''}:${chatLanguage}:${ownedFarmerProfile?.planningDraft?.updatedAt ?? ''}`;
  const currentIdentity = useRef(identity);
  const requestGeneration = useRef(0);
  if (currentIdentity.current !== identity) {
    currentIdentity.current = identity;
    requestGeneration.current++;
  }
  useEffect(() => () => {
    // A visit has its own generation, even when the farmer returns to the same
    // session/language. An old reply must not persist or unlock a newer request.
    requestGeneration.current++;
    busy.current = false;
  }, [identity]);
  useEffect(() => {
    busy.current = false;
    setMessages(prev => prev.filter(m => m.content !== '...'));
  }, [chatLanguage, setMessages]);
  useEffect(() => {
    requestGeneration.current++;
    stopAdviceAudio();
    recognitionRef.current?.abort?.();
    setMessageState({ scope: ownerScope, items: [] });
    setQuery(''); setHistorySearch(''); setWeatherAlerts([]); setTranslationStatus({}); loadedScope.current = null; busy.current = false; clearingScope.current = null; setIsClearing(false); chatLanguageOwner.current = null;
  }, [ownerScope]);

  useEffect(() => {
    if (!user || chatLanguageOwner.current === user.uid || profile === null) return;
    let stored: string | null = null;
    try { stored = localStorage.getItem(chatLanguageStorageKey(user.uid)); } catch { /* Optional device cache. */ }
    setChatLanguageState(resolveChatLanguage(profile?.chatLanguage, stored, applicationLanguage));
    chatLanguageOwner.current = user.uid;
  }, [applicationLanguage, profile, user]);

  const setChatLanguage = useCallback((value: string) => {
    if (!user) return;
    const next = getLanguage(value).code as LanguageCode;
    requestGeneration.current++;
    stopAdviceAudio();
    recognitionRef.current?.abort?.();
    setIsRecording(false);
    setTranslationStatus({});
    setChatLanguageState(next);
    try { localStorage.setItem(chatLanguageStorageKey(user.uid), next); } catch { /* Optional device cache. */ }
    void setDoc(doc(firestore, 'farmers', user.uid), { chatLanguage: next, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {
      if (currentOwnerScope.current === ownerScope) toast({ variant: 'destructive', title: t('Error'), description: t('Your information could not be saved right now. Check your connection and try again.') });
    });
  }, [firestore, ownerScope, t, toast, user]);

  useEffect(() => {
    if (!user || savedMessages === null || loadedScope.current === ownerScope) return;
    const recent = selectOwnedChatHistory(user.uid, session?.id ?? null, savedMessages as StoredChatMessage[]);
    setMessageState({ scope: ownerScope, items: recent.map((item, index) => ({ id: Number(item.clientId) || index + 1, storageId: item.id, role: item.role, content: item.content, contentLocal: item.contentLocal, language: item.language, translations: item.translations, translationSourceFingerprints: item.translationSourceFingerprints })) });
    loadedScope.current = ownerScope;
  }, [savedMessages, user, session?.id, ownerScope]);

  useEffect(() => {
    if (!user || loadedScope.current !== ownerScope || !messages.length) return;
    const missing = messages.filter(message => message.content !== '...' && !chatDisplayText(message, chatLanguage) && !translationStatus[message.id]).slice(-20);
    if (!missing.length) return;
    setTranslationStatus(current => ({ ...current, ...Object.fromEntries(missing.map(message => [message.id, 'pending'])) }));
    const uid = user.uid;
    const scope = ownerScope;
    const generation = requestGeneration.current;
    const data = new FormData();
    data.set('language', chatLanguage);
    data.set('messages', JSON.stringify(missing.map(message => ({ id: String(message.id), text: message.role === 'assistant' && message.contentLocal && message.language !== 'en' ? message.contentLocal : message.content, sourceLanguage: message.language || 'en' }))));
    void withClientDeadline(translateChatMessagesAction(data), { error: 'Chat translation is unavailable. Please retry.' }).then(async result => {
      if (generation !== requestGeneration.current || currentOwnerScope.current !== scope) return;
      if (!('translations' in result) || !result.translations) {
        setTranslationStatus(current => ({ ...current, ...Object.fromEntries(missing.map(message => [message.id, 'failed'])) }));
        return;
      }
      const translated = new Map(result.translations.map(item => [Number(item.id), item.text]));
      setMessages(current => current.map(message => translated.has(message.id) ? { ...message, translations: { ...message.translations, [chatLanguage]: translated.get(message.id)! }, translationSourceFingerprints: { ...message.translationSourceFingerprints, [chatLanguage]: chatSourceFingerprint(message) } } : message));
      setTranslationStatus(current => {
        const next: Record<number, 'pending' | 'failed'> = { ...current };
        for (const message of missing) {
          if (translated.has(message.id)) delete next[message.id];
          else next[message.id] = 'failed';
        }
        return next;
      });
      await Promise.allSettled(missing.filter(message => message.storageId && translated.has(message.id)).map(message => saveChatTranslation(firestore, uid, message.storageId!, chatLanguage, translated.get(message.id)!, chatSourceFingerprint(message))));
    }).catch(() => {
      if (generation === requestGeneration.current && currentOwnerScope.current === scope) setTranslationStatus(current => ({ ...current, ...Object.fromEntries(missing.map(message => [message.id, 'failed'])) }));
    });
  }, [chatLanguage, firestore, messages, ownerScope, setMessages, translationRetry, translationStatus, user]);

  useEffect(() => {
    let cancelled = false;
    setWeatherAlerts([]);
    if (location) {
      const formData = new FormData();
      formData.append('latitude', String(location.coords.latitude));
      formData.append('longitude', String(location.coords.longitude));
      formData.append('language', chatLanguage);
    formData.append('farmerContext', JSON.stringify(buildFarmerContext(ownedFarmerProfile)));

      getWeatherAction(formData).then(res => {
        if (!cancelled && res.weather) {
          setWeatherAlerts(res.weather.alerts);
        }
      }).catch(() => { if (!cancelled) setWeatherAlerts([]); });
    }
    return () => { cancelled = true; };
  }, [location, chatLanguage, ownedFarmerProfile]);

  const queueChatWrite = useCallback((scope: string, farmerId: string, message: Omit<StoredChatMessage, 'id' | 'farmerId'>) => {
    const promise = saveChatMessage(firestore, farmerId, message);
    const scoped = pendingWrites.current.get(scope) ?? new Set<Promise<unknown>>();
    scoped.add(promise);
    pendingWrites.current.set(scope, scoped);
    void promise.catch(() => {
      if (currentOwnerScope.current === scope) toast({ variant: 'destructive', title: t('Error'), description: t('Your information could not be saved right now. Check your connection and try again.') });
    }).finally(() => {
      scoped.delete(promise);
      if (!scoped.size) pendingWrites.current.delete(scope);
    });
  }, [firestore, t, toast]);

  const processQuery = useCallback(async (text: string) => {
    if (farmerLoading || busy.current || clearingScope.current === ownerScope || !user || loadedScope.current !== ownerScope) return;
    const requestUid = user.uid;
    const requestScope = ownerScope;
    const requestTicket = ++requestGeneration.current;
    const trimmedText = text.trim();
    if (!trimmedText && messages.length === 0) return;

    stopAdviceAudio();
    busy.current = true;
    const userMessageId = Date.now();
    const sourceLanguage = detectChatSourceLanguage(trimmedText, chatLanguage);
    const newUserMessage: Message = { id: userMessageId, role: 'user', content: trimmedText || t('Requesting strategic recommendation...'), language: sourceLanguage, translations: { [sourceLanguage]: trimmedText || t('Requesting strategic recommendation...') } };
    const botMessageId = userMessageId + 1;
    const pendingBotMessage: Message = { id: botMessageId, role: 'assistant', content: '...' };

    setMessages(prev => [...prev, newUserMessage, pendingBotMessage]);
    setQuery('');
    queueChatWrite(requestScope, requestUid, { role: 'user', content: newUserMessage.content, translations: newUserMessage.translations, clientId: userMessageId, createdAt: new Date().toISOString(), language: sourceLanguage, sessionId: session?.id ?? null });
    
    startTransition(async () => {
      const formData = new FormData();
      formData.append('query', trimmedText || t('Get my recommendation'));
      formData.append('language', chatLanguage);
      formData.append('context', context || t("Unknown Location"));
      formData.append('userProfile', JSON.stringify(buildFarmerContext(ownedFarmerProfile, weatherAlerts)));
      formData.append('weatherAlerts', weatherAlerts.join(', ') || t("Weather alerts unavailable; do not infer safe weather."));
      formData.append('currentTime', new Date().toISOString());
      
      const history = boundedChatContext(messages);
      formData.append('history', JSON.stringify(history));

      const generationStart = performance.now();
      const result = await withClientDeadline(getAdvisory(formData), { error: 'AI advice is unavailable. Please retry.' });
      if (requestTicket !== requestGeneration.current || currentOwnerScope.current !== requestScope) return;
      performance.clearMeasures('advice.chat-action');
      performance.mark('advice.chat-text-ready');
      performance.measure('advice.chat-action', { start: generationStart, end: performance.now() });
      busy.current = false;

      if ('error' in result) {
        toast({ variant: "destructive", title: t('Error'), description: t(String(result.error || 'AI advice is unavailable. Please retry.')) });
        setMessages(prev => prev.filter(m => m.id !== botMessageId));
      } else {
        const assistantMessage = {
          role: 'assistant' as const, content: result.answerEnglish, contentLocal: result.answerLocal,
          clientId: botMessageId, createdAt: new Date().toISOString(), language: chatLanguage, translations: chatLanguage === 'en' ? { en: result.answerEnglish } : { en: result.answerEnglish, [chatLanguage]: result.answerLocal }, sessionId: session?.id ?? null,
        };
        queueChatWrite(requestScope, requestUid, assistantMessage);
        setMessages(prev =>
          prev.map(m => (m.id === botMessageId ? { 
            ...m, 
            content: result.answerEnglish, 
            contentLocal: result.answerLocal,
            language: chatLanguage,
            translations: assistantMessage.translations,
            isClarification: result.needsClarification,
            recommendations: result.recommendations,
            proposedUpdates: result.proposedUpdates
          } : m))
        );
      }
    });
  }, [messages, chatLanguage, context, ownedFarmerProfile, weatherAlerts, toast, t, user, session?.id, ownerScope, farmerLoading, queueChatWrite, setMessages]);

  const clearConversation = useCallback(async () => {
    if (!user || loadedScope.current !== ownerScope || clearingScope.current === ownerScope) return;
    const requestUid = user.uid;
    const requestScope = ownerScope;
    requestGeneration.current++;
    busy.current = false;
    stopAdviceAudio();
    recognitionRef.current?.abort?.();
    setIsRecording(false);
    clearingScope.current = requestScope;
    setIsClearing(true);
    try {
      await Promise.allSettled([...(pendingWrites.current.get(requestScope) ?? [])]);
      await clearChatHistory(firestore, requestUid, session?.id ?? null);
      if (currentOwnerScope.current !== requestScope) return;
      setMessageState({ scope: requestScope, items: [] });
      loadedScope.current = requestScope;
      toast({ title: t('Success'), description: t('Conversation cleared.') });
    } catch {
      if (currentOwnerScope.current === requestScope) toast({ variant: 'destructive', title: t('Error'), description: t('Your information could not be saved right now. Check your connection and try again.') });
    } finally {
      if (clearingScope.current === requestScope) clearingScope.current = null;
      if (currentOwnerScope.current === requestScope) setIsClearing(false);
    }
  }, [firestore, ownerScope, session?.id, t, toast, user]);

  useEffect(() => {
    if (SpeechRecognition) {
      const langConfig = getLanguage(chatLanguage);
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = langConfig?.speechCode || 'en-US';

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setQuery(transcript); // Farmer reviews/corrects the transcript before sending.
      };
      
      recognition.onerror = (event: any) => {
        setIsRecording(false);
        const message = event.error === 'not-allowed' ? t('Microphone permission was denied.') : event.error === 'no-speech' ? t('No speech was heard. Please try again.') : event.error === 'network' ? t('Speech service is unavailable. Check your connection and try again.') : t("Could not capture speech. Please try again.");
        toast({ variant: 'destructive', title: t('Error'), description: message });
      };
      recognition.onend = () => setIsRecording(false);
      recognitionRef.current = recognition;
      return () => { recognition.onresult = null; recognition.onerror = null; recognition.onend = null; recognition.abort(); recognitionRef.current = null; setIsRecording(false); };
    }
  }, [chatLanguage, user?.uid, session?.id, t, toast]);

  const startRecording = () => {
    if (!recognitionRef.current) { toast({ variant: 'destructive', title: t('Error'), description: t('Speech recognition is not supported by this browser.') }); return; }
    if (recognitionRef.current && !isRecording) {
      try {
        recognitionRef.current.start();
        setIsRecording(true);
      } catch {
        toast({ variant: 'destructive', title: t('Error'), description: t("Could not start the microphone. Please close any other recording app and try again.") });
      }
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current && isRecording) {
      recognitionRef.current.stop();
      setIsRecording(false);
    }
  };

  const confirmProposal = async (updates: Record<string, unknown>) => {
    if (!farmerRef || !user) return;
    const requestUid = user.uid;
    const requestScope = ownerScope;
    const requestFarmerRef = farmerRef;
    let savingSession = false;
    try {
      const crop = typeof updates.intendedCrop === 'string' ? updates.intendedCrop : session?.crop;
      if (updates.intendedCrop || updates.landSize || updates.variety || updates.sowingDate) {
        if (!crop) throw new Error(t('Select an active crop first.'));
        savingSession = true;
        await saveCropSession(firestore, requestUid, { crop, farmArea: typeof updates.landSize === 'number' ? updates.landSize : Number(session?.farmArea ?? ownedFarmerProfile?.farmArea), farmAreaUnit: session?.farmAreaUnit ?? ownedFarmerProfile?.farmAreaUnit ?? 'acre', variety: typeof updates.variety === 'string' ? updates.variety : session?.variety ?? '', sowingDate: typeof updates.sowingDate === 'string' ? updates.sowingDate : session?.sowingDate ?? '' });
        savingSession = false;
      }
      if (currentOwnerScope.current !== requestScope) return;
      if (typeof updates.name === 'string' && updates.name.trim()) await setDoc(requestFarmerRef, { name: updates.name.trim(), nameConfirmedBy: requestUid }, { merge: true });
      if (currentOwnerScope.current !== requestScope) return;
      setMessages(prev => prev.map(m => m.proposedUpdates === updates ? { ...m, proposedUpdates: undefined } : m));
      toast({ title: t('Success'), description: t("Confirmed farm details saved.") });
    } catch (e) {
      if (currentOwnerScope.current !== requestScope) return;
      if (!savingSession || !reportSessionPermissionError(e, requestUid)) toast({ variant: 'destructive', title: t('Error'), description: e instanceof Error ? e.message : t("Could not save changes.") });
    }
  };

  useEffect(() => {
    if (performance.getEntriesByName('advice.chat-text-ready').length) {
      performance.clearMeasures('advice.chat-text-render');
      performance.measure('advice.chat-text-render', 'advice.chat-text-ready');
      performance.clearMarks('advice.chat-text-ready');
    }
    const viewport = scrollAreaRef.current?.querySelector('[data-radix-scroll-area-viewport]');
    if (viewport) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  }, [messages]);

  return (
    <div className="flex flex-col h-full p-4 md:p-6 space-y-4 bg-background/50" data-testid="farmer-assistant" data-chat-language={chatLanguage}>
      {ownedFarmerProfile && !farmerLoading && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border p-3 text-sm">
          <div className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1">
            {ownedFarmerProfile.nameConfirmedBy === user?.uid && ownedFarmerProfile.name && (
              <span className="break-all">{ownedFarmerProfile.name}</span>
            )}
            {session ? (
              <span className="font-medium">{t('Crop you are growing')}: {localizedLabel(session.crop, t)} · {session.farmArea} {t(session.farmAreaUnit)}</span>
            ) : (
              <Link className="underline" href="/business">{t('Choose a crop in Farm Business')}</Link>
            )}
            {ownedFarmerProfile.planningDraft && (
              <span className="text-muted-foreground">{t('Planning draft')}: {localizedLabel(ownedFarmerProfile.planningDraft.crop, t)}</span>
            )}
          </div>
          <Dialog key={user?.uid} onOpenChange={open => { if (!open) setHistorySearch(''); }}>
            <DialogTrigger asChild>
              <Button type="button" size="sm" variant="outline">{t('Past questions')}</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('Past questions')}</DialogTitle>
                <DialogDescription>{t('Search the questions saved to your farmer profile across crop seasons.')}</DialogDescription>
              </DialogHeader>
              <Input aria-label={t('Search past questions')} placeholder={t('Search past questions')} value={historySearch} onChange={event => setHistorySearch(event.target.value)} />
              <div className="max-h-[50vh] overflow-y-auto" aria-live="polite">
                {historyMatches.length ? (
                  <ul className="divide-y">
                    {historyMatches.map(question => (
                      <li key={question.id ?? question.clientId} className="break-words py-2 text-sm">
                        <time className="block text-xs text-muted-foreground" dateTime={question.createdAt}>{question.createdAt?.slice(0, 10)}</time>
                        {question.content}
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted-foreground">{t('No matching questions')}</p>}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{t('Chat language changes only this conversation. Earlier messages are translated without changing their originals.')}</p>
        {messages.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={clearConversation} disabled={isClearing} aria-label={t('Clear conversation')}><X className="h-4 w-4 mr-2" />{t('Clear conversation')}</Button>}
      </div>
      <ScrollArea className="flex-1" ref={scrollAreaRef}>
        <div className="space-y-6 pr-4 pb-4 max-w-4xl mx-auto">
          {messages.map((message) => (
            <div key={message.id} data-testid={`chat-message-${message.role}`} data-message-id={message.storageId ?? String(message.id)} data-translation-status={chatDisplayText(message, chatLanguage) ? 'ready' : translationStatus[message.id] ?? 'source'} className={cn('flex items-start gap-4 animate-in fade-in slide-in-from-bottom-2', message.role === 'user' ? 'justify-end' : 'justify-start')}>
              {message.role === 'assistant' && (
                <Avatar className="h-10 w-10 border shadow-md bg-primary/10">
                  <AvatarFallback className="text-primary font-bold">{t("SA")}</AvatarFallback>
                </Avatar>
              )}
              <div className={cn('max-w-[85%] md:max-w-xl rounded-[2rem] p-6 shadow-lg border', message.role === 'user' ? "bg-primary text-primary-foreground border-transparent" : 'bg-card')}>
                {message.content === '...' ? (
                  <div className="flex items-center gap-3">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span className="text-sm italic font-medium opacity-70">{t('Preparing your answer…')}</span>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {message.isClarification && (
                      <div className="flex items-center gap-2 text-accent font-black text-xs uppercase tracking-widest">
                        <HelpCircle className="h-4 w-4" />
                        {t('Context Needed')}
                      </div>
                    )}
                    <p data-testid="chat-message-text" className="whitespace-pre-wrap leading-relaxed text-sm md:text-lg font-medium">{chatDisplayText(message, chatLanguage) || chatOriginalText(message)}</p>
                    {!chatDisplayText(message, chatLanguage) && translationStatus[message.id] === 'pending' && <p className="text-xs opacity-70" role="status">{t('Translating…')}</p>}
                    {!chatDisplayText(message, chatLanguage) && translationStatus[message.id] === 'failed' && <div className="flex flex-wrap items-center gap-2 text-xs" role="alert"><span>{t('Translation unavailable. Showing the original message.')}</span><Button type="button" size="sm" variant="ghost" onClick={() => { setTranslationStatus(current => { const next = { ...current }; delete next[message.id]; return next; }); setTranslationRetry(value => value + 1); }}>{t('Retry translation')}</Button></div>}

                    {message.proposedUpdates && Object.keys(message.proposedUpdates).length > 0 && (
                      <div className="pt-3 border-t flex flex-wrap gap-2"><span className="w-full text-xs font-bold text-muted-foreground">{t("Review proposed changes:")} {Object.entries(message.proposedUpdates).map(([key, value]) => `${t(({ name: 'Full Name', intendedCrop: 'Crop', landSize: 'Total Land', variety: 'Variety (Optional)', sowingDate: 'Sowing Date' } as Record<string, string>)[key] || key)}: ${value}`).join('; ')}{t(". Area is in")} {t(session?.farmAreaUnit ?? ownedFarmerProfile?.farmAreaUnit ?? 'acre')}{t(". Confirm before saving.")}</span><Button size="sm" onClick={() => confirmProposal(message.proposedUpdates!)}>{t("Confirm")}</Button><Button size="sm" variant="outline" onClick={() => setMessages(prev => prev.map(m => m.id === message.id ? { ...m, proposedUpdates: undefined } : m))}>{t("Cancel")}</Button></div>
                    )}
                    
                    {message.recommendations && message.recommendations.length > 0 && (
                      <div className="grid gap-3 pt-2">
                        {message.recommendations.map((rec, idx) => (
                          <div key={idx} className="bg-muted/50 p-4 rounded-3xl border border-primary/10 hover:border-primary/30 transition-colors">
                            <div className="flex justify-between items-start mb-2">
                                <h4 className="font-black text-primary text-xl flex items-center gap-2">
                                <Sparkles className="h-5 w-5" />
                                {localizedLabel(rec.crop, t)}
                                </h4>
                                <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
                                    <TrendingUp className="h-3 w-3 mr-1" />
                                    {t(Number.isFinite(rec.investmentMin) ? 'Reference estimate' : 'Crop')}
                                </Badge>
                            </div>
                            {message.language === chatLanguage && rec.reason && <p className="text-sm font-bold text-muted-foreground">{rec.reason}</p>}
                            <p className="text-xs mt-2 text-muted-foreground">{t('Expected yield, price and profit are ranges, not guarantees.')}</p>
                            {Number.isFinite(rec.investmentMin) && <p className="text-xs mt-2">{t('Investment')}: {formatInrRange(rec.investmentMin, rec.investmentMax, languageConfig.locale)}</p>}
                            {Number.isFinite(rec.expectedProfitMin) && <p className="text-xs">{t('Profit')}: {formatInrRange(rec.expectedProfitMin, rec.expectedProfitMax, languageConfig.locale)}</p>}
                            <div className="flex items-center justify-between mt-4 gap-3">
                                {Number.isFinite(rec.expectedYieldMin) && <p className="text-[10px] uppercase font-black text-muted-foreground">{t('Yield')}: {rec.expectedYieldMin.toLocaleString(languageConfig.locale)}–{rec.expectedYieldMax.toLocaleString(languageConfig.locale)} {t('quintal')}</p>}
                                <Button size="sm" variant="outline" className="h-10 rounded-xl px-6 font-black border-primary text-primary" onClick={() => processQuery(t('I want to plant') + ` ${rec.crop}`)}>
                                    {t('Start Growing')}
                                </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {message.role === 'assistant' && chatDisplayText(message, chatLanguage) && <AdviceVoice language={chatLanguage} text={chatDisplayText(message, chatLanguage)!} requestKey={identity + ':' + messages.length + ':' + message.id} />}
                  </div>
                )}
              </div>
            </div>
          ))}
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center text-center py-20 space-y-12 animate-in fade-in duration-1000">
              <div className="p-10 bg-primary/10 rounded-full shadow-inner animate-pulse">
                <Bot size={100} className="text-primary" />
              </div>
              <div className="space-y-4">
                <h3 className="text-4xl font-black tracking-tight">{t("Smart Crop Advisory")}</h3>
                <p className="text-muted-foreground text-xl max-w-md mx-auto leading-relaxed">{t('Your strategic advisor for yields, weather, and market profits.')}</p>
              </div>
            </div>
          )}
        </div>
      </ScrollArea>
      
      <div className="bg-card/80 backdrop-blur-md border-t p-4 -mx-4 -mb-4 sticky bottom-0 z-50">
        <div className="max-w-4xl mx-auto flex items-end gap-4">
          <div className="flex-1 bg-muted/50 rounded-[2.5rem] p-4 border shadow-inner transition-all focus-within:ring-4 ring-primary/10">
            <Textarea
              value={query}
              disabled={farmerLoading}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('Ask anything...')}
              className="border-none bg-transparent focus-visible:ring-0 resize-none min-h-[50px] text-lg font-medium"
              rows={1}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), processQuery(query))}
            />
            <div className="flex items-center justify-between px-2 pt-2 border-t mt-2">
              <Select value={chatLanguage} onValueChange={setChatLanguage}>
                <SelectTrigger data-testid="chat-language-select" className="w-fit h-9 border-none bg-primary/10 rounded-full px-4 text-[10px] uppercase font-black tracking-widest text-primary">
                  <Languages className="h-4 w-4 mr-2" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {languages.map((l) => <SelectItem key={l.code} value={l.code}>{l.nativeName}</SelectItem>)}
                </SelectContent>
              </Select>
              {isRecording && <span className="text-[10px] font-black text-destructive animate-pulse tracking-widest uppercase">{t('Listening...')} {languageConfig.speechCode}</span>}
            </div>
          </div>
          <div className="flex flex-col gap-4">
            <Button size="icon" aria-label={isRecording ? t('Stop') : t('Microphone access lets you speak a question. Your recognized text stays editable before sending.')} variant={isRecording ? 'destructive' : 'outline'} className="h-16 w-16 rounded-[1.5rem] shadow-xl hover:scale-105 active:scale-95 transition-all" disabled={farmerLoading} onClick={isRecording ? stopRecording : startRecording}>
              <Mic className="h-8 w-8" />
            </Button>
            {/* Obsolete/background server-action transitions must not lock a new draft. */}
            <Button size="icon" data-testid="chat-send" aria-label={t('Get my recommendation')} className="h-16 w-16 rounded-[1.5rem] shadow-xl hover:scale-105 active:scale-95 transition-all" onClick={() => processQuery(query)} disabled={!chatReady || busy.current || isClearing || !query.trim()}>
              <Send className="h-8 w-8" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
