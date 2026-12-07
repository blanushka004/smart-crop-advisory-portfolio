'use server';
import { requiredNumber } from '@/lib/validation';
import { translate } from '@/lib/translations';
import { localizeWeather } from '@/lib/localized-weather';
import { aiLanguageInstruction } from '@/lib/languages';

export async function getWeatherAction(formData: FormData) {
  try {
    const latitude = requiredNumber(formData, 'latitude', -90, 90);
    const longitude = requiredNumber(formData, 'longitude', -180, 180);
    const language = formData.get('language') as string || 'en';
    const farmerContextStr = formData.get('farmerContext') as string;
    const farmerContext = farmerContextStr ? JSON.parse(farmerContextStr) : undefined;
    const started = performance.now();
    const { getWeather } = await import('../../ai/flows/get-weather.ts');
    const result = await getWeather({ latitude, longitude, language: aiLanguageInstruction(language), farmerContext });
    if (process.env.NODE_ENV !== 'production') console.info(`[timing] weather.provider-and-advice ${Math.round(performance.now() - started)}ms`);
    return { weather: localizeWeather(result, value => translate(language, value)) };
  } catch {
    return { error: translate(String(formData.get('language') || 'en'), 'Failed to sync with local weather station.') };
  }
}
