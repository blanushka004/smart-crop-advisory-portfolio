import { getWeatherAction } from '@/app/weather/actions';
import { loadDictionary } from '@/lib/browser-translations';
import { translateFrom } from '@/lib/translate-from';
import { localizeWeather } from '@/lib/localized-weather';
import { requiredNumber } from '@/lib/validation';
import { referenceWeather } from '@/lib/weather';
import { fetchForecast } from '@/lib/weather-provider';

export async function getWeatherWithFallback(formData: FormData, signal: AbortSignal) {
  const result = await getWeatherAction(formData).catch(() => null);
  if (result?.weather || signal.aborted) return result;
  try {
    const latitude = requiredNumber(formData, 'latitude', -90, 90);
    const longitude = requiredNumber(formData, 'longitude', -180, 180);
    const language = String(formData.get('language') || 'en');
    const farmerContext = JSON.parse(String(formData.get('farmerContext') || '{}'));
    const forecast = await fetchForecast(latitude, longitude, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    const dictionary = await loadDictionary(language);
    return { weather: localizeWeather(referenceWeather(forecast, farmerContext), value => translateFrom(dictionary, language, value)) };
  } catch {
    return result;
  }
}
