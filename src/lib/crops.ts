import catalogue from './data/crop-catalogue.json' with { type: 'json' };
export type CropKind = 'annual' | 'perennial';

export type CropIdentity = {
  id: string;
  canonicalName: string;
  originalInput: string;
  kind: CropKind;
  known: boolean;
  clarificationOptions?: string[];
};

type CropDefinition = Omit<CropIdentity, 'originalInput' | 'known'> & { aliases: string[]; category?:string };

const cropDefinitions: CropDefinition[] = [
  { id: 'paddy', canonicalName: 'Paddy', kind: 'annual', aliases: ['paddy', 'rice', 'basmati rice', 'వరి', 'బియ్యం', 'धान', 'चावल', 'நெல்', 'அரிசி', 'ಭತ್ತ', 'ಅಕ್ಕಿ', 'നെല്ല്', 'അരി', 'भात', 'तांदूळ', 'ડાંગર', 'ચોખા', 'ধান', 'চাল', 'ਝੋਨਾ', 'ਚੌਲ', 'ଧାନ', 'ଚାଉଳ'] },
  { id: 'maize', canonicalName: 'Maize', kind: 'annual', aliases: ['maize', 'corn', 'మొక్కజొన్న', 'मक्का', 'மக்காச்சோளம்', 'ಮೆಕ್ಕೆಜೋಳ', 'ചോളം', 'मका', 'મકાઈ', 'ভুট্টা', 'ਮੱਕੀ', 'ମକା'] },
  { id: 'wheat', canonicalName: 'Wheat', kind: 'annual', aliases: ['wheat', 'గోధుమ', 'గోధుమలు', 'गेहूँ', 'गेहूं', 'கோதுமை', 'ಗೋಧಿ', 'ഗോതമ്പ്', 'गहू', 'ઘઉં', 'গম', 'ਕਣਕ', 'ଗହମ'] },
  { id: 'cotton', canonicalName: 'Cotton', kind: 'annual', aliases: ['cotton', 'పత్తి', 'कपास', 'பருத்தி', 'ಹತ್ತಿ', 'പരുത്തി', 'कापूस', 'કપાસ', 'তুলা', 'ਨਰਮਾ', 'କପା'] },
  { id: 'mango', canonicalName: 'Mango', kind: 'perennial', aliases: ['mango', 'mango orchard', 'మామిడి', 'आम', 'மாம்பழம்', 'ಮಾವು', 'മാവ്', 'आंबा', 'કેરી', 'আম', 'ਅੰਬ', 'ଆମ୍ବ'] },
  { id: 'chickpea', canonicalName: 'Bengal Gram', kind: 'annual', aliases: ['chickpea', 'bengal gram', 'gram', 'chana', 'సెనగ', 'चना', 'கொண்டைக்கடலை', 'ಕಡಲೆ', 'കടല', 'हरभरा', 'ચણા', 'ছোলা', 'ਛੋਲੇ', 'ଚଣା'] },
  { id: 'tomato', canonicalName: 'Tomato', kind: 'annual', aliases: ['tomato', 'టమాటా', 'टमाटर', 'தக்காளி', 'ಟೊಮೇಟೊ', 'തക്കാളി', 'टोमॅटो', 'ટામેટા', 'টমেটো', 'ਟਮਾਟਰ', 'ଟମାଟୋ'] },
  { id: 'chilli', canonicalName: 'Chilli', kind: 'annual', aliases: ['chilli', 'chili', 'green chilli', 'మిరప', 'मिर्च', 'மிளகாய்', 'ಮೆಣಸಿನಕಾಯಿ', 'മുളക്', 'मिरची', 'મરચું', 'মরিচ', 'ਮਿਰਚ', 'ଲଙ୍କା'] },
  { id: 'groundnut', canonicalName: 'Groundnut', kind: 'annual', aliases: ['groundnut', 'peanut', 'వేరుశెనగ', 'मूंगफली', 'நிலக்கடலை', 'ಕಡಲೆಕಾಯಿ', 'നിലക്കടല', 'भुईमूग', 'મગફળી', 'চিনাবাদাম', 'ਮੂੰਗਫਲੀ', 'ବାଦାମ'] },
  { id: 'sugarcane', canonicalName: 'Sugarcane', kind: 'annual', aliases: ['sugarcane', 'చెరకు', 'गन्ना', 'கரும்பு', 'ಕಬ್ಬು', 'കരിമ്പ്', 'ऊस', 'શેરડી', 'আখ', 'ਗੰਨਾ', 'ଆଖୁ'] },
  { id: 'onion', canonicalName: 'Onion', kind: 'annual', aliases: ['onion', 'ఉల్లిపాయ', 'प्याज', 'வெங்காயம்', 'ಈರುಳ್ಳಿ', 'സവാള', 'कांदा', 'ડુંગળી', 'পেঁয়াজ', 'ਪਿਆਜ਼', 'ପିଆଜ'] },
  { id: 'potato', canonicalName: 'Potato', kind: 'annual', aliases: ['potato', 'బంగాళాదుంప', 'आलू', 'உருளைக்கிழங்கு', 'ಆಲೂಗಡ್ಡೆ', 'ഉരുളക്കിഴങ്ങ്', 'बटाटा', 'બટાકા', 'আলু', 'ਆਲੂ', 'ଆଳୁ'] },
];

const normalize = (value: string) => value.trim().toLocaleLowerCase('en-IN').replace(/[\s_-]+/g, ' ');

for (const crop of catalogue) {
  const existing=cropDefinitions.find(c=>c.id===crop.id);
  if (existing) { existing.category=crop.category; existing.aliases.push(...crop.aliases); }
  else cropDefinitions.push({...crop, kind:crop.kind as CropKind});
}

export const searchableCrops = cropDefinitions.map(({ id, canonicalName, kind }) => ({ id, canonicalName, kind }));

export function resolveCropIdentity(input: string): CropIdentity | null {
  const originalInput = input.trim();
  if (!originalInput) return null;
  const value = normalize(originalInput);
  if (value === 'മാങ്ങ') return { id: 'mango', canonicalName: 'Mango', kind: 'perennial', originalInput, known: true };
  if (value === 'శనగ') return { id: 'chickpea', canonicalName: 'Bengal Gram', kind: 'annual', originalInput, known: true };
  const ambiguous: Record<string, string[]> = { pepper: ['Chilli', 'Pepper, bell', 'Black pepper'], gram: ['Bengal Gram', 'Black Gram', 'Green Gram'] };
  if (ambiguous[value]) return { id: `custom:${value}`, canonicalName: originalInput, originalInput, kind: 'annual', known: false, clarificationOptions: ambiguous[value] };
  const found = cropDefinitions.find(crop => crop.aliases.some(alias => normalize(alias) === value));
  if (found) return { id: found.id, canonicalName: found.canonicalName, kind: found.kind, originalInput, known: true };
  return { id: `custom:${value.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'crop'}`, canonicalName: originalInput, kind: 'annual', originalInput, known: false };
}

export function cropById(id?: string | null) {
  return cropDefinitions.find(crop => crop.id === id) ?? null;
}
