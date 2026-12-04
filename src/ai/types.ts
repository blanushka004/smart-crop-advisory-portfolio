import { z } from 'genkit';

export const WeatherDataSchema = z.object({
  fetchedAt: z.string().optional(),
  timezone: z.string().optional(),
  adviceStatus: z.string().optional(),
  location: z.string().describe('The city and country of the weather data.'),
  temp: z.number().describe('The current temperature in Celsius.'),
  condition: z.string().describe('The general weather condition (e.g., Clouds, Rain).'),
  high: z.number().describe('The maximum temperature for the day in Celsius.'),
  low: z.number().describe('The minimum temperature for the day in Celsius.'),
  wind: z.number().describe('The wind speed in km/h.'),
  humidity: z.number().describe('The humidity percentage.'),
  uvIndex: z.number().optional().describe('The current UV index.'),
  forecast: z.array(z.object({
    day: z.string(),
    date: z.string().optional(),
    temp: z.number(),
    temperatureMin: z.number().optional(),
    temperatureMax: z.number().optional(),
    condition: z.string(),
    rainProb: z.number().describe('Precipitation probability percentage.'),
    rainfall: z.number().optional(),
    humidity: z.number().optional(),
    wind: z.number().optional(),
  })).describe('A 7-day weather forecast with rain probability.'),
  alerts: z.array(z.string()).describe('Agricultural weather alerts (e.g., frost warning, heatwave).'),
  cropRecommendations: z.array(z.string()).describe('Specific actions for crops based on the weather forecast.'),
  adviceSource: z.enum(['ai', 'reference']).optional(),
  cropActionForecast: z.array(z.object({ date: z.string(), actions: z.array(z.string()), riskLevel: z.enum(['low', 'moderate', 'high']) })).default([]),
});

export type WeatherData = z.infer<typeof WeatherDataSchema>;
