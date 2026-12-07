export type BuyerChannel = {
  id: string; organization: string; accepts: string;
  channel: 'Competitive marketplace' | 'Government procurement';
  pricing: 'Bidding / price discovery' | 'MSP / scheme conditions';
  coverage: string; whyConsider: string; action: string;
  officialUrl: `https://${string}`; lastVerified: string; eligibility: string;
  supportingLinks?: readonly { label: string; url: `https://${string}` }[];
};

const includesAny = (value: string, names: readonly string[]) => names.some(name => value.includes(name));

/** Official channel discovery only; never a promise of purchase, eligibility or price. */
export function buyerChannelsFor(input: { crop: string; location?: string }): BuyerChannel[] {
  const crop = ' ' + input.crop.trim().toLowerCase().replace(/[^\p{L}\p{M}]+/gu, ' ') + ' ';
  const matchesCrop = (names: readonly string[]) => names.some(name => crop.includes(' ' + name + ' '));
  const location = (input.location || '').trim().toLowerCase();
  const coverage = input.location?.trim() || 'Location not provided';
  const channels: BuyerChannel[] = [{
    id: 'enam', organization: 'e-NAM participating traders', accepts: input.crop || 'Check commodity availability',
    channel: 'Competitive marketplace', pricing: 'Bidding / price discovery', coverage,
    whyConsider: 'Registered traders can participate through a supported e-NAM/APMC mandi. Commodity and mandi availability must be checked.',
    action: 'Find buyers / mandi', officialUrl: 'https://enam.gov.in/eNam-mandi-status', lastVerified: '2026-12-05',
    eligibility: 'Check whether the selected commodity and nearby mandi participate before travel or registration.',
    supportingLinks: [
      { label: 'Trading details', url: 'https://www.enam.gov.in/web/trading-details' },
      { label: 'Registration guidance', url: 'https://enam.gov.in/resources/registration-guideline' },
    ],
  }];
  const paddy = matchesCrop(['paddy', 'rice']);
  const wheat = matchesCrop(['wheat']);
  const cotton = matchesCrop(['cotton', 'kapas']);
  const nafed = matchesCrop(['pulse', 'gram', 'chana', 'tur', 'arhar', 'urad', 'moong', 'lentil', 'masoor', 'pigeon pea', 'black gram', 'groundnut', 'mustard', 'soybean', 'sunflower', 'sesame', 'oilseed', 'copra', 'coconut']);
  const andhraPradesh = includesAny(location, ['andhra pradesh', 'andhra']);
  if (paddy && andhraPradesh) channels.push({
    id: 'ap-paddy', organization: 'AP State Civil Supplies Corporation', accepts: 'Paddy',
    channel: 'Government procurement', pricing: 'MSP / scheme conditions', coverage,
    whyConsider: 'Official Andhra Pradesh paddy procurement route with district contact information.', action: 'Find procurement centre',
    officialUrl: 'https://paddyprocurement.ap.gov.in/', lastVerified: '2026-09-21',
    eligibility: 'Procurement season, FAQ quality, registration, district centre and current scheme conditions must be confirmed.',
    supportingLinks: [{ label: 'District procurement contacts', url: 'https://paddyprocurement.ap.gov.in/paddy/common/ContactUs.jsp' }],
  });
  if (paddy || wheat) channels.push({
    id: 'fci', organization: 'Food Corporation of India / state procurement agency', accepts: paddy ? 'Paddy / rice' : 'Wheat',
    channel: 'Government procurement', pricing: 'MSP / scheme conditions', coverage,
    whyConsider: 'Official foodgrain price-support and procurement route operated through FCI and state agencies where applicable.', action: 'Check procurement information',
    officialUrl: 'https://fci.gov.in/', lastVerified: '2026-09-21',
    eligibility: 'Check the current season, state agency, centre, FAQ specifications and farmer eligibility.',
  });
  if (nafed) channels.push({
    id: 'nafed', organization: 'NAFED', accepts: input.crop,
    channel: 'Government procurement', pricing: 'MSP / scheme conditions', coverage,
    whyConsider: 'Central nodal procurement channel for notified pulses, oilseeds and copra under applicable price-support schemes.', action: 'Check current eligibility',
    officialUrl: 'https://esamridhi.in/', lastVerified: '2026-12-05',
    eligibility: 'Procurement occurs only for notified commodities, approved states/periods, FAQ stock and active scheme conditions.',
  });
  if (matchesCrop(['tur', 'arhar', 'urad', 'masoor', 'lentil', 'pigeon pea', 'black gram'])) channels.push({
    id: 'nccf', organization: 'NCCF e-Samyukti', accepts: input.crop,
    channel: 'Government procurement', pricing: 'MSP / scheme conditions', coverage,
    whyConsider: 'Central nodal procurement channel for notified pulses, oilseeds and copra under applicable price-support schemes.',
    action: 'Check current eligibility', officialUrl: 'https://www.esamyukti.in/', lastVerified: '2026-12-05',
    eligibility: 'Procurement occurs only for notified commodities, approved states/periods, FAQ stock and active scheme conditions.',
  });
  if (matchesCrop(['jute', 'mesta'])) channels.push({
    id: 'jci', organization: 'Jute Corporation of India', accepts: input.crop,
    channel: 'Government procurement', pricing: 'MSP / scheme conditions', coverage,
    whyConsider: 'Check the current season, state agency, centre, FAQ specifications and farmer eligibility.',
    action: 'Find procurement information', officialUrl: 'https://jutecorp.in/procurement-policy', lastVerified: '2026-12-05',
    eligibility: 'Check the current season, state agency, centre, FAQ specifications and farmer eligibility.',
  });
  if (cotton) channels.push({
    id: 'cci', organization: 'Cotton Corporation of India', accepts: 'Cotton (kapas)',
    channel: 'Government procurement', pricing: 'MSP / scheme conditions', coverage,
    whyConsider: 'Official nodal agency for raw cotton MSP operations when current conditions apply.', action: 'Find procurement information',
    officialUrl: 'https://cotcorp.org.in/', lastVerified: '2026-12-05',
    eligibility: 'Confirm the current cotton season, centre, quality parameters and MSP procurement status.',
  });
  return channels;
}

// Compatibility export: one primary e-NAM option rather than four repetitive cards.
export const officialMarketChannels = buyerChannelsFor({ crop: '', location: '' });

export const marketInformationSites = [
  { name: 'e-NAM mandi prices', url: 'https://www.enam.gov.in/web/dashboard/live_price' },
  { name: 'AGMARKNET mandi price reports', url: 'https://data.gov.in/resource/variety-wise-daily-market-prices-data-commodity' },
  { name: 'SFAC farmer producer organisations by state', url: 'https://sfacindia.com/List-of-FPO-Statewise.aspx' },
] as const;

export const exportInformationSites = [
  { name: 'APEDA Farmer Connect · Exporter Directory', url: 'https://farmerconnect.apeda.gov.in/Buyer/BuyerDirectory' },
  { name: 'APEDA AgriExchange', url: 'https://agriexchange.apeda.gov.in/' },
  { name: 'APEDA · DGFT Notifications', url: 'https://apeda.gov.in/dgft-notifications' },
] as const;
