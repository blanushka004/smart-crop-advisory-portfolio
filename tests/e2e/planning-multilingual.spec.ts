import { test, expect } from './fixtures';
import { languages } from '../../src/lib/languages';
import { translate } from '../../src/lib/translations';
import { waitForFarmerApp, setApplicationLanguage, assertNoHorizontalOverflow } from './helpers';

for (const language of languages) {
  test(`${language.code}: chosen Mango planning works with localized controls at narrow width`, async ({ page }) => {
    await page.goto('/business');
    await waitForFarmerApp(page);
    await setApplicationLanguage(page, language.nativeName, language.code);
    const t = (key: string) => translate(language.code, key);
    await page.getByLabel(t('What are you growing?'), { exact: true }).fill(t('Mango'));
    await page.getByPlaceholder(t('e.g. 5')).fill('2');
    await expect(page.getByTestId('partial-crop-plan')).toContainText(t('Mango'));
    await page.getByLabel(t('Mango orchard status'), { exact: true }).selectOption('bearing');
    await page.getByLabel(t('Orchard age (years)'), { exact: true }).fill('8');
    await page.getByLabel(t('Expected yield per area'), { exact: true }).fill('10');
    await page.getByLabel(t('Expected selling price'), { exact: true }).fill('3000');
    await page.getByLabel(t('Applicable cultivation cost'), { exact: true }).fill('40000');
    await expect(page.getByText(t('Investment, revenue and return'), { exact: true })).toBeVisible();
    const values = await page.evaluate(() => {
      const key = Object.keys(localStorage).find(key => key.startsWith('businessEstimate:'));
      if (!key) return null;
      const value = JSON.parse(localStorage.getItem(key)!);
      return { cropId: value.cropId, revenue: value.estimate.revenueMin, profit: value.estimate.profitMin };
    });
    expect(values).toEqual({ cropId: 'mango', revenue: 60000, profit: 20000 });
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(page.locator('.recharts-surface').first()).toBeVisible();
    await expect.poll(() => page.locator('.recharts-bar-rectangle path').count()).toBeGreaterThan(0);
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: `test-results/planning-${language.code}-390.png`, fullPage: true });
  });
}
