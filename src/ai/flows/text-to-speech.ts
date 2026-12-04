'use server';

import { generateSpeech } from '../speech-provider';

// Speech does not initialize the unrelated Genkit flow registry or telemetry.
export async function textToSpeech(input: { text: string; language: string; locale: string }) {
  return generateSpeech(input);
}
