'use server';

import { requiredNumber, validateImageDataUri } from '@/lib/validation';
import { areaToAcres, recommendCrops, referenceCropRecommendations } from '@/lib/farmer';
import { translate } from '@/lib/translations';
import { aiLanguageInstruction, getLanguage } from '@/lib/languages';
import { localizeCanonicalChatTerms } from '@/lib/localized-chat-terms';
import { protectChatTranslation, validateChatTranslation } from '@/lib/chat-language';
import { createCropPlan } from '@/lib/crop-planning';
import { farmerAiError } from '@/ai/model-adapter';

function aiError(error: unknown, fallback: string, language = 'en') {
  const classified = farmerAiError(language, error);
  return classified.category === 'unknown' ? fallback : translate(language, classified.message);
}

function timing(name: string, started: number) {
  if (process.env.NODE_ENV !== 'production') console.info(`[timing] ${name} ${Math.round(performance.now() - started)}ms`);
}

async function requireAi() {
  const started = performance.now();
  const { requireAiConfiguration } = await import('../ai/genkit.ts');
  requireAiConfiguration();
  timing('genkit.lazy-import', started);
}

export async function getAdvisory(formData: FormData) {
  try {
    const totalStarted = performance.now();
    await requireAi();
    const promptStarted = performance.now();
    const query = String(formData.get('query') ?? '').trim();
    if (!query || query.length > 8000) return { error: 'Enter a question up to 8,000 characters.' };
    const language = formData.get('language') as string || 'en';
    const historyStr = formData.get('history') as string;
    const history = historyStr ? JSON.parse(historyStr) : [];
    
    const location = String(formData.get('context') ?? '');
    const userProfileStr = formData.get('userProfile') as string;
    const userProfile = userProfileStr ? JSON.parse(userProfileStr) : {};
    if (userProfile.planningDraft) {
      const draft=userProfile.planningDraft;
      try { userProfile.authoritativeBudget=createCropPlan({crop:draft.crop,area:draft.area,areaUnit:draft.areaUnit,assumptions:draft.assumptions,budgetContext:draft.budgetContext}); }
      catch { userProfile.authoritativeBudget={status:'invalid-draft'}; }
    }

    const weatherAlerts = String(formData.get('weatherAlerts') ?? '');
    const diagnosisContext = String(formData.get('diagnosisContext') ?? '');
    const soilContext = String(formData.get('soilContext') ?? '');
    const currentTime = String(formData.get('currentTime') ?? '');

    const input = {
      query, 
      history: Array.isArray(history) ? history.slice(-8) : [],
      context: {
        session: userProfile,
        weather: weatherAlerts,
        diagnosis: diagnosisContext,
        soil: soilContext,
        location: location,
        currentTime: currentTime
      },
      language: aiLanguageInstruction(language)
    };
    timing('chat.prompt-construction', promptStarted);
    const requestStarted = performance.now();
    const { aiPoweredCropAdvisory } = await import('../ai/flows/ai-powered-crop-advisory.ts');
    let result = await aiPoweredCropAdvisory(input);
    if (language !== 'en') {
      const accept = (value: typeof result) => {
        const answer = localizeCanonicalChatTerms(value.answerLocal, language);
        const recommendations = value.recommendations?.map(item => ({ ...item, reason: localizeCanonicalChatTerms(item.reason, language) }));
        const reasonsValid = recommendations?.every(item => validateChatTranslation(item.reason, item.reason, language)) ?? true;
        return reasonsValid && validateChatTranslation(answer, value.answerEnglish, language) ? { ...value, answerLocal: answer, recommendations } : null;
      };
      const accepted = accept(result) ?? accept(await aiPoweredCropAdvisory({ ...input, strictQuality: true }));
      if (!accepted) return { error: translate(language, 'AI advice is unavailable. Please retry.') };
      result = accepted;
    }
    timing('chat.gemini-request', requestStarted);
    // Gemini decides whether the answer is a crop-selection answer and supplies
    // qualitative reasoning. Numeric cards always come from the application's
    // explicit reference table and the current farmer's submitted area.
    // Suggestions remain the crops actually proposed, never replacements from a fixed comparison list.
    const comparisons = referenceCropRecommendations(userProfile);
    const recommendations = result.recommendations?.map(suggestion => ({ ...suggestion, ...comparisons.find(item => item.crop.toLowerCase() === suggestion.crop.toLowerCase()) }));
    timing('chat.total', totalStarted);
    return { ...result, recommendations };
  } catch (e: any) {
    return { error: aiError(e, 'AI advice is unavailable. Please retry.', String(formData.get('language') || 'en')) };
  }
}

export async function diagnoseCropIssueAction(formData: FormData) {
  const classified = await classifyCropImageAction(formData);
  if ('error' in classified || classified.classifier?.status === 'unknown') return classified;
  return explainCropDiagnosisAction(formData, classified);
}

export async function translateChatMessagesAction(formData: FormData) {
  try {
    const started = performance.now();
    const targetLanguage = getLanguage(String(formData.get('language') || 'en'));
    const parsed = JSON.parse(String(formData.get('messages') || '[]'));
    if (!Array.isArray(parsed) || parsed.length > 20) return { error: 'Chat translation is unavailable. Please retry.' };
    const protectedById = new Map<string, ReturnType<typeof protectChatTranslation>>();
    const messages = parsed.map(item => ({
      id: String(item.id || '').slice(0, 100),
      text: String(item.text || '').slice(0, 4000),
      sourceLanguage: getLanguage(String(item.sourceLanguage || 'en')).name,
    })).filter(item => item.id && item.text).map(item => {
      const protectedText = protectChatTranslation(item.text);
      protectedById.set(item.id, protectedText);
      return { ...item, text: protectedText.prepared };
    });
    if (!messages.length) return { translations: [] };
    await requireAi();
    const { translateChatHistory } = await import('../ai/flows/translate-chat-history.ts');
      const byId = new Map(messages.map(item => [item.id, item]));
      const accept = (items: Array<{ id: string; text: string }>) => items.flatMap(item => {
        const source = byId.get(item.id);
        if (!source || !item.text.trim()) return [];
        // Shield-token indices are implementation details, never source measurements.
        const sourceNumbers = protectedById.get(item.id)!.sourceNumbers;
        const restored = protectedById.get(item.id)?.restore(item.text);
        if (!restored || !sourceNumbers.every(value => restored.includes(value))) return [];
        const localized = localizeCanonicalChatTerms(restored.trim(), targetLanguage.code);
        return validateChatTranslation(localized, protectedById.get(item.id)!.prepared, targetLanguage.code)
          ? [{ id: item.id, text: localized }]
          : [];
      });
      const first = await translateChatHistory({ targetLanguage: aiLanguageInstruction(targetLanguage.code), messages });
      const accepted = accept(first.messages);
      const acceptedIds = new Set(accepted.map(item => item.id));
      const rejected = messages.filter(item => !acceptedIds.has(item.id));
      let translations = accepted;
      if (rejected.length) {
        const retried = await translateChatHistory({ targetLanguage: aiLanguageInstruction(targetLanguage.code), messages: rejected, strictQuality: true });
        translations = [...accepted, ...accept(retried.messages)];
      }
      timing('chat.history-translation', started);
    return { translations };
  } catch (error) {
    return { error: aiError(error, 'Chat translation is unavailable. Please retry.', String(formData.get('language') || 'en')) };
  }
}

export async function classifyCropImageAction(formData: FormData) {
  try {
    const totalStarted = performance.now();
    const photoDataUri = validateImageDataUri(formData.get('photoDataUri'));
    const language = formData.get('language') as string || 'en';
    const classifierStarted = performance.now();
    const { classifyPlantImage } = await import('../ai/flows/plant-classifier.ts');
    const classifier = await classifyPlantImage(photoDataUri);
    timing('diagnosis.suitability-and-classifier', classifierStarted);
    if (classifier.status === 'unknown') {
      const message = translate(language, 'This image is unsupported or uncertain. Use a clear close-up of one supported crop leaf, or ask a local crop specialist.');
      return { identification: { isPlant: classifier.isPlant, commonName: '', latinName: '' }, diagnosis: { isHealthy: false, issue: translate(language, 'Unsupported or uncertain image'), confidence: 0, remedy: message, remedyLocal: message }, classifier };
    }
    const primary = classifier.top[0];
    const cropLabel = primary.classId.split('___')[0].replaceAll('_', ' ');
    const issue = translate(language, primary.classId.replaceAll('___', ': ').replaceAll('_', ' '));
    const waiting = translate(language, 'Preparing detailed guidance...');
    timing('diagnosis.classifier-result-ready', totalStarted);
    return { identification: { isPlant: true, commonName: translate(language, cropLabel), latinName: '' }, diagnosis: { isHealthy: primary.classId.endsWith('___healthy'), issue, confidence: primary.score, remedy: waiting, remedyLocal: waiting }, classifier };
  } catch (e: any) {
    return { error: aiError(e, 'Image processing failed. Check that the image is JPEG, PNG or WebP and under 4 MB, then retry.', String(formData.get('language') || 'en')) };
  }
}

export async function explainCropDiagnosisAction(formData: FormData, classified?: any) {
  try {
    const totalStarted = performance.now();
    await requireAi();
    const photoDataUri = validateImageDataUri(formData.get('photoDataUri'));
    const description = formData.get('description') as string;
    const language = formData.get('language') as string || 'en';
    const initial = classified ?? await classifyCropImageAction(formData);
    if ('error' in initial || initial.classifier?.status !== 'classified') return initial;
    const classifier = initial.classifier;
    const primary = classifier.top[0];
    const requestStarted = performance.now();
    const { diagnoseCropIssue } = await import('../ai/flows/pest-disease-diagnosis.ts');
    const result = await diagnoseCropIssue({ photoDataUri, description, classifier, farmerContext: JSON.parse(String(formData.get('farmerContext') || '{}')), language: aiLanguageInstruction(language) }).catch(() => ({
      identification: { isPlant: true, commonName: '', latinName: '' },
      diagnosis: { isHealthy: false, confidence: primary.score, issue: translate(language, primary.classId.replaceAll('___', ': ').replaceAll('_', ' ')), remedy: translate(language, 'The classifier result is available, but the explanation service failed. Ask a local crop specialist before treatment.'), remedyLocal: translate(language, 'The classifier result is available, but the explanation service failed. Ask a local crop specialist before treatment.') }
    }));
    timing('diagnosis.gemini-explanation', requestStarted);
    if (!result.identification.isPlant) {
      const message = translate(language, 'This image is unsupported or uncertain. Use a clear close-up of one supported crop leaf, or ask a local crop specialist.');
      return { identification: { isPlant: false, commonName: '', latinName: '' }, diagnosis: { isHealthy: false, issue: translate(language, 'Unsupported or uncertain image'), confidence: 0, remedy: message, remedyLocal: message }, classifier: { ...classifier, status: 'unknown' as const } };
    }
    const cropLabel = primary.classId.split('___')[0].replaceAll('_', ' ');
    timing('diagnosis.total-with-explanation', totalStarted);
    return { identification: { ...result.identification, isPlant: true, commonName: translate(language, cropLabel) }, diagnosis: { ...result.diagnosis, issue: translate(language, primary.classId.replaceAll('___', ': ').replaceAll('_', ' ')), isHealthy: primary.classId.endsWith('___healthy'), confidence: primary.score }, classifier };
  } catch (e: any) {
    const fallback = translate(String(formData.get('language') || 'en'), 'The classifier result is available, but the explanation service failed. Ask a local crop specialist before treatment.');
    const initial = classified;
    if (initial?.classifier?.status === 'classified') return { ...initial, diagnosis: { ...initial.diagnosis, remedy: fallback, remedyLocal: fallback }, guidanceUnavailable: true };
    return { error: aiError(e, 'Image processing failed. Check that the image is JPEG, PNG or WebP and under 4 MB, then retry.', String(formData.get('language') || 'en')) };
  }
}

export async function getSoilAdvice(formData: FormData) {
  const language = formData.get('language') as string || 'en';
  const unit = String(formData.get('unit')) as 'ppm' | 'kg/ha';
  try {
    const nitrogen = requiredNumber(formData, 'nitrogen', 0, 100000);
    const phosphorus = requiredNumber(formData, 'phosphorus', 0, 100000);
    const potassium = requiredNumber(formData, 'potassium', 0, 100000);
    const ph = requiredNumber(formData, 'ph', 0, 14);
    const labNote = 'Select the units printed on your soil test. ppm and kg/ha are not interchangeable.';
    await requireAi();
    
    const { getSoilHealthRecommendation } = await import('../ai/flows/soil-health-recommendation.ts');
    const result = await getSoilHealthRecommendation({ nitrogen, phosphorus, potassium, ph, unit, farmerContext: JSON.parse(String(formData.get('farmerContext') || '{}')), language: aiLanguageInstruction(language) });
    return { recommendations: result.recommendations, aiGuidanceAvailable: true };
  } catch (e: any) {
    try {
      const ph = requiredNumber(formData, 'ph', 0, 14);
      requiredNumber(formData, 'nitrogen', 0, 100000); requiredNumber(formData, 'phosphorus', 0, 100000); requiredNumber(formData, 'potassium', 0, 100000);
      const labNote = 'Select the units printed on your soil test. ppm and kg/ha are not interchangeable.';
      const fallback = translate(language, 'AI advice is unavailable. Please retry.');
      return { recommendations: [
        ...['Nitrogen (N)', 'Phosphorus (P)', 'Potassium (K)'].map(title => ({ title, level: 'recorded', recommendation: labNote, recommendationLocal: translate(language, labNote) })),
        { title: 'pH Level', level: ph < 6 ? 'acidic' : ph > 7.5 ? 'alkaline' : 'neutral', recommendation: fallback, recommendationLocal: fallback },
      ], aiGuidanceAvailable: false, warning: aiError(e, 'AI advice is unavailable. Please retry.', language) };
    } catch {
      return { error: translate(language, 'Soil analysis failed. Check all values and units, then retry.') };
    }
  }
}

export async function getBusinessInsightsAction(formData: FormData) {
    try {
        const cropName = formData.get('cropName') as string;
        const amountStr = formData.get('amount') as string;
        const amount = amountStr ? Number(amountStr) : undefined;
        const landSize = areaToAcres(requiredNumber(formData, 'landSize', Number.MIN_VALUE), String(formData.get('areaUnit') || 'acre'));
        const locationContext = formData.get('locationContext') as string;
        const language = formData.get('language') as string || 'en';

        const { getBusinessInsights } = await import('../ai/flows/business-insights.ts');
        const result = await getBusinessInsights({ 
          assumptions: formData.get('assumptions') ? JSON.parse(String(formData.get('assumptions'))) : undefined,
          cropName, 
          amount, 
          landSize,
          locationContext: locationContext || undefined,
          irrigationAvailability: String(formData.get('irrigationAvailability') || ''),
          language: aiLanguageInstruction(language)
        });
        return { insights: result };
    } catch (e: any) {
            return { error: translate(String(formData.get('language') || 'en'), 'Profit estimation failed. Please review the crop and area.') };
    }
}

export async function getCropRecommendationsAction(formData: FormData) {
  try {
    const acreage = areaToAcres(requiredNumber(formData, 'landSize', Number.MIN_VALUE), String(formData.get('areaUnit') || 'acre'));
    if (!Number.isFinite(acreage) || acreage <= 0) return { error: 'Enter a valid farm area before requesting crop options.' };
    return { recommendations: recommendCrops({ acreage, soilType: String(formData.get('soilType') || ''), location: String(formData.get('farmLocation') || ''), rainfall: formData.get('rainfall') ? requiredNumber(formData, 'rainfall', 0, 20000) : undefined, irrigationAvailability: String(formData.get('irrigationAvailability') || ''), previousCrops: JSON.parse(String(formData.get('previousCrops') || '[]')), budget: formData.get('budget') ? requiredNumber(formData, 'budget', 0) : undefined }) };
  } catch {
    return { error: translate(String(formData.get('language') || 'en'), 'Crop options could not be prepared. Please review your farm details.') };
  }
}

export async function getSpeech(formData: FormData) {
  try {
    const totalStarted = performance.now();
    const text = formData.get('text') as string;
    const language = formData.get('language') as string || 'en';
    const selectedLanguage = getLanguage(language);
    const { textToSpeech } = await import('../ai/flows/text-to-speech.ts');
    const result = await textToSpeech({ text, language: selectedLanguage.name, locale: selectedLanguage.speechCode });
    timing('tts.generation', totalStarted);
    return { audio: result.media };
  } catch (e: any) {
    return { error: aiError(e, translate(String(formData.get('language') || 'en'), 'Voice generation failed. Please retry.'), String(formData.get('language') || 'en')) };
  }
}
