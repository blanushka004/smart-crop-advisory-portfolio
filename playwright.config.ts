import { defineConfig, devices } from '@playwright/test';

const executablePath = process.env.E2E_BROWSER_PATH;
const developmentMode = process.env.E2E_DEV === '1';
const port = Number(process.env.E2E_PORT || 3100);
const hostedURL = process.env.E2E_BASE_URL?.replace(/\/$/, '');
const baseURL = hostedURL || `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }], ['json', { outputFile: 'test-results/e2e-report.json' }]],
  outputDir: 'test-results/playwright',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath },
  },
  webServer: hostedURL ? undefined : {
    command: `node scripts/next.cjs ${developmentMode ? 'dev' : 'start'} -p ${port} --hostname 127.0.0.1`,
    url: baseURL,
    reuseExistingServer: process.env.E2E_REUSE === '1',
    timeout: 120_000,
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium',
      testIgnore: /auth\.setup\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'test-results/e2e-auth.json',
      },
    },
  ],
});
