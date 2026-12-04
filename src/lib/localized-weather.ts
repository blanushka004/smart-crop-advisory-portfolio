import type { WeatherData } from '@/ai/types';
import { translate } from '@/lib/translations';

export function localizeWeather(weather: WeatherData, language: string): WeatherData {
  const tr = (value: string) => translate(language, value);
  return {
    ...weather,
    location: tr(weather.location),
    adviceStatus: tr(weather.adviceStatus || ''),
    alerts: weather.alerts.map(tr),
    cropRecommendations: weather.cropRecommendations.map(tr),
    cropActionForecast: weather.cropActionForecast.map(day => ({ ...day, actions: day.actions.map(tr) })),
  };
}
