'use server';
/**
 * @fileOverview AI-powered soil health analysis and recommendation flow.
 *
 * - getSoilHealthRecommendation - A function that provides tailored soil health advice.
 * - SoilHealthInput - The input type for the getSoilHealthRecommendation function.
 * - SoilHealthOutput - The return type for the getSoilHealthRecommendation function.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { runAiPrompt } from '@/ai/model-adapter';

const SoilHealthInputSchema = z.object({
  farmerContext: z.any().optional(),
  unit: z.enum(['ppm', 'kg/ha']),
  nitrogen: z.number().finite().nonnegative().describe('Nitrogen (N) level in ppm or kg/ha.'),
  phosphorus: z.number().describe('Phosphorus (P) level in ppm or kg/ha.'),
  potassium: z.number().describe('Potassium (K) level in ppm or kg/ha.'),
  ph: z.number().finite().min(0).max(14).describe('The pH level of the soil.'),
  language: z.string().describe('The local language for the response (e.g., "Hindi", "Telugu").'),
});
export type SoilHealthInput = z.infer<typeof SoilHealthInputSchema>;

const RecommendationSchema = z.object({
  title: z.enum(['Nitrogen (N)', 'Phosphorus (P)', 'Potassium (K)', 'pH Level']),
  level: z.enum(['low', 'optimal', 'high', 'acidic', 'neutral', 'alkaline']),
  recommendation: z.string().describe('A detailed, actionable recommendation for the farmer to improve this specific soil component, in English.'),
  recommendationLocal: z.string().describe('The translated recommendation in the specified local language.'),
});

const SoilHealthOutputSchema = z.object({
  recommendations: z.array(RecommendationSchema),
});
export type SoilHealthOutput = z.infer<typeof SoilHealthOutputSchema>;


export async function getSoilHealthRecommendation(input: SoilHealthInput): Promise<SoilHealthOutput> {
  return soilHealthRecommendationFlow(input);
}

const prompt = ai.definePrompt({
  name: 'soilHealthRecommendationPrompt',
  input: { schema: SoilHealthInputSchema },
  output: { schema: SoilHealthOutputSchema },
  prompt: `You are a soil science expert providing advice to farmers in India.
Based on the following soil analysis data, provide a set of actionable recommendations.
For each nutrient (Nitrogen, Phosphorus, Potassium) and for the pH level, determine if the level is 'low', 'optimal', or 'high'. For pH, use 'acidic' (<6.0), 'neutral' (6.0-7.5), or 'alkaline' (>7.5).
Then, for each, provide a specific, helpful recommendation in English, and also translate that recommendation into the local language: {{language}}.

Interpret nutrients in {{unit}}. Do not equate ppm with kg/ha or assume universal nutrient thresholds. Extraction method, soil depth and local lab reference ranges are unknown; explain uncertainty and request the lab interpretation before recommending application rates.
Saved farmer/crop context: {{{json farmerContext}}}

Input Data:
- Nitrogen: {{nitrogen}}
- Phosphorus: {{phosphorus}}
- Potassium: {{potassium}}
- pH: {{ph}}

Generate one recommendation object for each of the four inputs, including both the English and translated recommendations.
`,
});

const soilHealthRecommendationFlow = ai.defineFlow(
  {
    name: 'soilHealthRecommendationFlow',
    inputSchema: SoilHealthInputSchema,
    outputSchema: SoilHealthOutputSchema,
  },
  async (input) => {
    const { output } = await runAiPrompt('soil.guidance', prompt, input);
    return output!;
  }
);
