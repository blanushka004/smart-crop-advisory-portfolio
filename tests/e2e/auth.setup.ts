import { test as setup, expect } from './fixtures';
import { finishEnglishOnboarding } from './helpers';

setup('silent anonymous authentication and first-use onboarding', async ({ page, context }) => {
  await finishEnglishOnboarding(page);
  await expect(page.getByText('Login', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Sign up', { exact: true })).toHaveCount(0);
  await context.storageState({ path: 'test-results/e2e-auth.json', indexedDB: true });
});
