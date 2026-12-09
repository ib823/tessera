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
  // A card counts once most of it is on screen; on a short phone the first
  // card starts below the fold, so bring it into view as a reader would.
  await page.locator('[data-daily-card="0"]').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-daily-read]')).not.toHaveText('0');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});

test('the homepage deck reads the newest set in place on a phone', async ({ page, request }) => {
  const date = await newestSet(request);
  test.skip(!date, 'No FORA Daily set is published yet.');
  await page.clock.setFixedTime(new Date(`${date}T09:00:00+08:00`));
  await page.addInitScript((d: string) => localStorage.setItem('tfa:v1:daily-read', JSON.stringify({ [d]: [0] })), date as string);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('html.js-reader-mounted')).toHaveCount(1);

  const deck = page.locator('[data-daily-deck]:visible');
  await expect(deck).toHaveAttribute('data-daily-deck', date as string);
  await expect(deck).toHaveAttribute('data-daily-state', 'started');
  const cards = deck.locator('[data-deck-card]');
  const total = await cards.count();
  expect(total).toBeGreaterThanOrEqual(3);
  for (const card of await cards.all()) {
    await expect(card.getByRole('heading', { level: 3 })).toHaveCount(1);
    await expect(card.getByRole('list', { name: 'Sources' }).getByRole('link').first()).toHaveAttribute('href', /^https:\/\//);
  }

  // It resumes at the first unread check, and a swipe moves one check on.
  const count = deck.locator('[data-deck-count]');
  await expect(count).toHaveText(`2 of ${total}`);
  const track = deck.getByRole('region', { name: /FORA Daily/ });
  await track.evaluate((el) => el.scrollBy({ left: el.clientWidth * 0.9, behavior: 'instant' as ScrollBehavior }));
  await expect(count).toHaveText(`3 of ${total}`);

  // Checks on screen count as read, on this device only.
  await expect.poll(async () => page.evaluate((d: string) => JSON.parse(localStorage.getItem('tfa:v1:daily-read') ?? '{}')[d]?.length ?? 0, date as string)).toBeGreaterThan(1);

  // The arrow keys move the focused deck; End reaches the end card.
  await track.focus();
  await page.keyboard.press('End');
  await expect(count).toHaveText('Done');
  await expect(deck.locator('[data-deck-end]')).toBeInViewport({ ratio: 0.6 });
  await page.keyboard.press('Home');
  await expect(count).toHaveText(`1 of ${total}`);
});

test('the homepage deck sits in the right-hand column on desktop and passes axe', async ({ page, request }) => {
  const date = await newestSet(request);
  test.skip(!date, 'No FORA Daily set is published yet.');
  await page.clock.setFixedTime(new Date(`${date}T09:00:00+08:00`));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('html.js-reader-mounted')).toHaveCount(1);

  const deck = page.locator('[data-daily-deck]:visible');
  await expect(deck).toHaveAttribute('data-daily-state', /^(new|started)$/);
  const hero = await page.locator('.hero-entry:visible').boundingBox();
  const box = await deck.boundingBox();
  expect(box!.x, 'The deck sits right of the lead story').toBeGreaterThan(hero!.x + hero!.width);
  expect(box!.y, 'The deck starts above the fold').toBeLessThan(400);

  const count = deck.locator('[data-deck-count]');
  await expect(count).toHaveText(/^1 of \d$/);
  await expect(deck.getByRole('button', { name: 'Previous check' })).toHaveAttribute('aria-disabled', 'true');
  await deck.getByRole('button', { name: 'Next check' }).click();
  await expect(count).toHaveText(/^2 of \d$/);
  await deck.getByRole('button', { name: /^Check 3:/ }).click();
  await expect(count).toHaveText(/^3 of \d$/);

  const results = await new AxeBuilder({ page }).include('[data-daily-deck]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});

test('a set older than two days leaves the homepage', async ({ page, request }) => {
  const date = await newestSet(request);
  test.skip(!date, 'No FORA Daily set is published yet.');
  const later = new Date(Date.parse(`${date}T09:00:00+08:00`) + 3 * 86_400_000);
  await page.clock.setFixedTime(later);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('html.js-reader-mounted')).toHaveCount(1);
  await expect(page.locator('[data-daily-deck]:visible')).toHaveCount(0);
});
