import { expect, type Page } from '@playwright/test';

export async function waitForFarmerApp(page: Page) {
  await expect(page.getByTestId('onboarding-state')).toBeAttached({ timeout: 30_000 });
  await expect(page.getByTestId('onboarding-state')).toHaveAttribute('data-step', 'done', { timeout: 30_000 });
  await page.evaluate(async()=>{
    const state=window as any;
    const value={route:location.pathname,sinceNavigationMs:performance.now()};
    (state.__qaAppReady??=[]).push(value);
    await state.__qaReportAppReady?.(value);
  });
}

export async function finishEnglishOnboarding(page: Page) {
  await page.goto('/');
  const state = page.getByTestId('onboarding-state');
  await expect(state).toBeAttached({ timeout: 30_000 });
  if (await state.getAttribute('data-step') === 'welcome') {
    await page.getByRole('button', { name: 'Choose Language' }).click();
    await expect(state).toHaveAttribute('data-step', 'language');
  }
  if (await state.getAttribute('data-step') === 'language') {
    await page.getByTestId('onboarding-language-select').click();
    await page.getByRole('option', { name: 'English', exact: true }).click();
    await page.getByRole('button', { name: 'Save language' }).click();
    await expect(state).toHaveAttribute('data-step', 'profile');
  }
  if (await state.getAttribute('data-step') === 'profile') {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(state).toHaveAttribute('data-step', 'permissions');
  }
  if (await state.getAttribute('data-step') === 'permissions') {
    await page.getByRole('button', { name: 'Continue without setup' }).click();
    await expect(state).toHaveAttribute('data-step', 'crop');
  }
  if (await state.getAttribute('data-step') === 'crop') {
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(state).toHaveAttribute('data-step', 'done');
  }
  await waitForFarmerApp(page);
}

export async function setApplicationLanguage(page: Page, nativeName: string, code: string) {
  await page.getByTestId('settings-trigger').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByTestId('app-language-select').click();
  await page.getByRole('option', { name: nativeName, exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', code);
  await page.keyboard.press('Escape');
}

export async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'essential page content should not create horizontal scrolling').toBeLessThanOrEqual(2);
}

export function captureRuntimeFailures(page: Page) {
  const failures: string[] = [];
  page.on('pageerror', error => failures.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() === 'error' && !/permission-denied|insufficient permissions/i.test(message.text())) {
      failures.push(`console: ${message.text()}`);
    }
  });
  return failures;
}
