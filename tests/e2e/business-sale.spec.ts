import { test, expect } from './fixtures';
import { waitForFarmerApp } from './helpers';

test('compare opens local options and market sales show profit, loss and break-even', async ({ page }) => {
  await page.goto('/business');
  await waitForFarmerApp(page);
  await page.getByLabel('What are you growing?', { exact: true }).fill('Paddy');
  await page.getByPlaceholder('e.g. 5').fill('2');
  await page.getByLabel('Area unit').selectOption('hectare');
  await page.locator('#budget-state').selectOption('Kerala');
  await page.locator('#budget-district').fill('Palakkad');
  await page.getByText('Season and production system', { exact: true }).click();
  await page.locator('#budget-season').selectOption('autumn');

  await page.getByRole('button', { name: 'Compare crop budgets', exact: true }).click();
  const comparison = page.getByTestId('regional-comparison');
  await expect(comparison).toHaveAttribute('open', '');
  await expect(comparison).toContainText('Palakkad');
  const chosen = comparison.getByTestId('selected-crop-outcome');
  await expect(chosen).toContainText('Paddy');
  await expect(chosen).toContainText('₹1,44,340');

  const market = page.locator('#market-intelligence');
  await expect(market.getByRole('heading', { name: 'Market Intelligence' })).toBeVisible();
  await market.getByText('Estimate a harvest sale', { exact: true }).click();
  const sale = market.getByTestId('harvest-sale');
  await sale.getByLabel('Quantity to sell', { exact: false }).fill('100');
  await sale.getByLabel('Expected selling price', { exact: false }).fill('1600');
  await expect(sale).toContainText('Profit · ₹15,660');
  await sale.getByLabel('Additional selling costs', { exact: false }).fill('15660');
  await expect(sale).toContainText('Break-even · ₹0');
  await sale.getByLabel('Expected selling price', { exact: false }).fill('1500');
  await expect(sale).toContainText('Loss · ₹10,000');
});

test('dashboard module photos load and Market Intelligence links to the sale planner', async ({ page }) => {
  await page.goto('/');
  await waitForFarmerApp(page);
  const expected = {
    'AI Farming Companion': 'chat',
    'Crop & Pest Diagnosis': 'pest',
    'Soil Health Analysis': 'soil',
    'Weather Dashboard': 'weather',
    'Market Intelligence': 'market',
  };
  for (const [label, asset] of Object.entries(expected)) {
    const image = page.getByRole('img', { name: label, exact: true });
    await image.scrollIntoViewIfNeeded();
    await expect(image).toHaveAttribute('src', new RegExp(`module-${asset}\\.webp`));
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  }
  await page.getByRole('link', { name: 'Market Intelligence', exact: true }).click();
  await expect(page).toHaveURL(/\/business#market-intelligence$/);
  await expect(page.locator('#market-intelligence')).toBeVisible();
});

test('Strawberry shows cultivation and new-project reference costs in the selected crop comparison', async ({ page }) => {
  await page.goto('/business');
  await waitForFarmerApp(page);
  await page.getByLabel('What are you growing?', { exact: true }).fill('Strawberry');
  await page.getByPlaceholder('e.g. 5').fill('2');
  await page.getByLabel('Area unit').selectOption('acre');
  await page.locator('#budget-state').selectOption('Maharashtra');
  await page.getByRole('button', { name: 'Compare crop budgets', exact: true }).click();
  const selected = page.getByTestId('selected-crop-outcome');
  await expect(selected).toContainText('Strawberry');
  await expect(selected.getByTestId('historical-investment')).toContainText('₹4,82,800');
  await expect(selected.getByTestId('historical-investment')).toContainText('₹8,00,000');
  await expect(selected).toContainText('No matching local cost reference.');
  await expect(page.locator('#market-intelligence').getByTestId('historical-investment')).toContainText('National Horticulture Board');
  await page.getByLabel('Applicable cultivation cost', { exact: true }).fill('120000');
  await expect(selected).toContainText('₹1,20,000');
  await expect(selected.getByTestId('historical-investment')).toHaveCount(0);
});

test('compare two offers for a Strawberry harvest using the actual investment', async ({ page }) => {
  await page.goto('/business');
  await waitForFarmerApp(page);
  await page.getByLabel('What are you growing?', { exact: true }).fill('Strawberry');
  await page.locator('#budget-state').selectOption('Maharashtra');
  await page.locator('#budget-district').fill('Satara');

  const market = page.locator('#market-intelligence');
  await expect(market.getByTestId('market-search-location')).toContainText('Satara, Maharashtra');
  await expect(market.getByRole('link', { name: 'APEDA Farmer Connect · Exporter Directory' })).toHaveAttribute('href', /farmerconnect\.apeda\.gov\.in/);
  await market.getByText('Estimate a harvest sale', { exact: true }).click();
  const sale = market.getByTestId('harvest-sale');
  await sale.getByLabel('Actual amount invested').fill('15000');
  await sale.getByLabel('Quantity to sell', { exact: false }).fill('20');
  await sale.getByLabel('Expected selling price', { exact: false }).fill('1000');
  await sale.getByLabel('Additional selling costs', { exact: false }).fill('1000');
  await expect(sale.getByTestId('sale-outcome').first()).toContainText('Profit · ₹4,000');

  await sale.getByText('Compare a second offer', { exact: true }).click();
  await sale.getByLabel('Second offer price').fill('1200');
  await sale.getByLabel('Second offer selling costs').fill('9500');
  await expect(sale.getByTestId('sale-outcome').last()).toContainText('Loss · ₹500');
  await expect(sale.getByRole('status')).toContainText('The first offer leaves you more · ₹4,500');

  await sale.getByLabel('Second offer price').fill('1225');
  await expect(sale.getByTestId('sale-outcome').last()).toContainText('Break-even · ₹0');
  await sale.getByLabel('Expected selling price', { exact: false }).fill('500');
  await sale.getByLabel('Second offer price').fill('1000');
  await expect(sale.getByRole('status')).toHaveText('Both offers are below break-even.');
});
