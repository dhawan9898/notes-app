import { test, expect } from '@playwright/test';

// One of each page type: it loads, shows its heading, logs no errors and does not scroll sideways.
const PAGES = [
  '', 'start/', 'learn/', 'c/', 'c/getting-started/c-from-zero/', 'paths/', 'practice/',
  'practice/labs/', 'practice/terminal/', 'practice/playground/', 'practice/c/popcount/',
  'you/', 'search/', 'glossary/', 'about/',
];

for (const path of PAGES) {
  test(`page /${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url}`); });
    const response = await page.goto(`./${path}`);
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1').first()).toBeAttached();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'horizontal overflow in pixels').toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}
