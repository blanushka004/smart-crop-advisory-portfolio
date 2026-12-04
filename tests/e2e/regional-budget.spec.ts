import {test,expect} from './fixtures';
import {languages} from '../../src/lib/languages';
import {translate} from '../../src/lib/translations';
import {waitForFarmerApp,setApplicationLanguage,assertNoHorizontalOverflow} from './helpers';

test('explicit zero costs, yield and price produce no NaN or undefined ratios',async({page})=>{
 await page.goto('/business');await waitForFarmerApp(page);
 await setApplicationLanguage(page,'English','en');
 await page.getByLabel('What are you growing?',{exact:true}).fill('Custom zero-yield herb');
 await page.getByPlaceholder('e.g. 5').fill('0.5');
 for(const label of ['Expected yield per area','Expected selling price','Applicable cultivation cost'])await page.getByLabel(label,{exact:true}).fill('0');
 await expect(page.getByText('Investment, revenue and return',{exact:true})).toBeVisible();
 await expect(page.getByTestId('budget-details')).toContainText('Not available');
 await expect(page.locator('main')).not.toContainText(/NaN|undefined|Infinity/);
});

for(const lang of languages){
 test(`${lang.code}: regional expenses, component override, draft reload at 390px`,async({page})=>{
  await page.goto('/business');await waitForFarmerApp(page);
  await setApplicationLanguage(page,lang.nativeName,lang.code);
  const t=(k:string)=>translate(lang.code,k);
  await page.getByLabel(t('What are you growing?'),{exact:true}).fill(t('Paddy'));
  await page.getByPlaceholder(t('e.g. 5')).fill('1');
  await page.getByLabel(t('Area unit'),{exact:true}).selectOption('hectare');
  await page.locator('#budget-state').selectOption('Andhra Pradesh');
  await page.locator('#budget-district').fill('Farmer-entered district');
  await expect(page.getByTestId('budget-details')).toContainText('2021-22');
  await expect(page.getByTestId('budget-details')).toContainText(t('Historical survey costs; not adjusted to current prices.'));
  await page.getByTestId('budget-details').locator('summary').click();
  const seed=page.locator('#reference-Seed');
  const original=Number(await seed.inputValue());
  await seed.fill(String(original+1000));
  await page.getByLabel(t('Expected selling price'),{exact:true}).fill('2000');
  await expect(page.getByText(t('Investment, revenue and return'),{exact:true})).toBeVisible();
  const market=page.getByText(t('Market data status'),{exact:true}).locator('..');
  await expect(market).toContainText(t('Expected selling price'));
  await market.locator('summary').click();
  await expect(market).toContainText('2021-22');
  await expect(market).toContainText(t('Selling price is a farmer assumption, not a guaranteed harvest price.'));
  await expect(market).not.toContainText(t('Undocumented'));
  const read=()=>page.evaluate(()=>{
   const key=Object.keys(localStorage).find(k=>k.startsWith('businessEstimate:'))!;
   const d=JSON.parse(localStorage.getItem(key)!);return {cost:d.estimate.totalCostMin,concept:d.estimate.costConcept,crop:d.cropId,state:d.budgetContext.state,district:d.budgetContext.district};
  });
  expect(await read()).toEqual({cost:65496.17,concept:'Adjusted A2',crop:'paddy',state:'Andhra Pradesh',district:'Farmer-entered district'});
  await page.reload();await waitForFarmerApp(page);
  expect((await read()).cost).toBeCloseTo(65496.17,2);
  await expect(page.locator('#budget-district')).toHaveValue('Farmer-entered district');
  await page.locator('#budget-state').selectOption('Kerala');
  await page.locator('#budget-district').fill('Palakkad');
  await page.getByText(t('Season and production system'),{exact:true}).click();
  await page.locator('#budget-season').selectOption('autumn');
  await expect.poll(async()=>(await read()).cost).toBe(72170);
  await expect(page.getByTestId('budget-details')).toContainText('Palakkad');
  await expect(page.getByTestId('budget-details')).toContainText(t('District aggregate; variety, irrigation and method may differ.'));
  await expect(page.getByTestId('partial-crop-plan')).toContainText(t('Expected yield per area'));
  const comparison=page.getByTestId('regional-comparison');
  await comparison.locator('summary').click();
  await comparison.getByLabel(t('Paddy'),{exact:true}).check();
  await expect(comparison).toContainText('Palakkad');
  await expect(comparison).toContainText(t('District aggregate; variety, irrigation and method may differ.'));
  await page.reload();await waitForFarmerApp(page);
  expect((await read()).cost).toBe(72170);
  await page.setViewportSize({width:390,height:900});await assertNoHorizontalOverflow(page);
  await page.screenshot({path:`test-results/regional-budget-${lang.code}-390.png`,fullPage:true});
 });
}
