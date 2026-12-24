// Finding things: the problem list on a phone, the arrow keys in search, and the first screen of a lesson on a phone.
import { test, expect } from '@playwright/test';

test.describe('problem list on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a problem is on the first screen, and the chips are behind "Filters"', async ({ page }) => {
    await page.goto('./practice/');
    const first = (await page.locator('[data-pr]').first().boundingBox())!;
    expect(first.y + first.height).toBeLessThan(844 - 90);                  // above the dock
    expect((await page.locator('.summary').boundingBox())!.height).toBeLessThanOrEqual(72);
    const toggle = page.getByRole('button', { name: /^Filters/ }), easy = page.getByRole('button', { name: 'Easy' });
    await expect(easy).toBeHidden();
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await easy.click();
    await expect(toggle).toHaveText('Filters (1)');
    await expect(page.locator('[data-pl-label]')).toContainText('Easy');
  });

  test('a link to a module says what is shown, and Clear shows everything again', async ({ page }) => {
    await page.goto('./practice/');
    const all = await page.locator('[data-pr]').count();
    const { track, module } = await page.locator('[data-pr]').first().evaluate((e) => ({ ...(e as HTMLElement).dataset })) as { track: string; module: string };
    const count = await page.locator(`[data-pr][data-track="${track}"][data-module="${module}"]`).count();
    await page.goto(`./practice/?track=${track}&module=${encodeURIComponent(module)}`);
    await expect(page.locator('[data-pl-label]')).toHaveText(`${module} · ${count} ${count === 1 ? 'problem' : 'problems'} ·`);
    await expect(page.locator('[data-pl-total]')).toHaveText(String(count));
    await expect(page.locator('[data-pr]:visible')).toHaveCount(count);
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.locator('[data-pl-active]')).toBeHidden();
    await expect(page.locator('[data-pl-total]')).toHaveText(String(all));
    await expect(page).not.toHaveURL(/module=/);
    await page.reload();
    await expect(page.locator('[data-pr]:visible')).toHaveCount(all);
  });
});

test('the arrow keys move through search results, and Enter opens the active one', async ({ page }) => {
  await page.goto('./search/');
  const input = page.getByRole('searchbox', { name: 'Search' });
  await input.fill('pointer');
  const results = page.getByRole('option');
  await expect(results.first()).toHaveAttribute('aria-selected', 'true');
  const n = await results.count();
  expect(n).toBeGreaterThan(2);
  await expect(page.locator('[data-search-count]')).toHaveText(`${n} results`);

  const points = async (i: number) => {
    await expect(results.nth(i)).toHaveAttribute('aria-selected', 'true');
    await expect(input).toHaveAttribute('aria-activedescendant', (await results.nth(i).getAttribute('id'))!);
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveCount(1);
  };
  await input.press('ArrowUp');                                             // round to the last
  await points(n - 1);
  await expect(results.nth(n - 1)).toBeInViewport();
  await input.press('ArrowDown');
  await points(0);
  await input.press('ArrowDown');
  await points(1);
  await expect(input).toBeFocused();
  const target = (await results.nth(1).getAttribute('href'))!;
  await input.press('Enter');
  await expect.poll(() => { const u = new URL(page.url()); return u.pathname + u.search + u.hash; }).toBe(target);
});

test.describe('reading a lesson on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the topic drawing gives its place to the text', async ({ page }) => {
    await page.goto('./c/');
    await page.goto((await page.locator('[data-item] a').first().getAttribute('href'))!);
    await expect(page.locator('.reading-band .glyph')).toBeHidden();
    expect((await page.locator('.article').boundingBox())!.y).toBeLessThan(844 / 2);
  });
});
