import type { WeatherData } from '@/ai/types';

export function localizeWeather(weather: WeatherData, tr: (value: string) => string): WeatherData {
  return {
    ...weather,
    location: tr(weather.location),
    adviceStatus: tr(weather.adviceStatus || ''),
    alerts: weather.alerts.map(tr),
    cropRecommendations: weather.cropRecommendations.map(tr),
    cropActionForecast: weather.cropActionForecast.map(day => ({ ...day, actions: day.actions.map(tr) })),
  };
}
