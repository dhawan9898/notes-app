import { test, expect } from '@playwright/test';

test('a lesson marked complete stays complete after a reload', async ({ page }) => {
  await page.goto('./c/');
  const toggle = page.locator('[data-toggle]').first();
  const id = await toggle.getAttribute('data-toggle');
  await toggle.click();
  await page.reload();
  await expect(page.locator(`[data-item="${id}"]`)).toHaveAttribute('data-done', /.*/);
});

test('search finds a lesson and opens it', async ({ page }) => {
  await page.goto('./search/');
  await page.getByRole('searchbox', { name: 'Search' }).fill('pointer');
  const first = page.locator('[data-results] a').first();
  await expect(first).toBeVisible();
  const target = await first.getAttribute('href');
  await first.click();
  await expect(page).toHaveURL(new RegExp(`${target}$`));
  await expect(page.locator('h1').first()).toBeVisible();
});

test('the chosen theme is kept on other pages', async ({ page }) => {
  await page.goto('./you/');
  await page.locator('[data-set="theme"][data-value="dark"]').click();
  await page.goto('./learn/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
