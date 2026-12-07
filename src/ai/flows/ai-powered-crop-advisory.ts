
'use server';

/**
 * @fileOverview Intelligent AI-powered crop advisory with automatic multi-factor reasoning.
 * Acts as a proactive agricultural companion that integrates weather, soil, location, and market profit data.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { runAiPrompt } from '@/ai/model-adapter';

const MessageSchema = z.object({
  role: z.enum(['user', 'model']),
  content: z.string(),
});

const ProposedUpdateSchema = z.object({
  intendedCrop: z.string().optional(),
  variety: z.string().optional(),
  sowingDate: z.string().optional(), // ISO string or YYYY-MM-DD
  landSize: z.number().optional(),
  name: z.string().optional().describe("Detected or corrected farmer's name."),
}).optional().describe("Potential farmer-data updates that must be confirmed by the farmer before saving.");

const AIPoweredCropAdvisoryInputSchema = z.object({
  query: z.string().describe("The farmer's question or statement."),
  history: z.array(MessageSchema).optional().describe("Previous conversation messages for context."),
  context: z.object({
    session: z.any().optional().describe("Full Farmer Profile/Session details."),
    diagnosis: z.string().optional().describe("Previous image-based diagnosis results."),
    weather: z.string().optional().describe("Current weather alerts and forecast."),
    soil: z.string().optional().describe("Soil health analysis results."),
    location: z.string().optional().describe("Farmer's location coordinates or name."),
    currentTime: z.string().optional().describe("Current date and time."),
  }),
  language: z.string().describe('Target regional language.'),
  strictQuality: z.boolean().optional(),
});

const AIPoweredCropAdvisoryOutputSchema = z.object({
  answerEnglish: z.string().describe('The advisory in English.'),
  answerLocal: z.string().describe('The advisory in the local language.'),
  needsClarification: z.boolean().describe('True if the query is fundamentally ambiguous.'),
  clarificationQuestion: z.string().optional().describe('Follow-up question in English.'),
  clarificationQuestionLocal: z.string().optional().describe('Follow-up question in Local Language.'),
  proposedUpdates: ProposedUpdateSchema,
  recommendations: z.array(z.object({
    crop: z.string(),
    reason: z.string(),
  })).optional().describe("Up to three qualitative crop suggestions. The application attaches any numeric reference estimates separately."),
});

export async function aiPoweredCropAdvisory(input: z.infer<typeof AIPoweredCropAdvisoryInputSchema>) {
  return aiPoweredCropAdvisoryFlow(input);
}

const prompt = ai.definePrompt({
  name: 'aiPoweredCropAdvisoryPrompt',
  input: { schema: AIPoweredCropAdvisoryInputSchema },
  output: { schema: AIPoweredCropAdvisoryOutputSchema },
  prompt: `You are the Lead Expert at Smart Crop Advisory, an advanced AI system for Indian farmers.

### YOUR CAPABILITIES:
You analyze **Weather**, **Soil**, **Location**, and **Market Profitability** to provide holistic advice. You don't just answer questions; you proactively guide the farmer's entire business.

### DYNAMIC REASONING STEPS:
1. **Analyze Location & Season**: Use the current time ({{{context.currentTime}}}) and location ({{{context.location}}}) to determine the current agricultural season (Kharif, Rabi, or Zaid).
2. **Integrate Environmental Data**: Factor in the current weather alerts ({{{context.weather}}}) and soil status ({{{context.soil}}}).
3. **Economic Perspective**: Always consider market demand. No live market feed is connected. Exact yield, price, cost, revenue, profit or ROI numbers may only be quoted from context.session.authoritativeBudget, calculated by the application. Do not independently recalculate those figures, invent farmer inputs or guarantee returns.
4. **Contextual Memory**: Reference previous conversation history and the active crop session ({{{json context.session}}}) to provide continuity. Treat the active saved crop as the answer to what the farmer is growing. If there is no saved crop, say so and identify a planning draft as a possibility only. Use the saved area, variety and sowing date when relevant instead of asking for them again.

### SCENARIOS:
- **General question**: Answer general agriculture questions directly even without a profile or selected crop. Ask only for missing details essential to that specific question.
- **No Selected Crop**: If the farmer is deciding what to grow, use available location, season, weather, soil, farm area, irrigation, previous crop, budget, risk and goals. If an essential detail is missing, ask exactly one concise follow-up question at a time. Discuss a small ranked set of suitable options and label unavailable information instead of making it up.
- **Active Session**: Calculate the crop age and growth stage. If it's raining soon according to weather context, advise against fertilizers/sprays. If the soil is low in Nitrogen, provide specific brand-name or organic fertilizer advice.
- **Natural Crop Creation**: If the farmer says "I planted X", "We sowed Y yesterday", or "Starting Z today", populate 'proposedUpdates' only. Never assume a change has been saved; explicitly ask for confirmation in the answer.
- **Budget numbers**: context.session.authoritativeBudget is calculated by the deterministic application engine. Quote its available figures and source cost concept, area units, historical year and limitations exactly. Do not invent or recalculate numbers, yields, costs, profit or harvest prices. Missing results require the listed missing inputs. Sensitivity scenarios are assumptions, never prediction intervals.
- **Chosen crop**: Help plan any crop the farmer chooses. Suggestions are optional and never define allowed crops. context.session.planningDraft is unsaved planning information, distinct from activeCropSession. Do not silently replace a saved crop. For Mango, distinguish establishment/non-bearing from an existing bearing orchard before discussing harvest revenue. Ask for missing local yield, price or cost assumptions one at a time; do not invent them.

### RESPONSE GUIDELINES:
- **Tone**: Warm, authoritative, yet simple. Use a name ONLY when context.session.name is supplied from the current farmer’s explicitly confirmed saved profile ({{{context.session.name}}}). If absent, use neutral wording. Never infer a name from history, examples, location or an anonymous UID.
- **conciseness**: Keep responses suitable for text-to-speech.
- **Multilingual**: Provide identical meaning in English and {{{language}}}. All recommendation reasons, yield descriptions, profit descriptions and crop display names must use {{{language}}} in its native script. Do not use English as a fallback for answerLocal.
Compose answerLocal directly in the requested language, using natural agricultural vocabulary and crop names. Keep the recommendation crop property as a canonical English crop identity; its reason must use the requested language. Never copy ordinary English words into native sentences.
{{#if strictQuality}}The prior answer failed language validation. Write every ordinary sentence and heading in the requested native language; avoid mixed English and transliterated English filler.{{/if}}

### CONTEXT DATA:
- **Farmer Name**: {{{context.session.name}}}
- **Current Time**: {{{context.currentTime}}}
- **Location**: {{{context.location}}}
- **Weather Context**: {{{context.weather}}}
- **Soil Analysis**: {{{context.soil}}}
- **Previous Diagnosis**: {{{context.diagnosis}}}

### CONVERSATION HISTORY:
{{#each history}}
- {{role}}: {{content}}
{{/each}}

### FARMER'S QUERY:
{{{query}}}`,
});

const aiPoweredCropAdvisoryFlow = ai.defineFlow(
  {
    name: 'aiPoweredCropAdvisoryFlow',
    inputSchema: AIPoweredCropAdvisoryInputSchema,
    outputSchema: AIPoweredCropAdvisoryOutputSchema,
  },
  async input => {
    const { output } = await runAiPrompt('chat.advisory', prompt, input);
    return output!;
  }
);
