const {z}=require('zod');
const fs=require('node:fs');
const crypto=require('node:crypto');
const schema=z.object({
 id:z.string().min(1),cropId:z.string().min(1),state:z.string().min(1),district:z.string().nullable(),variety:z.string().nullable(),
 season:z.enum(['unspecified','annual','autumn','winter','summer']),irrigation:z.literal('unspecified'),method:z.literal('unspecified'),
 dataYear:z.string().regex(/^20\d{2}-\d{2}$/),publicationDate:z.string().nullable(),retrievedAt:z.string(),source:z.string(),url:z.string().url(),sourceRecord:z.string().min(1),
 originalUnits:z.object({currency:z.literal('INR'),area:z.literal('hectare'),production:z.enum(['quintal']).nullable(),time:z.enum(['crop cycle','year','season'])}),
 normalizedUnits:z.object({cost:z.literal('INR/hectare'),yield:z.literal('quintal/hectare').nullable(),time:z.enum(['crop cycle','year','season'])}),
 normalization:z.object({cost:z.string(),yield:z.string().nullable()}),
 methodology:z.string().min(1),
 valueType:z.literal('observed-aggregate'),costConcept:z.enum(['A2','Kerala Cost A']),costPerHectare:z.number().finite().positive(),
 includes:z.array(z.string()).min(1),excludes:z.array(z.string()).min(1),
 yieldQuintalPerHectare:z.number().finite().nonnegative().optional(),a2FamilyLabour:z.number().finite().nonnegative().optional(),comprehensiveCost:z.number().finite().positive().optional(),
 a2Breakdown:z.record(z.number().finite().nonnegative()).optional(),roundingResidual:z.number().optional(),
 components:z.array(z.object({sourceRow:z.number().int(),label:z.string(),sub:z.string(),value:z.number().finite().nonnegative()})),
}).strict();
const records=z.array(schema).parse(require('../src/lib/data/budget-references.json'));
const catalogue=require('../src/lib/data/crop-catalogue.json');
const ids=new Set();
for(const r of records){
 if(ids.has(r.id))throw Error('Duplicate reference ID');ids.add(r.id);
 if(!catalogue.some(c=>c.id===r.cropId))throw Error('Unregistered crop '+r.cropId);
 if(r.a2Breakdown&&Math.abs(Object.values(r.a2Breakdown).reduce((a,b)=>a+b,0)-r.costPerHectare)>0.01)throw Error('Non-reconciling A2 ledger');
}
const manifest=require('../data/budget/manifest.json');
if (fs.existsSync('data/budget/raw')) {
  for (const [name, meta] of Object.entries(manifest.files)) {
    const hash = crypto.createHash('sha256').update(fs.readFileSync('data/budget/raw/' + name)).digest('hex');
    if (hash !== meta.sha256) throw Error('Raw source hash mismatch: ' + name);
  }
  console.log('Verified downloaded raw source hashes.');
}
console.log(`Validated ${records.length} normalized records, crop identities and disjoint A2 ledgers.`);

const matrix=require('../data/budget/coverage-matrix.json');
if(matrix.referenceCount!==records.length || matrix.regionCount!==36 || matrix.catalogueCount!==catalogue.length)throw Error('Coverage matrix totals mismatch');
for(const cell of matrix.latestCells){
 const row=records.find(r=>r.id===cell.id);
 const {ageYears,...sourceCell}=cell;
 require('node:assert/strict').deepEqual(row,sourceCell,'Coverage cell does not match normalized source');
 if(ageYears!==Number(matrix.asOfDate.slice(0,4))-Number(cell.dataYear.slice(0,4)))throw Error('Incorrect reference age');
 if(records.some(r=>r.cropId===cell.cropId&&r.state===cell.state&&r.season===cell.season&&r.irrigation===cell.irrigation&&r.method===cell.method&&r.costConcept===cell.costConcept&&r.district===cell.district&&r.variety===cell.variety&&r.dataYear>cell.dataYear))throw Error('Stale latest coverage cell');
}
for(const gap of matrix.gaps)if(records.some(r=>r.cropId===gap.cropId&&r.state===gap.state))throw Error('Incorrect missing-data coverage claim');
console.log('Validated machine-readable coverage cells and missing-data paths.');
