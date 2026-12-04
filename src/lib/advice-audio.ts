/** One playback owner across all advice cards. No text or farmer data is logged. */
let current: (() => void) | undefined;
const sessionWavCache = new Map<string, string>();
const pendingWav = new Map<string, Promise<{ audio?: string; error?: string }>>();
const MAX_CACHED_AUDIO = 16;

type PlaybackOptions = { text?: string; locale?: string; cacheKey?: string };
type PlaybackState = 'idle' | 'loading' | 'playing' | 'error';

function timing(name: string, started: number) {
  try { performance.measure(name, { start: started, end: performance.now() }); } catch { /* Timing is diagnostic only. */ }
}

function cacheAudio(key: string | undefined, audio: string) {
  if (!key) return;
  sessionWavCache.delete(key);
  sessionWavCache.set(key, audio);
  while (sessionWavCache.size > MAX_CACHED_AUDIO) sessionWavCache.delete(sessionWavCache.keys().next().value!);
}

export class AdviceAudio {
  private generation = 0;
  private audio: HTMLAudioElement | null = null;
  private utterance: SpeechSynthesisUtterance | null = null;
  private url: string | null = null;
  private cachedAudio: string | null = null;
  private cachedKey: string | undefined;
  private changed: (state: PlaybackState) => void;
  constructor(changed: (state: PlaybackState) => void) { this.changed = changed; }

  stop = () => {
    this.generation++;
    if (this.utterance && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    this.utterance = null;
    if (this.audio) { this.audio.onended = null; this.audio.onerror = null; this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); }
    this.audio = null;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    if (current === this.stop) current = undefined;
    this.changed('idle');
  };

  private playNative(options: PlaybackOptions, ticket: number, started: number) {
    if (!options.text || !options.locale || typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return false;
    const locale = options.locale.toLowerCase();
    const voice = speechSynthesis.getVoices().find(candidate => candidate.lang.toLowerCase() === locale);
    if (!voice) return false;
    const utterance = new SpeechSynthesisUtterance(options.text);
    utterance.lang = options.locale;
    utterance.voice = voice;
    utterance.onstart = () => {
      if (ticket !== this.generation) return;
      timing('advice.native-click-to-play', started);
      this.changed('playing');
    };
    utterance.onend = () => { if (ticket === this.generation) this.stop(); };
    utterance.onerror = () => { if (ticket === this.generation) { this.stop(); this.changed('error'); } };
    this.utterance = utterance;
    speechSynthesis.speak(utterance);
    return true;
  }

  async play(generate: () => Promise<{ audio?: string; error?: string }>, options: PlaybackOptions = {}) {
    current?.(); this.stop(); current = this.stop;
    const ticket = this.generation;
    const valid = () => ticket === this.generation;
    this.changed('loading');
    const started = performance.now();
    try {
      if (this.playNative(options, ticket, started)) return;
      const cached = (options.cacheKey && sessionWavCache.get(options.cacheKey)) || (options.cacheKey === this.cachedKey ? this.cachedAudio : null);
      let request: Promise<{ audio?: string; error?: string }> | undefined;
      if (!cached) {
        request = options.cacheKey ? pendingWav.get(options.cacheKey) : undefined;
        if (!request) {
          request = generate();
          if (options.cacheKey) {
            const key = options.cacheKey;
            pendingWav.set(key, request);
            const clear = () => { if (pendingWav.get(key) === request) pendingWav.delete(key); };
            void request.then(clear, clear);
          }
        }
      }
      const result = cached ? { audio: cached } : await request!;
      if (!cached) timing('advice.tts-request-and-download', started);
      if (!result.audio?.startsWith('data:audio/wav;base64,')) throw new Error('Invalid audio');
      const decodeStart = performance.now();
      const bytes = Uint8Array.from(atob(result.audio.split(',')[1]), c => c.charCodeAt(0));
      if (bytes.length <= 44 || String.fromCharCode(...bytes.slice(0, 4)) !== 'RIFF' || String.fromCharCode(...bytes.slice(8, 12)) !== 'WAVE') throw new Error('Invalid WAV');
      cacheAudio(options.cacheKey, result.audio);
      if (!valid()) return;
      this.cachedAudio = result.audio;
      this.cachedKey = options.cacheKey;
      this.url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      this.audio = new Audio(this.url);
      this.audio.onended = () => { if (valid()) this.stop(); };
      this.audio.onerror = () => { if (valid()) { this.stop(); this.changed('error'); } };
      timing('advice.wav-decode', decodeStart);
      const playbackStart = performance.now();
      await this.audio.play();
      if (!valid()) return;
      timing('advice.wav-decode-to-play', decodeStart);
      timing('advice.wav-playback-start', playbackStart);
      timing('advice.wav-click-to-play', started);
      this.changed('playing');
    } catch { if (valid()) { this.stop(); this.changed('error'); } }
  }
}

export function adviceAudioCacheKey(uid: string, language: string, text: string) {
  return `${uid}\u0000${language}\u0000${text}`;
}

export function stopAdviceAudio() { current?.(); }
export function adviceAudioCacheSize() { return sessionWavCache.size; }
