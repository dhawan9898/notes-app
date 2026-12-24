// The Practice screens on a phone: the full-screen terminal, the steps of a start and of a run, and no sideways scrolling.
import { test, expect, type Page } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });
const SLOW = { timeout: 60_000 };
const running = (page: Page) => expect(page.locator('[data-t-status]')).toHaveText('Linux is running', SLOW);
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;
const back = (page: Page) => page.evaluate(() => (window as unknown as { dnBack: () => boolean }).dnBack());
/** The workspace starts at the top and ends at the bottom of what is visible, with the key row last. */
async function fills(page: Page) {
  const h = page.viewportSize()!.height;
  await expect.poll(async () => Math.round((await box(page, '[data-t-screen]')).height)).toBe(h);
  expect((await box(page, '[data-t-screen]')).y).toBe(0);
  const keys = await box(page, '.term-keys');
  expect(Math.abs(keys.y + keys.height - h)).toBeLessThanOrEqual(2);
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Holds back one file until the returned function is called, so that a state that passes quickly can be looked at. */
async function hold(page: Page, url: string) {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(url, async (route) => { await held; await route.continue(); });
  return release;
}

test.describe('full-screen terminal', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'on wide screens nothing goes full-screen'));

  test('covers the screen, and the button and Back close it while Linux keeps running', async ({ page }) => {
    await page.goto('./practice/terminal/');
    expect(await back(page), 'nothing to close yet').toBe(false);
    const release = await hold(page, '**/vm/bzImage.bin');
    await page.locator('[data-t-boot]').click();
    await expect(page.locator('[data-t-progress] .stages li')).toHaveText(['Download', 'Start', 'Ready']);
    await expect(page.locator('[data-t-progress] [data-at="now"]')).toHaveText('Download');
    release();
    await running(page);
    await expect(page.locator('[data-t-progress]')).toBeHidden();
    await fills(page);
    await expect(page.locator('header.topbar')).toBeHidden();
    await expect(page.locator('.dock')).toBeHidden();
    const close = await box(page, '[data-t-close]');
    expect(Math.min(close.width, close.height)).toBeGreaterThanOrEqual(44);

    await page.locator('[data-t-close]').click();
    await expect(page.locator('header.topbar')).toBeVisible();
    await expect(page.locator('.dock')).toBeVisible();
    await expect(page.locator('[data-t-status]')).toHaveText('Linux is running');
    await page.locator('[data-t-open]').click();
    await fills(page);

    expect(await back(page)).toBe(true);
    await expect(page.locator('header.topbar')).toBeVisible();
    await expect(page.locator('[data-t-open]')).toBeVisible();
    expect(await back(page)).toBe(false);
    await expect(page.locator('[data-t-status]')).toHaveText('Linux is running');
    await page.locator('[data-t-open]').click();
    await page.locator('.xterm').click();
    await page.keyboard.type('echo st""ill here');
    await page.keyboard.press('Enter');
    await expect(page.locator('.xterm-rows')).toContainText('still here');
  });

  test('Escape goes to the shell and does not close it', async ({ page }) => {
    await page.goto('./practice/terminal/');
    await page.locator('[data-t-boot]').click();
    await running(page);
    await page.locator('.xterm').click();
    await page.keyboard.type('cat -v');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    await expect(page.locator('.xterm-rows')).toContainText('^[');
    await fills(page);
  });

  test('follows the keyboard, with the queue as one row above the keys', async ({ page }) => {
    await page.goto('./practice/terminal/?c=cat&c=echo%20a%20long%20command%20that%20does%20not%20fit%20on%20one%20line%20of%20a%20phone');
    await running(page);
    await expect(page.locator('[data-t-wait]')).toBeVisible();
    await expect(page.locator('[data-t-stop]')).toBeVisible();
    const rows = page.locator('.xterm-rows > div'), tall = await rows.count();
    const oneRow = async () => {
      const queue = await box(page, '[data-t-queue]'), keys = await box(page, '.term-keys');
      expect(queue.height).toBeLessThanOrEqual(60);
      expect(Math.abs(queue.y + queue.height - keys.y)).toBeLessThanOrEqual(2);
      const command = await box(page, '[data-t-queue-list] li.next code');
      const button = await box(page, (await page.locator('[data-t-wait]').isVisible()) ? '[data-t-wait]' : '[data-t-run-next]');
      expect(command.x + command.width, 'the command ends before the buttons').toBeLessThanOrEqual(button.x + 1);
    };
    await oneRow();
    await page.locator('.xterm').click();
    await page.setViewportSize({ width: 390, height: 460 });                 // what an app that resizes for the keyboard does
    await expect(page.locator('body')).toHaveClass(/kb-open/);
    await fills(page);
    await expect.poll(() => rows.count()).toBeLessThan(tall);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(rows).toHaveCount(tall);
    await page.locator('[data-t-stop]').click();
    await expect(page.locator('[data-t-run-all]')).toBeEnabled();
    await expect(page.locator('[data-t-run-next]')).toBeVisible();
    await oneRow();
  });

  test('the colors of the screen follow the theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('./practice/terminal/');
    await page.locator('[data-t-boot]').click();
    await running(page);
    const ink = () => page.locator('.xterm-rows').evaluate((el) => getComputedStyle(el).color);
    const light = await ink();
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(ink).not.toBe(light);
  });
});

test('on a wide screen the terminal stays in the page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'wide screens only');
  await page.goto('./practice/terminal/');
  await page.locator('[data-t-boot]').click();
  await running(page);
  await expect(page.locator('header.topbar')).toBeVisible();
  await expect(page.locator('[data-t-close]')).toBeHidden();
  await expect(page.locator('[data-t-open]')).toBeHidden();
  expect((await box(page, '[data-t-screen]')).width).toBeLessThan(page.viewportSize()!.width);
});

for (const [name, path, run, out, last] of [
  ['the playground', './practice/playground/', '[data-pg-run]', '[data-pg-out]', 'Run'],
  ['a problem', './practice/c/swap-ints/', '[data-pp-run]', '[data-pp-res]', 'Test'],
] as const) {
  test(`a run on ${name} shows its stages`, async ({ page }) => {
    await page.goto(path);
    const release = await hold(page, '**/runner/clang.wasm');
    const work = page.locator('[data-seg="work"]');
    if (await work.isVisible()) await work.click();
    await page.locator(run).click();
    const stages = page.locator(`${out} .stages li`);
    await expect(stages).toHaveText(['Compile', 'Link', last]);
    await page.locator(out).evaluate((el) => {
      const seen = ((window as unknown as { seen: Set<string> }).seen = new Set<string>());
      new MutationObserver(() => el.querySelectorAll('.stages [data-at="now"]').forEach((li) => seen.add(li.textContent!))).observe(el, { subtree: true, attributes: true, childList: true });
    });
    release();
    await expect(stages).toHaveCount(0, SLOW);                              // the result took their place
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toContain('Compile');
  });
}

test.describe('at 360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });
  test('no Practice screen scrolls sideways', async ({ page }) => {
    for (const path of ['./practice/', './practice/labs/', './practice/playground/', './practice/terminal/']) {
      await page.goto(path);
      expect(await sideways(page), path).toBeLessThanOrEqual(1);
    }
    await page.goto('./practice/terminal/?c=cat&c=echo%20a%20long%20command%20that%20does%20not%20fit%20on%20one%20line');
    await running(page);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    const inside = async (selector: string) => { const b = await box(page, selector); expect(b.x + b.width, selector).toBeLessThanOrEqual(360); };
    for (const s of ['[data-t-screen]', '[data-t-restart]', '[data-t-status]']) await inside(s);
  });
});
