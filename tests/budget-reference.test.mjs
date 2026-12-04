import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url); require('tsx/cjs');
const {createCropPlan}=require('../src/lib/crop-planning.ts');
const {budgetReferences,matchBudgetReference,expenseCategories}=require('../src/lib/budget-reference-engine.ts');
const {resolveIndiaRegion,indiaRegions}=require('../src/lib/india-regions.ts');
const {resolveCropIdentity,searchableCrops}=require('../src/lib/crops.ts');
const base={area:1,areaUnit:'hectare'};
for(const [crop,state] of [['Paddy','Andhra Pradesh'],['Wheat','Punjab'],['Cotton','Maharashtra'],['Bajra','Rajasthan'],['Chana','Madhya Pradesh'],['Groundnut','Gujarat'],['Onion','Maharashtra'],['Potato','Uttar Pradesh'],['Turmeric','Kerala'],['Tomato','Kerala']]){
 test(`${crop}/${state}: official expenses survive missing price, provider and storage`,()=>{
  const p=createCropPlan({...base,crop,budgetContext:{state,season:state==='Kerala'?'summer':undefined}});
  assert.ok(p.totalCostMin>0);assert.ok(p.regionalReference.reference.sourceRecord);
  assert.equal(p.revenueMin,undefined);assert.equal(p.profitMin,undefined);
  assert.ok(p.missingInputs.includes('sellingPrice'));assert.equal(p.farmerInputs.cultivationCost,undefined);
 });
}
test('no interstate fallback, protected/organic system mismatch or ambiguous substitution',()=>{
 assert.equal(matchBudgetReference('wheat',{state:'Sikkim'}),undefined);
 assert.equal(matchBudgetReference('paddy',{state:'Punjab',method:'protected'}),undefined);
 assert.equal(matchBudgetReference('paddy',{state:'Punjab',method:'organic'}),undefined);
 assert.equal(matchBudgetReference('paddy',{state:'missing district'}),undefined);
 assert.equal(resolveCropIdentity('pepper').known,false);
 assert.equal(indiaRegions.length,36);assert.equal(resolveIndiaRegion('Orissa').canonical,'Odisha');
 assert.ok(searchableCrops.length>=100);
});
test('state source totals, units, age, provenance and farmer overrides remain explicit',()=>{
 const r=matchBudgetReference('paddy',{state:'Andhra Pradesh',targetYear:2026}).reference;
 assert.equal(r.costPerHectare,64496.17);
 const p=createCropPlan({...base,crop:'Paddy',budgetContext:{state:'Andhra Pradesh'},assumptions:{sellingPrice:20,priceUnit:'inr-per-kg'}});
 assert.equal(p.totalCostMin,r.costPerHectare);
 assert.equal(p.totalYieldMin,r.yieldQuintalPerHectare);
 assert.equal(p.revenueMin,p.totalYieldMin*2000);
 assert.equal(p.regionalReference.ageYears,5);
 const override=createCropPlan({...base,crop:'Paddy',budgetContext:{state:'Andhra Pradesh'},assumptions:{cultivationCost:0,costBasis:'total-cycle',yieldPerArea:0,yieldUnit:'kg-per-acre',sellingPrice:0,priceUnit:'inr-per-kg'}});
 assert.equal(override.totalCostMin,0);assert.equal(override.revenueMin,0);assert.equal(override.roiMin,undefined);assert.equal(override.breakEvenPriceMin,undefined);
});
test('partial component budgets never become zero-filled complete totals or double counted aggregates',()=>{
 const partial=createCropPlan({...base,crop:'Custom herb',assumptions:{expenseMode:'components',expenses:{Seed:0,Labour:100}}});
 assert.equal(partial.totalCostMin,undefined);assert.equal(partial.partialExpenseTotal,100);
 const expenses=Object.fromEntries(expenseCategories.map(k=>[k,k==='Labour'?100:0]));
 const p=createCropPlan({...base,crop:'Custom herb',assumptions:{expenseMode:'components',expenses,cultivationCost:99999,costBasis:'total-cycle',establishmentCost:1000,financingCost:10}});
 assert.equal(p.totalCostMin,1110);assert.equal(p.operatingCost,100);
 assert.throws(()=>createCropPlan({...base,crop:'Paddy',budgetContext:{state:'Punjab'},assumptions:{financingCost:100}}));
});
test('perennial crops require production stage; coconut never acquires a quintal/nut conversion',()=>{
 const p=createCropPlan({...base,crop:'Coconut',budgetContext:{state:'Kerala'},assumptions:{orchardStatus:'new',cultivationCost:10000,costBasis:'total-cycle'}});
 assert.equal(p.revenueMin,undefined);assert.equal(p.totalCostMin,10000);
 const bearing=createCropPlan({...base,crop:'Coconut',budgetContext:{state:'Kerala'},assumptions:{orchardStatus:'bearing',orchardAgeYears:12}});
 assert.equal(bearing.totalCostMin,97530);assert.equal(bearing.totalYieldMin,undefined);assert.equal(bearing.durationDays,365);
});
test('large/fractional area, tonnes, loss scenarios and invalid units are deterministic',()=>{
 const assumptions={yieldPerArea:1,yieldUnit:'tonne-per-hectare',sellingPrice:1,priceUnit:'inr-per-kg',cultivationCost:2000,costBasis:'per-hectare',scenarioVariationPercent:10};
 const p=createCropPlan({...base,crop:'Custom',area:0.5,assumptions});
 assert.equal(p.totalYieldMin,5);assert.equal(p.profitMin,-500);assert.equal(p.scenarios.length,3);
 assert.ok(createCropPlan({...base,crop:'Custom',area:100000,assumptions}).totalCostMin>0);
 assert.throws(()=>createCropPlan({...base,crop:'Custom',assumptions:{...assumptions,yieldUnit:'bigha'}}));
 assert.throws(()=>createCropPlan({...base,crop:'Custom',assumptions:{...assumptions,sellingPrice:Infinity}}));
});
test('benchmark references are disjoint and dated before national test labels',()=>{
 const train=budgetReferences.filter(r=>r.dataYear==='2020-21'&&r.costConcept==='A2');
 const testRows=budgetReferences.filter(r=>r.dataYear==='2021-22'&&r.costConcept==='A2');
 for(const r of testRows){const m=matchBudgetReference(r.cropId,{state:r.state,season:r.season},train,2021);if(m){assert.notEqual(m.reference.id,r.id);assert.ok(m.reference.dataYear<r.dataYear);}}
});
test('all source A2 ledgers reconcile; one edited category replaces exactly once and stays source-bound',()=>{
 for(const r of budgetReferences.filter(r=>r.costConcept==='A2'))assert.ok(Math.abs(Object.values(r.a2Breakdown).reduce((a,b)=>a+b,0)-r.costPerHectare)<0.001);
 const r=matchBudgetReference('paddy',{state:'Andhra Pradesh'}).reference;
 const p=createCropPlan({...base,crop:'Paddy',budgetContext:{state:'Andhra Pradesh'},assumptions:{referenceOverrideSourceId:r.id,referenceComponentOverrides:{Seed:r.a2Breakdown.Seed+1000}}});
 assert.ok(Math.abs(p.totalCostMin-r.costPerHectare-1000)<1e-6);assert.equal(p.costConcept,'Adjusted A2');
 const different=createCropPlan({...base,crop:'Paddy',budgetContext:{state:'Punjab'},assumptions:{referenceOverrideSourceId:r.id,referenceComponentOverrides:{Seed:999999}}});
 assert.equal(different.totalCostMin,matchBudgetReference('paddy',{state:'Punjab'}).reference.costPerHectare);
});
test('conflicting same-concept source cells cause abstention',()=>{
 const r=budgetReferences.find(r=>r.cropId==='paddy');
 assert.equal(matchBudgetReference('paddy',{state:r.state},[r,{...r,id:'conflict',costPerHectare:r.costPerHectare+1}]),undefined);
});

test('mustard prior-year sheet spelling is ingested rather than losing benchmark coverage',()=>{
 const prior=budgetReferences.filter(r=>r.cropId==='rapeseed-mustard'&&r.dataYear==='2020-21');
 assert.equal(prior.length,12);
 assert.ok(prior.every(r=>r.sourceRecord.startsWith('R & M!') && r.normalizedUnits.cost==='INR/hectare'));
});

test('Kerala district paddy selects observed seasonal Cost A without inventing district yield',()=>{
 const context={state:'Kerala',district:'Palakkad',season:'autumn'};
 const m=matchBudgetReference('paddy',context);
 assert.equal(m.scope,'district-season');assert.equal(m.reference.costPerHectare,72170);
 assert.equal(m.reference.sourceRecord,'Table 2.1.1.9:Palakkad:2023-24');
 assert.equal(matchBudgetReference('paddy',{...context,district:'Kasargod'}).reference.costPerHectare,95200);
 const plan=createCropPlan({...base,crop:'Paddy',budgetContext:context});
 assert.equal(plan.totalCostMin,72170);assert.equal(plan.totalYieldMin,undefined);
 assert.ok(plan.missingInputs.includes('yieldPerArea'));assert.ok(plan.missingInputs.includes('sellingPrice'));
 const broad=matchBudgetReference('paddy',{...context,district:'Unrecognized district'});
 assert.equal(broad.reference.district,null);assert.equal(broad.reference.costPerHectare,82488);
 assert.ok(broad.limitations.includes('State aggregate; district, variety, irrigation and method may differ.'));
});

test('district series are complete only where reported, and the benchmark cutoff never uses future rows',()=>{
 const rows=budgetReferences.filter(r=>r.district);
 assert.equal(rows.length,123);assert.equal(rows.filter(r=>r.dataYear==='2023-24').length,41);
 assert.equal(matchBudgetReference('paddy',{state:'Kerala',district:'Wayanad',season:'autumn'}).reference.district,null);
 const prior=matchBudgetReference('paddy',{state:'Kerala',district:'Palakkad',season:'autumn',targetYear:2022},budgetReferences,2022);
 assert.equal(prior.reference.dataYear,'2021-22');assert.equal(prior.reference.costPerHectare,57598);
});

test('system and district constraints filter before choosing a compatible reference',()=>{
 const r=budgetReferences.find(r=>r.cropId==='paddy');
 const organic={...r,id:'organic',dataYear:'2019-20',method:'organic'};
 assert.equal(matchBudgetReference('paddy',{state:r.state,method:'organic'},[r,organic]).reference.id,'organic');
 const district={...r,id:'district',district:'District A'};
 assert.equal(matchBudgetReference('paddy',{state:r.state,district:'District B'},[district]),undefined);
 assert.equal(matchBudgetReference('paddy',{state:r.state},[district]),undefined);
 assert.equal(matchBudgetReference('paddy',{state:r.state,targetYear:2010},[r]),undefined);
 const irrigated={...r,id:'specific-irrigation',irrigation:'irrigated'};
 assert.equal(matchBudgetReference('paddy',{state:r.state,irrigation:'irrigated'},[r,irrigated]).reference.id,'specific-irrigation');
 assert.equal(matchBudgetReference('paddy',{state:r.state},[r,{...r,id:'conflicting-yield',yieldQuintalPerHectare:r.yieldQuintalPerHectare+1}]),undefined);
});
