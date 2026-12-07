'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Play, StopCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLocationContext } from './permissions-manager';
import { useUser } from '@/firebase';
import { AdviceAudio, adviceAudioCacheKey } from '@/lib/advice-audio';
import { getSpeech } from '@/app/actions';
import { getLanguage } from '@/lib/languages';
import { useBrowserTranslation } from '@/lib/browser-translations';

export function AdviceVoice({ text, requestKey, language: languageOverride }: { text: string; requestKey: string; language?: string }) {
  const app = useLocationContext();
  const language = languageOverride || app.language;
  const languageConfig = getLanguage(language);
  const t = useBrowserTranslation(language);
  const { user } = useUser();
  const pathname = usePathname();
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  const player = useRef<AdviceAudio | null>(null);
  useEffect(() => {
    const audio = new AdviceAudio(setState); player.current = audio;
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.getVoices();
    return () => { audio.stop(); player.current = null; };
  }, [language, user?.uid, pathname, text, requestKey]);
  const active = state === 'playing' || state === 'loading';
  return <div className="space-y-2 pt-3" lang={languageConfig.speechCode}>
    <Button type="button" variant="secondary" size="sm" disabled={!text} onClick={() => {
      if (active) { player.current?.stop(); return; }
      void player.current?.play(() => {
        const data = new FormData(); data.set('text', text); data.set('language', language);
        return getSpeech(data);
      }, { text, locale: languageConfig.speechCode, cacheKey: adviceAudioCacheKey(user?.uid ?? 'anonymous-pending', language, text) });
    }} aria-label={t(active ? 'Stop' : 'Play advice')}>
      {state === 'loading' ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : active ? <StopCircle className="mr-2 h-4 w-4"/> : <Play className="mr-2 h-4 w-4"/>}
      {t(active ? 'Stop' : 'Play advice')}
    </Button>
    {state === 'error' && <p role="alert" className="text-sm">{t('Voice playback failed. Press Play to retry; the written advice remains available.')}</p>}
  </div>;
}
