import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// FORA Daily (docs/daily.md). Sets are content, so these tests read the newest
// published date from the archive and skip the set checks until one exists.
// /daily is fetched as /daily.html: Pages serves it at /daily beside the
// /daily/ directory, which the local static server would list instead.
async function newestSet(request: import('@playwright/test').APIRequestContext): Promise<string | null> {
  const html = await (await request.get('/daily/archive')).text();
  return html.match(/data-daily-set="(\d{4}-\d{2}-\d{2})"/)?.[1] ?? null;
}

test('the daily archive explains how daily checks work', async ({ page }) => {
  await page.goto('/daily/archive');
  await expect(page.getByRole('heading', { level: 1, name: 'All daily checks' })).toBeVisible();
  await expect(page.locator('#how')).toContainText('primary source');
  await expect(page.locator('#how')).toContainText('never send a notification');
});

test('a daily set reads without JavaScript and links its sources', async ({ browser, request }) => {
  const date = await newestSet(request);
  test.skip(!date, 'No FORA Daily set is published yet.');
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`/daily/${date}`);
  const cards = page.locator('[data-daily-card]');
  expect(await cards.count()).toBeGreaterThanOrEqual(3);
  for (const card of await cards.all()) {
    await expect(card.getByRole('heading', { level: 2 })).toBeVisible();
    await expect(card.getByRole('list', { name: 'Sources' }).getByRole('link').first()).toHaveAttribute('href', /^https:\/\//);
  }
  await expect(page.locator('[data-daily-progress]')).toBeHidden();
  const canonical = await (await request.get('/daily.html')).text();
  expect(canonical).toContain(`<link rel="canonical" href="https://thefourthangle.pages.dev/daily/${date}"`);
  await context.close();
});

test('a daily set passes axe and counts cards as read', async ({ page, request }) => {
  const date = await newestSet(request);
  test.skip(!date, 'No FORA Daily set is published yet.');
  await page.goto(`/daily/${date}`);
  await expect(page.locator('[data-daily-progress]')).toBeVisible();
  await expect(page.locator('[data-daily-read]')).not.toHaveText('0');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});

test('the homepage strip and column lead to the newest set and show reading progress', async ({ page, request }) => {
  const date = await newestSet(request);
  test.skip(!date, 'No FORA Daily set is published yet.');
  await page.clock.setFixedTime(new Date(`${date}T09:00:00+08:00`));
  await page.addInitScript((d: string) => localStorage.setItem('tfa:v1:daily-read', JSON.stringify({ [d]: [0] })), date as string);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('html.js-reader-mounted')).toHaveCount(1);
  const strip = page.locator('[data-daily-strip]:visible');
  await expect(strip).toHaveAttribute('data-daily-strip', 'started');
  await expect(strip).toHaveAttribute('href', new RegExp(`^/daily/${date}#c\\d$`));
  await expect(strip).toContainText(/1 of \d/);
  await expect(page.locator('[data-daily-status]:visible')).toContainText('Daily checks: today');

  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = page.locator('[data-daily-panel]:visible');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('link').first()).toHaveAttribute('href', `/daily/${date}#c1`);
});
