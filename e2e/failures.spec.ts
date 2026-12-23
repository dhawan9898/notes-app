// Every way the compiler and the terminal can fail, forced on purpose: each must say what happened and offer another try.
// These use the real compiler and the real in-browser Linux (npm run fetch-runner, npm run fetch-linux).
import { test, expect, type Page } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });
const SLOW = { timeout: 60_000 };
const notFound = (page: Page, glob: string) => page.route(glob, (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: 'no' }));

/** Puts a program in the playground editor and presses Run. */
async function run(page: Page, code: string) {
  await page.locator('[data-ed-ta]').fill(code);
  await page.locator('[data-pg-run]').click();
}
const HELLO = '#include <stdio.h>\nint main(void) { puts("café → ✓"); return 0; }\n';

test.describe('compiler', () => {
  for (const [what, glob, message] of [
    ['the worker script is missing', '**/runner/worker.js', /could not start/i],
    ['the compiler download fails', '**/runner/clang.wasm', /Could not download the compiler \(HTTP 404\)/],
  ] as const) {
    test(`${what}: a message, and Try again works`, async ({ page }) => {
      await notFound(page, glob);
      await page.goto('./practice/playground/');
      await run(page, HELLO);
      const out = page.locator('[data-pg-out]');
      await expect(out).toContainText(message, SLOW);
      await expect(page.locator('[data-pg-run]')).toHaveText('Run');
      await page.unroute(glob);
      await out.locator('[data-retry]').click();
      await expect(out).toContainText('café → ✓', SLOW);
    });
  }

  test('a compiler that never answers is given up on', async ({ page }) => {
    await page.clock.install();
    await page.route('**/runner/worker.js', () => { /* never answered */ });
    await page.goto('./practice/playground/');
    await run(page, HELLO);
    await expect(page.locator('[data-pg-status]')).toHaveText('Starting…');
    await page.clock.fastForward(31_000);
    await expect(page.locator('[data-pg-out]')).toContainText(/stopped responding/);
    await expect(page.locator('[data-pg-out] [data-retry]')).toBeVisible();
  });

  test('a failed Submit is not recorded as a verdict', async ({ page }) => {
    await notFound(page, '**/runner/clang.wasm');
    await page.goto('./practice/c/swap-ints/');
    const seg = page.locator('[data-seg="work"]');
    if (await seg.isVisible()) await seg.click();
    await page.locator('[data-pp-submit]').click();
    await expect(page.locator('[data-pp-res]')).toContainText('Could not run', SLOW);
    await expect(page.locator('[data-pp-res] .verdict')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('dn:practice') ?? 'null')?.data.p['c/swap-ints']?.subs.length ?? 0)).toBe(0);
    await page.unroute('**/runner/clang.wasm');
    await page.locator('[data-pp-res] [data-retry]').click();
    await expect(page.locator('[data-pp-res] .verdict')).toContainText('Wrong Answer', SLOW);
  });

  test('the compiler scripts are asked for again after a release, not kept from the first visit', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, serviceWorkers: 'allow' });
    const page = await context.newPage();
    await page.goto('./practice/playground/');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();                                                     // now the service worker is in charge
    await run(page, HELLO);
    await expect(page.locator('[data-pg-out]')).toContainText('café → ✓', SLOW);
    // stand in for an older copy left in the offline cache
    await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const req of await cache.keys()) if (req.url.endsWith('/runner/worker.js')) await cache.put(req, new Response('throw new Error("old")', { headers: { 'content-type': 'text/javascript' } }));
      }
    });
    await page.reload();
    await run(page, HELLO);
    await expect(page.locator('[data-pg-out]')).toContainText('café → ✓', SLOW);
    await context.close();
  });

  test('a part of the app that is gone offers a reload', async ({ page }) => {
    await page.goto('./practice/playground/');
    await page.route('**/_astro/runner*.js', (r) => r.abort());
    await page.locator('[data-pg-run]').click();
    const button = page.locator('[data-pg-out] [data-retry]');
    await expect(button).toHaveText('Reload page');
    await page.unroute('**/_astro/runner*.js');
    await Promise.all([page.waitForEvent('load'), button.click()]);      // the editor's script has run again by then
    await run(page, HELLO);
    await expect(page.locator('[data-pg-out]')).toContainText('café → ✓', SLOW);
  });

  test('a program that prints without end is stopped', async ({ page }) => {
    await page.goto('./practice/playground/');
    await run(page, '#include <stdio.h>\nint main(void) { for (;;) puts("again and again"); }\n');
    await expect(page.locator('[data-pg-out]')).toContainText('more than 1 MB of output', SLOW);
  });
});

test.describe('terminal', () => {
  const screen = (page: Page) => page.locator('.xterm-rows');
  const running = (page: Page) => expect(page.locator('[data-t-status]')).toHaveText('Linux is running', SLOW);
  const enter = async (page: Page, line: string) => { await page.keyboard.type(line); await page.keyboard.press('Enter'); };

  test('a failed download says so, and Try again starts Linux', async ({ page }) => {
    await notFound(page, '**/vm/bzImage.bin');
    await page.goto('./practice/terminal/');
    await page.locator('[data-t-boot]').click();
    await expect(page.locator('[data-t-error]')).toContainText('Could not download Linux (HTTP 404)');
    await page.unroute('**/vm/bzImage.bin');
    await page.locator('[data-t-boot]').click();
    await running(page);
  });

  test('a resize types nothing, and the new size reaches Linux', async ({ page }) => {
    await page.goto('./practice/terminal/');
    await page.locator('[data-t-boot]').click();
    await running(page);
    const rows = page.locator('.xterm-rows > div');
    const tall = await rows.count();
    // Linux applies a new size a moment later, much later on a busy machine: the shell waits for it, not the test for a fixed time
    const linuxHas = async (n: number) => {
      await enter(page, `until stty size 2>/dev/null | grep -q "^${n} "; do sleep 1; done; echo ro""ws=${n}`);
      await expect(screen(page)).toContainText(`rows=${n}`, SLOW);
    };
    await page.locator('.xterm').click();
    await page.keyboard.type('echo hel');
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.width - 40, height: size.height - 250 });
    await enter(page, 'lo');
    await expect(screen(page)).toContainText('hello');
    await expect(screen(page)).not.toContainText('stty');
    await expect.poll(() => rows.count()).toBeLessThan(tall);
    await linuxHas(await rows.count());
    await page.setViewportSize(size);
    await expect(rows).toHaveCount(tall);
    await linuxHas(tall);
  });

  test('queued commands wait for the running program, and Stop keeps them', async ({ page }) => {
    await page.goto('./practice/terminal/?c=cat&c=echo%20sec%22%22ond');
    await running(page);
    const wait = page.locator('[data-t-wait]');
    await expect(wait).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(screen(page)).not.toContainText('second');
    await expect(page.locator('[data-t-queue-list] li')).toHaveCount(1);
    await page.locator('[data-t-stop]').click();
    await expect(wait).toBeHidden();
    await expect(page.locator('[data-t-queue-list] li')).toHaveCount(1);
    await page.locator('[data-t-run-all]').click();
    await expect(screen(page)).toContainText('second');
  });

  test('a restarted shell is set up again', async ({ page }) => {
    await page.goto('./practice/terminal/');
    await page.locator('[data-t-boot]').click();
    await running(page);
    await page.locator('.xterm').click();
    await enter(page, 'exit');
    await expect(screen(page)).toContainText('The shell was restarted', SLOW);
    await enter(page, 'pwd');
    await expect(screen(page)).toContainText('/labs');
  });

  test('a background job ending leaves the shell as it was', async ({ page }) => {
    await page.goto('./practice/terminal/');
    await page.locator('[data-t-boot]').click();
    await running(page);
    await page.locator('.xterm').click();
    await enter(page, 'cd /tmp; export KEPT=ye""s; sleep 1 &');
    await page.waitForTimeout(2500);
    await enter(page, 'echo $KEPT in $PWD');
    await expect(screen(page)).toContainText('yes in /tmp');
    await expect(screen(page)).not.toContainText('restarted');
  });

  test('Restart while Linux is still starting ends with one working machine', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('./practice/terminal/');
    await page.locator('[data-t-boot]').click();
    await expect(page.locator('[data-t-status]')).toContainText('Starting Linux', SLOW);
    await page.locator('[data-t-restart]').click();
    await running(page);
    await page.locator('.xterm').click();
    await enter(page, 'echo al""ive');
    await expect(screen(page)).toContainText('alive');
    expect(errors).toEqual([]);
  });

  test('Linux starts without animation frames, as in a hidden tab', async ({ page }) => {
    await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
    await page.goto('./practice/terminal/');
    await page.locator('[data-t-boot]').click();
    await running(page);
  });
});

test.describe('phone keyboard', () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'the keyboard layout is for phones'));

  test('the editor keeps its room when the whole window shrinks', async ({ page }) => {
    await page.goto('./practice/c/swap-ints/');
    await page.locator('[data-seg="work"]').click();
    const editor = page.locator('.ed'), size = page.viewportSize()!;
    await page.locator('[data-ed-ta]').click();
    await page.setViewportSize({ width: size.width, height: 420 });          // what an app that resizes for the keyboard does
    await expect(page.locator('header.topbar')).toBeHidden();
    await expect(page.locator('.given')).toBeHidden();
    await expect.poll(async () => (await editor.boundingBox())!.height).toBeGreaterThan(180);
    await page.setViewportSize(size);
    await expect(page.locator('header.topbar')).toBeVisible();
  });

  test('the self-assessment buttons stay once the answer is open', async ({ page }) => {
    await page.goto('./practice/');
    const href = await page.locator('[data-pr][data-kind="question"] a, a[data-pr][data-kind="question"]').first().getAttribute('href');
    await page.goto(href!);
    const got = page.locator('[data-q-got]');
    await expect(got).toBeHidden();
    await page.locator('[data-tab="solution"]').click();
    await page.locator('[data-pp-sol-btn]').click();
    await expect(got).toBeVisible();
    await page.locator('[data-tab="desc"]').click();
    await expect(got).toBeHidden();
  });
});
