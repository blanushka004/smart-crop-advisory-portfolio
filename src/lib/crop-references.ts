/** Official sources are kept separate from project estimates and live prices.
 * Historical yields require farmer selection. A cultivation budget may be used
 * as a labeled fallback when neither a regional nor a farmer cost is available.
 */
export type CropPlanningReference = {
  id: string; cropId: string; source: string; url: string; region: string;
  publicationYear: number | null; checkedAt: string; variety: string | null;
  productionSystem: string; referenceType: 'historical-model' | 'official-project-template';
  yield?: { value: number; unit: 'kg-per-acre'; product: string; stage: string };
  investment?: { cultivationPerAcre: number; totalProjectPerAcre: number };
  currentFinancialReference: false;
};

export const officialCropPlanningReferences: readonly CropPlanningReference[] = [
  {
    id: 'nhb-mango-bankable-model', cropId: 'mango', source: 'National Horticulture Board',
    url: 'https://www.nhb.gov.in/report_files/mango/MANGO.htm', region: 'India, one-acre model; district not specified',
    publicationYear: null, checkedAt: '2026-10-03', variety: null,
    productionSystem: 'Model orchard with drip irrigation; first bearing year, described from year six',
    referenceType: 'historical-model', yield: { value: 5000, unit: 'kg-per-acre', product: 'Mango fruit', stage: 'First bearing year' },
    currentFinancialReference: false,
  },
  {
    id: 'nhb-strawberry-one-acre-model', cropId: 'strawberry', source: 'National Horticulture Board',
    url: 'https://nhb.gov.in/model-project-reports/Horticulture%20Crops/Strawberry/Annexure-I.htm',
    region: 'India; district not specified', publicationYear: null, checkedAt: '2026-12-05', variety: null,
    productionSystem: 'One-acre model with drip irrigation, mulching and new infrastructure',
    referenceType: 'historical-model', investment: { cultivationPerAcre: 241400, totalProjectPerAcre: 400000 },
    currentFinancialReference: false,
  },
  {
    id: 'nhb-tomato-dpr-template', cropId: 'tomato', source: 'National Horticulture Board',
    url: 'https://www.nhb.gov.in/NHBDPR/Tomato_DPR.pdf', region: 'India; project location must be supplied',
    publicationYear: null, checkedAt: '2026-10-03', variety: null,
    productionSystem: 'Crop-specific project template; local production system and yield/cost entries required',
    referenceType: 'official-project-template', currentFinancialReference: false,
  },
];

export function planningReferencesFor(cropId: string) {
  return officialCropPlanningReferences.filter(reference => reference.cropId === cropId);
}
