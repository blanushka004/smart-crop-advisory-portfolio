'use server';
import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { runAiPrompt } from '@/ai/model-adapter';

const inputSchema = z.object({
  targetLanguage: z.string(),
  strictQuality: z.boolean().optional(),
  messages: z.array(z.object({ id: z.string(), text: z.string(), sourceLanguage: z.string().optional() })).max(20),
});
const outputSchema = z.object({ messages: z.array(z.object({ id: z.string(), text: z.string() })) });

const prompt = ai.definePrompt({
  name: 'translateOwnedChatHistory',
  input: { schema: inputSchema },
  output: { schema: outputSchema },
  prompt: `Translate every message completely into {{{targetLanguage}}}. Produce natural sentences, never partial word substitution and never English words transliterated into another script. Translate common crop names, seasons and agricultural vocabulary into the normal farmer-facing terms used in the target language. Preserve every number exactly, and preserve the meaning of units, crop varieties, dates, geographic proper names and farmer names. Tokens shaped like ZXQKEEP0QXZ are protected values: copy every such token exactly, without translating, spacing or punctuation changes. Do not translate or alter the id. Return every input id exactly once. Output object property names must remain exactly id and text; translate only text values.
{{#if strictQuality}}A previous result failed language-quality validation. Rewrite from the source. Use the target language's native script for every ordinary word and sentence. Do not leave English filler, crop names or headings in the output.{{/if}}
{{#each messages}}
ID: {{{id}}}
SOURCE LANGUAGE: {{{sourceLanguage}}}
TEXT: {{{text}}}
{{/each}}`,
});

export async function translateChatHistory(input: z.infer<typeof inputSchema>) {
  return (await runAiPrompt('chat.translation', prompt, input)).output!;
}
