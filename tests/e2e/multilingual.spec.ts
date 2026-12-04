import { test, expect } from './fixtures';
import { dictionaries } from '../../src/lib/translations';
import { languages } from '../../src/lib/languages';
import { assertNoHorizontalOverflow, setApplicationLanguage, waitForFarmerApp } from './helpers';

const routes = [
  { path: '/chat', key: 'AI Agri-Advisory' },
  { path: '/weather', key: 'Agricultural Weather Report' },
  { path: '/soil-health', key: 'Soil Health Analysis' },
  { path: '/pest-diagnosis', key: 'Crop Diagnosis' },
  { path: '/business', key: 'Farm Business' },
] as const;

test('all 11 application languages render every release route without fallback or overflow', async ({ page }) => {
  test.setTimeout(600_000);
  for (const language of languages) {
    await page.goto('/');
    await waitForFarmerApp(page);
    await setApplicationLanguage(page, language.nativeName, language.code);
    await expect(page.getByText(dictionaries[language.code].Dashboard, { exact: true }).first()).toBeVisible();
    await page.setViewportSize({width:390,height:900});await assertNoHorizontalOverflow(page);
    await page.setViewportSize({width:1280,height:900});
    for (const route of routes) {
      await page.goto(route.path);
      await waitForFarmerApp(page);
      await expect(page.getByRole('heading', { name: dictionaries[language.code][route.key], exact: true })).toBeVisible();
      await expect(page.getByText(/Translation unavailable|missing translation/i)).toHaveCount(0);
      await assertNoHorizontalOverflow(page);
      await page.setViewportSize({width:390,height:900});
      await assertNoHorizontalOverflow(page);
      await expect(page.getByRole('heading',{name:dictionaries[language.code][route.key],exact:true})).toBeVisible();
      const toggle=await page.getByTestId('mobile-navigation-toggle').boundingBox();
      const heading=await page.getByRole('heading',{name:dictionaries[language.code][route.key],exact:true}).boundingBox();
      expect(toggle).not.toBeNull();expect(heading).not.toBeNull();
      expect(heading!.y,`${language.code} ${route.path}: menu must not cover the heading`).toBeGreaterThanOrEqual(toggle!.y+toggle!.height);
      if(route.path==='/chat'){
        await page.getByTestId('mobile-navigation-toggle').click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      if(route.path==='/business'){
        const clipped=await page.locator('main').evaluate(main=>Array.from(main.querySelectorAll('h1, p, input, select, button')).filter(el=>{
          const box=el.getBoundingClientRect();return box.width>0&&(box.left < -2 || box.right > document.documentElement.clientWidth+2);
        }).map(el=>({tag:el.tagName,text:el.textContent?.slice(0,60)})));
        expect(clipped,`${language.code}: business content must fit without hidden clipping`).toEqual([]);
      }
      if(language.code==='te')await page.screenshot({path:`test-results/telugu-${route.path.slice(1)}-390.png`,fullPage:true});
      await page.setViewportSize({width:1280,height:900});
    }
  }
});

test('application and chat language remain independent', async ({ page }) => {
  await page.goto('/');
  await waitForFarmerApp(page);
  await setApplicationLanguage(page, 'English', 'en');
  await page.goto('/chat');
  await waitForFarmerApp(page);
  const assistant = page.getByTestId('farmer-assistant');
  await assistant.getByTestId('chat-language-select').click();
  await page.getByRole('option', { name: dictionaries.te['Select Language'] === 'Telugu' ? 'తెలుగు' : languages.find(l => l.code === 'te')!.nativeName, exact: true }).click();
  await expect(assistant).toHaveAttribute('data-chat-language', 'te');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('Dashboard', { exact: true }).first()).toBeVisible();
});
