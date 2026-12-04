export function cropActions(forecast: Array<any>, farmerContext?: any) {
  const crop = farmerContext?.currentCrop || farmerContext?.activeCropSession?.crop;
  const irrigation = farmerContext?.irrigationAvailability;
  return forecast.map(day => {
    const actions: string[] = [];
    let riskLevel: 'low' | 'moderate' | 'high' = 'low';
    if (day.rainProb >= 60 || day.rainfall >= 8) { actions.push('Rain is forecast: check soil moisture before irrigating and reduce irrigation if rain meets crop needs.'); actions.push('Postpone fertilizer and pesticide spraying until leaves are dry.'); riskLevel = 'high'; }
    else if (day.temperatureMax >= 38 && (!irrigation || !String(irrigation).toLowerCase().includes('rain'))) { actions.push('Check soil moisture and irrigate during a cooler part of the day.'); riskLevel = 'moderate'; }
    if (day.humidity >= 80 && (day.rainProb >= 40 || day.rainfall > 0)) { actions.push(`Inspect ${crop || 'the crop'} for fungal symptoms and clear drainage.`); riskLevel = riskLevel === 'high' ? 'high' : 'moderate'; }
    if (day.wind >= 25) { actions.push('Avoid spraying during strong wind.'); riskLevel = riskLevel === 'high' ? 'high' : 'moderate'; }
    if (!actions.length) actions.push('Suitable window for field inspection and planned crop work.');
    if (!crop) actions.push('No crop is selected, so these are general field precautions. Select a crop for tailored advice.');
    if (day.temperatureMax >= 38 && String(irrigation).toLowerCase().includes('rain')) actions.push('Heat is forecast: inspect for water stress and conserve soil moisture where feasible.');
    return { date: day.date, actions, riskLevel };
  });
}


export function referenceWeather<T extends { forecast: Array<any> }>(forecast: T, farmerContext?: any) {
  const cropActionForecast = cropActions(forecast.forecast, farmerContext);
  return {
    ...forecast,
    adviceSource: 'reference' as const,
    adviceStatus: 'AI advice is unavailable. The actions below use the displayed forecast and general farm precautions.',
    alerts: [],
    cropRecommendations: cropActionForecast.flatMap(day => day.actions).slice(0, 5),
    cropActionForecast,
  };
}
