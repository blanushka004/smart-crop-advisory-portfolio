import path from 'node:path';
import { test, expect } from './fixtures';
import { assertNoHorizontalOverflow, captureRuntimeFailures, waitForFarmerApp } from './helpers';

test('deterministic business estimate survives session-save success or denial', async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await page.goto('/business');
  await waitForFarmerApp(page);
  await page.getByPlaceholder('e.g. Maize, Basmati Rice').fill('paddy');
  await page.getByPlaceholder('e.g. 5').fill('2');
  await page.getByRole('button', { name: 'Calculate estimate' }).click();
  await expect(page.getByText('Investment, revenue and return')).toBeVisible();
  await expect(page.getByText(/₹[\d,]+/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Start Growing' }).click();
  await expect(page.getByText(/Crop saved and selected|estimate is shown|could not be saved/i).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Investment, revenue and return')).toBeVisible();
  expect(failures).toEqual([]);
});

test('Mango two-acre draft supports establishment then bearing farmer-input estimates', async ({ page }) => {
  await page.goto('/business');
  await waitForFarmerApp(page);
  await page.getByPlaceholder('e.g. Maize, Basmati Rice').fill('mango');
  await page.getByPlaceholder('e.g. 5').fill('2');
  await expect(page.getByTestId('partial-crop-plan')).toContainText('Mango');
  await expect(page.getByText('No crop selected yet')).toHaveCount(0);
  await page.getByLabel('Mango orchard status', { exact: true }).selectOption('new');
  await page.getByLabel('Applicable cultivation cost', { exact: true }).fill('40000');
  await expect(page.getByTestId('partial-crop-plan')).toContainText('₹40,000');
  await expect(page.getByTestId('partial-crop-plan')).toContainText('No immediate mango harvest');
  await page.getByLabel('Mango orchard status', { exact: true }).selectOption('bearing');
  await page.getByLabel('Orchard age (years)', { exact: true }).fill('8');
  await page.getByLabel('Expected yield per area', { exact: true }).fill('10');
  await page.getByLabel('Expected selling price', { exact: true }).fill('3000');
  await page.getByRole('button', { name: 'Calculate estimate' }).click();
  await expect(page.getByText('Investment, revenue and return')).toBeVisible();
  await expect(page.getByText('₹60,000', { exact: true }).first()).toBeVisible();
  await page.reload();
  await waitForFarmerApp(page);
  await expect(page.getByLabel('What are you growing?', { exact: true })).toHaveValue('mango');
  await expect(page.getByText('Investment, revenue and return')).toBeVisible();
  await expect(page.getByText(/Profit estimation failed/i)).toHaveCount(0);
});

test('unfamiliar crop uses farmer assumptions and dashboard shares the draft without saving', async ({ page }) => {
  await page.goto('/business');
  await waitForFarmerApp(page);
  await page.getByLabel('What are you growing?', { exact: true }).fill('Local herb');
  await page.getByPlaceholder('e.g. 5').fill('2');
  await page.getByLabel('Expected yield per area', { exact: true }).fill('10');
  await page.getByLabel('Expected selling price', { exact: true }).fill('3000');
  await page.getByLabel('Applicable cultivation cost', { exact: true }).fill('40000');
  await expect(page.getByText('Investment, revenue and return')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 900 });
  await assertNoHorizontalOverflow(page);
  await page.goto('/');
  await waitForFarmerApp(page);
  await expect(page.getByTestId('dashboard-business-context')).toContainText('Local herb');
  await expect(page.getByText('₹60,000', { exact: true }).first()).toBeVisible();
});

test('weather uses manual location and terminates its loading state', async ({ page }) => {
  await page.goto('/weather');
  await waitForFarmerApp(page);
  await page.getByLabel('Latitude').fill('16.51');
  await page.getByLabel('Longitude').fill('80.64');
  await page.getByRole('button', { name: 'Save manual location' }).click();
  await expect(page.getByText('Syncing API Data...')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByLabel('Forecast')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('Smart Actions')).toBeVisible();
});

test('soil keeps deterministic observations when AI guidance is unavailable or delayed', async ({ page }) => {
  await page.goto('/soil-health');
  await waitForFarmerApp(page);
  const inputs = page.locator('input[type=number]');
  await inputs.nth(0).fill('100');
  await inputs.nth(1).fill('50');
  await inputs.nth(2).fill('75');
  await inputs.nth(3).fill('6.5');
  await page.getByRole('button', { name: 'Generate AI Recommendations' }).click();
  await expect(page.getByText(/neutral|recorded|100/i).first()).toBeVisible({ timeout: 45_000 });
});

test('diagnosis shows classifier output independently of Gemini explanation', async ({ page }) => {
  test.info().annotations.push({type:'mock',description:'Native speech synthesis is simulated for this diagnosis-control test; classifier and optional Gemini calls are live.'});
  await page.addInitScript(() => {
    (window as any).__qaSpeech = { text: '', lang: '', cancellations: 0 };
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: class {
      text: string; lang = ''; voice: unknown; onstart?: (event: Event) => void;
      constructor(text: string) { this.text = text; }
    } });
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => [{ lang: 'en-IN', name: 'QA voice' }],
      cancel: () => { (window as any).__qaSpeech.cancellations++; },
      speak: (utterance: SpeechSynthesisUtterance) => {
        (window as any).__qaSpeech.text = utterance.text;
        (window as any).__qaSpeech.lang = utterance.lang;
        utterance.onstart?.(new Event('start') as SpeechSynthesisEvent);
      },
    } });
  });
  await page.goto('/pest-diagnosis');
  await waitForFarmerApp(page);
  await page.locator('input[type=file]').setInputFiles(path.resolve('ml/fixtures/Tomato___Early_blight.jpg'));
  await page.getByRole('button', { name: 'Start AI Diagnosis' }).click();
  await expect(page.getByText(/Tomato|Early blight|classifier/i).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('diagnosis-actions')).toBeVisible();
  await expect(page.getByTestId('diagnosis-voice').getByRole('button', { name: /Play advice|Stop/i })).toBeVisible();
  const play = page.getByTestId('diagnosis-voice').getByRole('button', { name: 'Play advice' });
  await expect(play).toBeEnabled({ timeout: 60_000 });
  await play.click();
  await expect(page.getByTestId('diagnosis-voice').getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__qaSpeech.lang)).toBe('en-IN');
  const speech = await page.evaluate(() => (window as any).__qaSpeech);
  expect(speech.lang).toBe('en-IN');
  expect(speech.text).toMatch(/Tomato|Early blight/i);
  expect(speech.text).toContain('0.85');
  for (const action of await page.getByTestId('diagnosis-actions').locator('li').allTextContents()) {
    expect(speech.text).toContain(action.trim());
  }
  expect(speech.text).toContain('unsupported crops');
  await page.getByTestId('diagnosis-voice').getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(play).toBeVisible();
});

test('one farmer assistant accepts an agricultural question and exposes no modes', async ({ page }) => {
  await page.goto('/chat');
  await waitForFarmerApp(page);
  // Another live test can persist a chat language for this shared synthetic UID.
  // App English and chat English are intentionally independent preferences.
  await page.getByTestId('chat-language-select').click();
  await page.getByRole('option', { name: 'English', exact: true }).click();
  await expect(page.getByText(/Profit Guidance|Eco Status|Personal mode|General mode/i)).toHaveCount(0);
  await page.getByPlaceholder('Ask anything...').fill('What crop needs less water?');
  await expect(page.getByTestId('chat-send')).toBeEnabled();
  await page.getByTestId('chat-send').click();
  const reply = page.getByTestId('chat-message-assistant').last();
  await expect.poll(async () => {
    if (await page.getByText('AI advice is unavailable. Please retry.', { exact: true }).count()) return 'unavailable';
    if (await reply.count() && !(await reply.innerText()).includes('Preparing your answer')) return 'ready';
    return 'waiting';
  }, { timeout: 60_000 }).not.toBe('waiting');
  if (!(await reply.count())) {
    await expect(page.getByText('AI advice is unavailable. Please retry.', { exact: true }).first()).toBeVisible();
    return;
  }
  await expect(reply).not.toHaveText('');
  await expect(reply).not.toContainText(/unavailable|retry|quota|timeout/i);
});

test('dashboard never remains indefinitely syncing and uses local business state', async ({ page }) => {
  await page.goto('/business');
  await waitForFarmerApp(page);
  await page.getByPlaceholder('e.g. Maize, Basmati Rice').fill('paddy');
  await page.getByPlaceholder('e.g. 5').fill('2');
  await page.getByRole('button', { name: 'Calculate estimate' }).click();
  await expect(page.getByText('Investment, revenue and return')).toBeVisible();
  await page.goto('/');
  await waitForFarmerApp(page);
  await expect(page.getByText(/Syncing Environmental Intelligence/i)).toHaveCount(0, { timeout: 25_000 });
  await expect(page.getByTestId('dashboard-business-context')).toContainText(/paddy/i);
});

test('responsive release routes have no essential horizontal overflow', async ({ page }) => {
  for (const width of [1440, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/', '/chat', '/weather', '/soil-health', '/pest-diagnosis', '/business']) {
      await page.goto(route);
      await waitForFarmerApp(page);
      await assertNoHorizontalOverflow(page);
    }
    await page.screenshot({ path: `test-results/release-${width}.png`, fullPage: true });
  }
});
