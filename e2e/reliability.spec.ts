import { test, expect, type Page } from '@playwright/test';
import { expectCode, replaceCode } from './editor-helpers';

// Failures and edge cases that only a real browser shows: a page restored by Back, a part of the app that does not load,
// storage that cannot be read, typing while the compiler loads, and the keyboard.
// Playwright turns the browser's back/forward cache off; the first test needs it (see back-cache.spec.ts).
test.use({ channel: 'chromium', launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } });
test.describe.configure({ timeout: 120_000 });

const SLOW = { timeout: 60_000 };
const LESSON = './c/getting-started/c-from-zero/', OTHER = './c/getting-started/binary-hexadecimal-and-bits/';
const PROBLEM = './practice/c/popcount/', ID = 'c/popcount';
const MINE = 'int popcount(unsigned x) { return 1234; }\n';
const LATER = 'int popcount(unsigned x) { return 5678; }\n';
const env = (data: unknown) => JSON.stringify({ v: 1, data });
const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data, key);
const seed = (page: Page, items: Record<string, string>) => page.addInitScript((all) => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v);
}, items);
const openWork = async (page: Page) => { const seg = page.locator('[data-seg="work"]'); if (await seg.isVisible()) await seg.click(); };

test('a lesson restored by Back counts reading time again and is the one to continue', async ({ page }) => {
  await page.goto(LESSON);
  await page.evaluate(() => { (window as unknown as { kept: boolean }).kept = true; });
  const first = (await stored(page, 'dn:progress'))?.last?.id;
  await page.goto(OTHER);
  await page.evaluate(() => history.back()).catch(() => {});
  await page.waitForURL(/c-from-zero\/$/, { waitUntil: 'commit' });
  await expect.poll(() => page.evaluate(() => (window as unknown as { kept?: boolean }).kept), { message: 'the page came from the back/forward cache' }).toBe(true);
  await expect.poll(async () => (await stored(page, 'dn:progress')).last.href).toContain('c-from-zero');
  if (first) expect((await stored(page, 'dn:progress')).last.id).toBe(first);
  const seconds = async () => Object.values<number>((await stored(page, 'dn:progress')).days).reduce((a, b) => a + b, 0);
  const before = await seconds();
  await page.keyboard.press('Shift');
  await expect.poll(seconds, { timeout: 15_000 }).toBeGreaterThan(before);
});

test('a lesson whose Run part does not load says so and offers a reload', async ({ page }) => {
  await page.route('**/_astro/runner*.js', (r) => r.abort());
  await page.goto(LESSON);
  const failure = page.locator('.prose [data-failure]');
  await expect(failure).toContainText('Part of the app could not be loaded');
  await expect(failure.locator('[data-retry]')).toHaveText('Reload page');
});

test('safety copies that cannot be read are not shown as none', async ({ page }) => {
  await page.addInitScript(() => { indexedDB.open = () => { throw new Error('blocked'); }; });
  await page.goto('./you/');
  await expect(page.locator('[data-copies-empty]')).toContainText('Could not read the safety copies');
});

test('a backup file that cannot be read is reported, and can be chosen again', async ({ page }) => {
  await page.addInitScript(() => { File.prototype.text = () => Promise.reject(new Error('gone')); });
  await page.goto('./you/');
  const input = page.locator('[data-import-file]');
  await input.setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.locator('.toast')).toContainText('Could not read that file');
  await expect(input).toHaveValue('');
});

test('a damaged record is left out, the rest stays, and the reader is told', async ({ page }) => {
  await seed(page, { 'dn:practice': env({ p: { [ID]: { draft: MINE, draftTs: 1, subs: [] }, 'c/broken': { subs: 5 } } }) });
  await page.goto(PROBLEM);
  await expect(page.locator('.toast')).toContainText('damaged');
  await openWork(page);
  await expectCode(page, MINE);
  expect(await page.evaluate(() => localStorage.getItem('dn:practice:corrupt'))).toContain('c/broken');
});

test('the playground code is stored as soon as Run is pressed', async ({ page }) => {
  await page.goto('./practice/playground/');
  await expect(page.locator('[data-ed-ta]')).toBeVisible();
  const saved = await page.evaluate(() => {
    const input = document.querySelector<HTMLTextAreaElement>('[data-pg-stdin]')!;
    input.value = 'typed just now'; input.dispatchEvent(new Event('input'));
    document.querySelector<HTMLElement>('[data-pg-run]')!.click();
    return localStorage.getItem('dn:playground');                    // in the same task: no timer can have run
  });
  expect(saved).toContain('typed just now');
});

test('code typed while the compiler part loads is not rolled back by the submission', async ({ page }) => {
  await seed(page, { 'dn:practice': env({ p: { [ID]: { draft: MINE, draftTs: 1, subs: [] } } }) });
  let release!: () => void;
  const gate = new Promise<void>((ok) => (release = ok));
  await page.route('**/_astro/runner*.js', async (r) => { await gate; await r.continue(); });
  await page.goto(PROBLEM);
  await openWork(page);
  await expectCode(page, MINE);
  await page.locator('[data-pp-submit]').click();
  await replaceCode(page, LATER);
  await expect.poll(async () => (await stored(page, 'dn:practice')).p[ID].draft).toBe(LATER);
  release();
  await expect(page.locator('[data-pp-res] .verdict')).toContainText('Wrong Answer', SLOW);
  const rec = (await stored(page, 'dn:practice')).p[ID];
  expect(rec.subs[0].code).toBe(MINE);
  expect(rec.draft).toBe(LATER);

  // the test cases are tabs: one stop for Tab, arrows between them
  const lamps = page.locator('[data-case]');
  await lamps.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(lamps.nth(1)).toBeFocused();
  await expect(lamps.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(lamps.first()).toHaveAttribute('tabindex', '-1');
  await expect(page.locator('#pp-case')).toHaveAttribute('aria-labelledby', 'pp-case-tab-1');
});

test('the problem tabs work from the keyboard', async ({ page }) => {
  await page.goto(PROBLEM);
  const desc = page.locator('[data-tab="desc"]');
  await desc.focus();
  await page.keyboard.press('End');
  const subs = page.locator('[data-tab="subs"]');
  await expect(subs).toBeFocused();
  await expect(subs).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: /Submissions/ })).toBeVisible();
  await expect(desc).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('ArrowRight');
  await expect(desc).toBeFocused();
});

test('the code view names the problem on phones, and the editor says how to leave it', async ({ page, isMobile }) => {
  await page.goto(PROBLEM);
  await openWork(page);
  await expect(page.locator('[data-ed-ta]')).toHaveAccessibleDescription(/Esc then Tab leaves the editor/);
  if (isMobile) await expect(page.locator('.pp-name')).toBeVisible();
  else {
    await expect(page.locator('.pp-name')).toBeHidden();
    await expect(page.locator('#pp-ed-hint')).toBeVisible();
  }
  await page.goto('./practice/playground/');
  await expect(page.locator('[data-ed-ta]')).toHaveAccessibleDescription(/Esc then Tab leaves the editor/);
});

test('an emulator that cannot start says so at once', async ({ page }) => {
  await page.addInitScript(() => {
    const real = WebAssembly.instantiate;
    WebAssembly.instantiate = ((source: BufferSource | WebAssembly.Module, imports?: WebAssembly.Imports) =>
      source instanceof WebAssembly.Module ? Promise.reject(new Error('out of memory')) : real(source, imports)) as typeof WebAssembly.instantiate;
  });
  await page.goto('./practice/terminal/');
  await page.locator('[data-t-boot]').click();
  await expect(page.locator('[data-t-error]')).toContainText('could not start the emulator', SLOW);   // well before the two-minute limit
  await expect(page.locator('[data-t-boot]')).toBeEnabled();
});
