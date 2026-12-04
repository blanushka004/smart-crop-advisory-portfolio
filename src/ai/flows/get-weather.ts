'use server';
/**
 * @fileOverview A flow for fetching weather data and generating agricultural advice.
 *
 * - getWeather - A function that takes coordinates and returns weather data with agri-advice.
 * - GetWeatherInput - The input type for the getWeather function.
 * - WeatherData - The output type for the getWeather function.
 */

import { referenceWeather } from '@/lib/weather';
import { fetchForecast } from '@/lib/weather-provider';
import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { WeatherDataSchema, type WeatherData } from '@/ai/types';
import { runAiPrompt } from '@/ai/model-adapter';

const GetWeatherInputSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  language: z.string().optional().default('en'),
  farmerContext: z.any().optional(),
});
export type GetWeatherInput = z.infer<typeof GetWeatherInputSchema>;

async function fetchWeather(latitude: number, longitude: number) {
  const forecast = await fetchForecast(latitude, longitude, { next: { revalidate: 900 } });
  let locationName = forecast.location;
  try {
      const geoResponse = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'SmartCropAdvisory/0.1' }, next: { revalidate: 86400 } });
      if(geoResponse.ok) {
          const geoData = await geoResponse.json();
          locationName = `${geoData.address.city || geoData.address.town || geoData.address.state}, ${geoData.address.country}`;
      }
  } catch(e) {
      // Forecast coordinates remain usable when place lookup is unavailable.
  }
  return { ...forecast, location: locationName };
}

const weatherAdvicePrompt = ai.definePrompt({
  name: 'weatherAdvicePrompt',
  input: { 
    schema: z.object({
      weatherData: z.any(),
      language: z.string(),
    })
  },
  output: { 
    schema: z.object({
      alerts: z.array(z.string()),
      cropRecommendations: z.array(z.string()),
      cropActionForecast: z.array(z.object({ date: z.string(), actions: z.array(z.string()), riskLevel: z.enum(['low', 'moderate', 'high']) })),
    })
  },
  prompt: `You are an expert agricultural meteorologist for Indian farmers.
Based on the following 7-day weather data for {{weatherData.location}}, generate localized alerts and actionable recommendations for crops in {{language}}.

Saved farmer and active crop context: {{{json weatherData.farmerContext}}}
Full forecast including minimum/maximum temperature, rain amount, wind and humidity: {{{json weatherData.forecast}}}
Daily reference precautions to translate and adapt: {{{json weatherData.actionForecast}}}
Return exactly the supplied forecast dates in cropActionForecast. Never invent measurements, crop stage or irrigation access. Use conditional actions based on soil moisture. No active crop means general precautions only.
Weather Context:
- Current Temp: {{weatherData.temp}}°C
- Condition: {{weatherData.condition}}
- Humidity: {{weatherData.humidity}}%
- Wind: {{weatherData.wind}} km/h
- Max UV Index: {{weatherData.uvIndex}}
- 7-Day Forecast (Temp & Rain Prob): {{#each weatherData.forecast}}{{day}}: {{temp}}°C ({{rainProb}}% Rain), {{condition}}; {{/each}}

Tasks:
1. **Alerts**: Identify any potential weather threats for the next week (e.g., heatwaves > 40°C, sudden rain > 50% prob, high humidity favoring pests, strong winds). Generate short, urgent alert strings.
2. **Crop Recommendations**: Provide 4-5 specific actions the farmer should take this week based on the trends (e.g., "Postpone pesticide spray due to 60% rain tomorrow", "Increase irrigation tonight as heat will peak at 42°C").

Output everything in {{language}}.`,
});

const getWeatherFlow = ai.defineFlow(
  {
    name: 'getWeatherFlow',
    inputSchema: GetWeatherInputSchema,
    outputSchema: WeatherDataSchema,
  },
  async (input) => {
    const rawWeather = await fetchWeather(input.latitude, input.longitude);
    const reference = referenceWeather(rawWeather, input.farmerContext);
    const actionForecast = reference.cropActionForecast;
    let output: { alerts: string[]; cropRecommendations: string[]; cropActionForecast: typeof actionForecast } | null = null;
    if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
      try {
        const result = await runAiPrompt('weather.advisory', weatherAdvicePrompt, { weatherData: { ...rawWeather, farmerContext: input.farmerContext, actionForecast }, language: input.language });
        if (result.output && result.output.cropActionForecast.map(d => d.date).join() === actionForecast.map(d => d.date).join()) {
          output = result.output;
        }
      } catch { /* Preserve real provider measurements when AI fails. */ }
    }
    return output
      ? { ...rawWeather, ...output, adviceSource: 'ai' as const, adviceStatus: 'AI advice based on the displayed forecast; check actual field conditions.' }
      : reference;

  }
);

export async function getWeather(input: GetWeatherInput): Promise<WeatherData> {
    return getWeatherFlow(input);
}
