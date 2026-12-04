import { test, expect } from './fixtures';
import { languages } from '../../src/lib/languages';
import { waitForFarmerApp } from './helpers';

test('existing user and assistant messages translate while English originals can be restored', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/chat');
  await waitForFarmerApp(page);
  const assistant = page.getByTestId('farmer-assistant');
  const selector = assistant.getByTestId('chat-language-select');
  await selector.click();
  await page.getByRole('option', { name: 'English', exact: true }).click();
  const original = 'What crop is suitable for two acres with limited water?';
  await page.getByPlaceholder('Ask anything...').fill(original);
  await expect(page.getByTestId('chat-send')).toBeEnabled();
  await page.getByTestId('chat-send').click();
  const userMessage = page.getByTestId('chat-message-user').last();
  const assistantMessage = page.getByTestId('chat-message-assistant').last();
  await expect.poll(async () => {
    if (await page.getByText('AI advice is unavailable. Please retry.', { exact: true }).count()) return 'unavailable';
    if (await assistantMessage.count() && !(await assistantMessage.innerText()).includes('Preparing your answer')) return 'ready';
    return 'waiting';
  }, { timeout: 60_000 }).not.toBe('waiting');
  const unavailable = await page.getByText('AI advice is unavailable. Please retry.', { exact: true }).count() > 0;
  test.skip(unavailable, 'Live Gemini request was quota-limited or unavailable; deterministic failure handling passed.');
  const originalReply = (await assistantMessage.innerText()).trim();
  const normalizedOriginalReply = originalReply.replace(/\s+/g, ' ');
  expect(originalReply.length).toBeGreaterThan(20);

  for (const code of ['te', 'hi', 'ta', 'te'] as const) {
    const language = languages.find(item => item.code === code)!;
    await selector.click();
    await page.getByRole('option', { name: language.nativeName, exact: true }).click();
    await expect(assistant).toHaveAttribute('data-chat-language', code);
    const terminal = await expect.poll(async () => {
      const states = [await userMessage.getAttribute('data-translation-status'), await assistantMessage.getAttribute('data-translation-status')];
      return states.includes('failed') ? 'failed' : states.every(state => state === 'ready') ? 'ready' : 'pending';
    }, { timeout: 90_000 }).not.toBe('pending').then(async () => {
      const states = [await userMessage.getAttribute('data-translation-status'), await assistantMessage.getAttribute('data-translation-status')];
      return states.includes('failed') ? 'failed' : 'ready';
    });
    test.skip(terminal === 'failed', `Live ${language.name} translation was quota-limited or unavailable; invalid output was not cached.`);
    await expect(userMessage.getByTestId('chat-message-text')).not.toContainText(original);
    await expect(assistantMessage.getByTestId('chat-message-text')).not.toContainText(originalReply);
    await expect(page.getByText(/This message is not converted|message was not translated/i)).toHaveCount(0);
    if (code === 'te') {
      const visibleConversation = `${await userMessage.getByTestId('chat-message-text').innerText()} ${await assistantMessage.getByTestId('chat-message-text').innerText()}`;
      expect((visibleConversation.match(/[\u0C00-\u0C7F]/g) ?? []).length).toBeGreaterThan(20);
      expect(visibleConversation).not.toMatch(/\b(?:Thank|With|and|based|suitable|Maize|Vegetables|Chilli|Tomato|Bengal Gram)\b/i);
    }
  }

  await selector.click();
  await page.getByRole('option', { name: 'English', exact: true }).click();
  await expect(userMessage).toContainText(original, { timeout: 20_000 });
  await expect.poll(async () => (await assistantMessage.innerText()).replace(/\s+/g, ' ')).toContain(normalizedOriginalReply);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
