import { test, expect } from '@playwright/test';

// Playwright turns the browser's back/forward cache off. Turn it on: a page restored by Back keeps its old memory and
// gets no `storage` events for what happened meanwhile, so it must not write that old memory over newer data.
test.use({ channel: 'chromium', launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } });

test('a page restored by Back does not write old data over newer data', async ({ page }) => {
  await page.goto('./c/');
  const toggle = (n: number) => page.locator('[data-toggle]').nth(n);
  const a = (await toggle(0).getAttribute('data-toggle'))!, b = (await toggle(1).getAttribute('data-toggle'))!, c = (await toggle(2).getAttribute('data-toggle'))!;
  await toggle(0).click();
  await page.evaluate(() => { (window as unknown as { kept: boolean }).kept = true; });
  await page.goto('./learn/');                              // leave, then complete a second lesson from a fresh page
  await page.goto('./c/');
  await page.locator(`[data-toggle="${b}"]`).evaluate((el) => (el as HTMLElement).click());
  await page.evaluate(() => history.go(-2)).catch(() => {}); // back to the first page, restored from the cache
  await page.waitForURL(/\/c\/$/, { waitUntil: 'commit' });
  await page.waitForTimeout(500);
  await expect.poll(() => page.evaluate(() => (window as unknown as { kept?: boolean }).kept), { message: 'the page came from the back/forward cache' }).toBe(true);
  await page.locator(`[data-toggle="${c}"]`).evaluate((el) => (el as HTMLElement).click());
  const done = await page.evaluate(() => JSON.parse(localStorage.getItem('dn:progress')!).data.done);
  expect(Object.keys(done).sort()).toEqual([a, b, c].sort());
});
