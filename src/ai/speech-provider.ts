/** Server-only Gemini REST speech transport. No prompts, keys or audio in logs.
 * API contract: https://ai.google.dev/gemini-api/docs/speech-generation
 * Keep the verified model/voice; no implicit language or model substitution.
 */
export function speechWav(data: string, mimeType: string): Buffer {
  if (!data || data.length > 28_000_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw new Error('Invalid speech audio');
  const bytes = Buffer.from(data, 'base64');
  if (/^audio\/(?:wav|wave|x-wav)(?:;|$)/i.test(mimeType)) {
    if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Invalid speech WAV');
    return bytes;
  }
  if (!/^audio\/(?:L16|pcm)(?:;|$)/i.test(mimeType) || !bytes.length || bytes.length % 2) throw new Error('Unsupported speech audio');
  const rate = Number(mimeType.match(/rate=(\d+)/i)?.[1] ?? 24000);
  const channels = Number(mimeType.match(/channels=(\d+)/i)?.[1] ?? 1);
  if (rate !== 24000 || channels !== 1) throw new Error('Unsupported speech audio format');
  const header = Buffer.alloc(44);
  header.write('RIFF'); header.writeUInt32LE(36 + bytes.length, 4); header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(bytes.length, 40);
  return Buffer.concat([header, bytes]);
}

export async function generateSpeech(input: { text: string; language: string; locale: string }, transport: typeof fetch = fetch) {
  if (typeof input.text !== 'string' || !input.text.trim() || input.text.length > 8000) throw new Error('Invalid speech text');
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) throw new Error('AI is not configured');
  const started = performance.now();
  const response = await transport('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal: AbortSignal.timeout(35_000),
    body: JSON.stringify({ contents: [{ parts: [{ text: `Read aloud exactly in ${input.language} (${input.locale}): ${input.text}` }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Algenib' } } } } }),
  });
  // Never propagate provider bodies that could echo input or credentials.
  if (!response.ok) throw new Error(`Speech provider HTTP ${response.status}`);
  const body = await response.json();
  const audio = body.candidates?.[0]?.content?.parts?.find((part: { inlineData?: { mimeType?: string } }) => part.inlineData?.mimeType?.startsWith('audio/'))?.inlineData;
  if (!audio) throw new Error('No speech audio returned');
  console.info(`[timing] tts.provider ${Math.round(performance.now() - started)}ms`);
  const conversion = performance.now();
  const media = 'data:audio/wav;base64,' + speechWav(audio.data, audio.mimeType).toString('base64');
  console.info(`[timing] tts.wav-conversion ${Math.round(performance.now() - conversion)}ms`);
  return { media };
}
