import { resolveCropIdentity } from './crops.ts';
/** Only canonical system labels are translated. Unrecognized farmer-entered text is preserved. */
export function localizedLabel(value: string | undefined, t: (key: string) => string) {
  if (!value) return '';
  const crop = resolveCropIdentity(value);
  if (crop?.known) return t(crop.canonicalName);
  const aliases: Record<string, string> = {
    rice:'Rice', paddy:'Paddy', maize:'Maize', corn:'Maize', wheat:'Wheat', cotton:'Cotton',
    apple:'Apple', blueberry:'Blueberry', 'cherry (including sour)':'Cherry (including sour)',
    'corn (maize)':'Corn (maize)', grape:'Grape', orange:'Orange', peach:'Peach',
    'pepper, bell':'Pepper, bell', potato:'Potato', raspberry:'Raspberry', soybean:'Soybean',
    squash:'Squash', strawberry:'Strawberry', tomato:'Tomato',
    acre:'acre', hectare:'hectare', planned:'Planned', sown:'Sown', growing:'Growing',
    harvest_ready:'Harvest ready', harvested:'Harvested', completed:'Completed',
  };
  const key=aliases[value.toLowerCase()];
  return key ? t(key) : value;
}
