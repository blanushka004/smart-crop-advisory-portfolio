'use server';

/**
 * @fileOverview Flow for diagnosing crop issues like pests and diseases based on image uploads.
 *
 * - diagnoseCropIssue - An asynchronous function that processes the image and returns a diagnosis.
 * - CropIssueDiagnosisInput - The input type for the diagnoseCropIssue function.
 * - CropIssueDiagnosisOutput - The return type for the diagnoseCropIssue function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';
import { runAiPrompt } from '@/ai/model-adapter';

const CropIssueDiagnosisInputSchema = z.object({
  farmerContext: z.any().optional(),
  classifier: z.any().optional(),
  photoDataUri: z
    .string()
    .describe(
      "A photo of a plant, as a data URI that must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'."
    ),
    description: z.string().describe('A description of the plant and its symptoms, provided by the farmer.'),
    language: z.string().describe('The local language for the response (e.g., "Hindi", "Telugu").'),
});
export type CropIssueDiagnosisInput = z.infer<typeof CropIssueDiagnosisInputSchema>;

const CropIssueDiagnosisOutputSchema = z.object({
  identification: z.object({
    isPlant: z.boolean().describe('Whether or not the image contains a plant.'),
    commonName: z.string().describe('The common name of the identified plant (e.g., "Tomato").'),
    latinName: z.string().describe('The Latin scientific name of the identified plant (e.g., "Solanum lycopersicum").'),
  }),
  diagnosis: z.object({
      isHealthy: z.boolean().describe('Whether the plant appears to be healthy or not.'),
      issue: z.string().describe('The specific name of the pest or disease, or "Healthy" if no issue is found.'),
      confidence: z.number().min(0).max(1).describe('The confidence level of the diagnosis (0-1).'),
      remedy: z.string().describe('A detailed remedy or treatment plan in English. If healthy, provide general care tips in English.'),
      remedyLocal: z.string().describe('The translated remedy in the specified local language.'),
  }),
});
export type CropIssueDiagnosisOutput = z.infer<typeof CropIssueDiagnosisOutputSchema>;

export async function diagnoseCropIssue(input: CropIssueDiagnosisInput): Promise<CropIssueDiagnosisOutput> {
  return cropIssueDiagnosisFlow(input);
}

const cropIssueDiagnosisPrompt = ai.definePrompt({
  name: 'cropIssueDiagnosisPrompt',
  input: {schema: CropIssueDiagnosisInputSchema},
  output: {schema: CropIssueDiagnosisOutputSchema},
  prompt: `You are a dual-function AI: first an expert botanist, then an expert in plant pathology for Indian agriculture. A farmer has provided a photo and a description of a plant.

A trained classifier has already produced this result: {{{json classifier}}}. When present, its top class is the diagnosis signal: explain ONLY that class, do not substitute your own image-based diagnosis. Translate the class name accurately into {{language}} for issue. Describe alternative top classes as uncertain possibilities. Scores are uncalibrated relative model scores, never probabilities of correct diagnosis. The model supports only 38 leaf classes in 14 crops, with tomato two-spotted spider mite as its sole explicit pest class; no general pest detector. Field accuracy and unknown-image rejection are unvalidated.

**Step 1: Plant Identification**
First, identify the plant in the image.
- Determine if the image actually contains a plant.
- If it is a plant, provide its common name in {{language}} and its Latin scientific name.

**Step 2: Health Diagnosis**
After identifying the plant, diagnose its health based on the image and the farmer's description.
- Determine if the plant is healthy or has an issue.
- If there is an issue, identify the specific pest or disease. Your knowledge base includes, but is not limited to:
  - **Fungal Diseases:** Powdery Mildew, Downy Mildew, Rusts, Blight, Anthracnose, Fusarium Wilt, Verticillium Wilt, Rice Blast.
  - **Bacterial Diseases:** Bacterial Leaf Spot, Crown Gall, Bacterial Blight, Canker, Soft Rot.
  - **Viral Diseases:** Mosaic Virus, Leaf Curl Virus, Tomato Spotted Wilt Virus.
  - **Pests:** Aphids, Spider Mites, Whiteflies, Thrips, Caterpillars, Mealybugs, Fruit flies, Bollworms.
  - **Nematodes:** Root-knot nematodes.
- Write the issue/condition name in {{language}}, using its native script.
- Provide a confidence score (0-1) for your diagnosis.
- Provide a detailed, actionable remedy in English. This should include both organic and chemical treatment options where applicable, and steps for prevention.
- If the plant is healthy, state that and provide some general care and wellness tips for that specific plant in English.
- **Finally, translate the remedy/care tips into the local language: {{language}}.**

Image-based assessment is uncertain. Give plausible alternatives and suggest local expert confirmation before chemical treatment. Do not treat the confidence score as a calibrated probability. Saved crop context: {{{json farmerContext}}}
Farmer's Description: {{description}}
Photo: {{media url=photoDataUri}}
`,
});

const cropIssueDiagnosisFlow = ai.defineFlow(
  {
    name: 'cropIssueDiagnosisFlow',
    inputSchema: CropIssueDiagnosisInputSchema,
    outputSchema: CropIssueDiagnosisOutputSchema,
  },
  async input => {
    const {output} = await runAiPrompt('diagnosis.explanation', cropIssueDiagnosisPrompt, input);
    if (!output) {
      throw new Error("The AI model failed to return a valid diagnosis. This could be due to a problem with the image or an issue with the AI service. Please try again.");
    }
    return output;
  }
);
