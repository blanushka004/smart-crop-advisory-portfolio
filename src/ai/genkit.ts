import {genkit} from 'genkit';
import {googleAI} from '@genkit-ai/google-genai';
import { primaryAiModel } from '@/ai/model-adapter';

export function requireAiConfiguration() {
  if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) throw new Error('AI is not configured. Set GEMINI_API_KEY or GOOGLE_API_KEY in .env.local and restart the server.');
}

// The former 2.5 Flash default returns 404 for this configured account.
// Keep model selection explicit and overridable without changing credentials.
export const advisoryModel = primaryAiModel;

export const ai = genkit({
  plugins: [googleAI({ apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY })],
  model: advisoryModel,
});
