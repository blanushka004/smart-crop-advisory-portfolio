const WMO_CODE_MAP: { [key: number]: string } = {
    0: 'Clear',
    1: 'Partly Cloudy',
    2: 'Partly Cloudy',
    3: 'Clouds',
    45: 'Mist',
    48: 'Mist',
    51: 'Drizzle',
    53: 'Drizzle',
    55: 'Drizzle',
    56: 'Drizzle',
    57: 'Drizzle',
    61: 'Rain',
    63: 'Rain',
    65: 'Rain',
    66: 'Rain',
    67: 'Rain',
    71: 'Rain', 
    73: 'Rain',
    75: 'Rain',
    77: 'Rain',
    80: 'Rain',
    81: 'Rain',
    82: 'Rain',
    85: 'Rain',
    86: 'Rain',
    95: 'Thunderstorm',
    96: 'Thunderstorm',
    99: 'Thunderstorm',
};

export async function fetchForecast(
  latitude: number,
  longitude: number,
  options: RequestInit & { next?: { revalidate: number } } = {},
) {
  const params = new URLSearchParams({
      latitude: latitude.toString(),
      longitude: longitude.toString(),
      current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_probability_max,precipitation_sum,relative_humidity_2m_mean,wind_speed_10m_max,uv_index_max',
      timezone: 'auto',
      forecast_days: '7', wind_speed_unit: 'kmh', temperature_unit: 'celsius', precipitation_unit: 'mm'
  });
  const forecastResponse = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, { ...options, signal: options.signal ?? AbortSignal.timeout(15000) });
  if (!forecastResponse.ok) throw new Error(`Open-Meteo:${forecastResponse.status}`);
  const data = await forecastResponse.json();

  const { current, daily } = data;
  const dailyKeys = ['temperature_2m_mean', 'temperature_2m_min', 'temperature_2m_max', 'weather_code', 'precipitation_probability_max', 'precipitation_sum', 'relative_humidity_2m_mean', 'wind_speed_10m_max', 'uv_index_max'];
  if (!daily?.time?.length || !current || !['temperature_2m', 'relative_humidity_2m', 'weather_code', 'wind_speed_10m'].every(k => Number.isFinite(current[k])) || !dailyKeys.every(k => Array.isArray(daily[k]) && daily[k].length === daily.time.length && daily[k].every(Number.isFinite))) throw new Error('incomplete-open-meteo-forecast');
  const processedForecast = daily.time.map((date: string, index: number) => ({
      date,
      day: new Date(date).toLocaleDateString('en-US', { weekday: 'short' }),
      temp: Math.round(daily.temperature_2m_mean[index]),
      temperatureMin: Math.round(daily.temperature_2m_min[index]),
      temperatureMax: Math.round(daily.temperature_2m_max[index]),
      condition: WMO_CODE_MAP[daily.weather_code[index]] || 'Unknown',
      rainProb: daily.precipitation_probability_max[index] || 0,
      rainfall: daily.precipitation_sum[index] || 0,
      humidity: Math.round(daily.relative_humidity_2m_mean[index] || 0),
      wind: Math.round(daily.wind_speed_10m_max[index] || 0),
  }));

  return {
    fetchedAt: new Date().toISOString(),
    timezone: data.timezone,
    location: 'Location for local forecast',
    temp: Math.round(current.temperature_2m),
    condition: WMO_CODE_MAP[current.weather_code] || 'Unknown',
    high: Math.round(daily.temperature_2m_max[0]),
    low: Math.round(daily.temperature_2m_min[0]),
    wind: Math.round(current.wind_speed_10m),
    humidity: current.relative_humidity_2m,
    uvIndex: Math.round(daily.uv_index_max[0] || 0),
    forecast: processedForecast,
  };
}
