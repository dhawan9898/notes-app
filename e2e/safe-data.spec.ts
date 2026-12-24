import { test, expect, type Page } from '@playwright/test';

// Saved work must never be lost without a way back: overwrites, backups, safety copies and unreadable data.
const env = (data: unknown, v = 1) => JSON.stringify({ v, data });
const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data, key);
/** Writes localStorage before the app's scripts run, once per tab (a reload keeps what the page saved). */
const seed = (page: Page, items: Record<string, string>) => page.addInitScript((all) => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v);
}, items);
const PROBLEM = 'practice/c/popcount/', ID = 'c/popcount';
const MINE = 'int popcount(unsigned x) { return 1234; }\n';
const OLD = 'int popcount(unsigned x) { return 1; }\n';
const sub = (code: string) => ({ ts: 1_000_000, verdict: 'Wrong Answer', passed: 0, total: 4, ms: 1, code });
const openWork = async (page: Page) => { const seg = page.locator('[data-seg="work"]'); if (await seg.isVisible()) await seg.click(); };
const backup = (parts: Record<string, unknown>) => ({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'deepnotes-backup', v: 1, exported: '2026-01-01T00:00:00Z', ...parts })) });

test('loading the last submission can be undone', async ({ page }) => {
  await seed(page, { 'dn:practice': env({ p: { [ID]: { draft: MINE, draftTs: 2_000_000, subs: [sub(OLD)] } } }) });
  await page.goto(`./${PROBLEM}`);
  await openWork(page);
  const editor = page.locator('[data-ed-ta]');
  await expect(editor).toHaveValue(MINE);
  await page.locator('[data-pp-last]').click();
  await expect(editor).toHaveValue(OLD);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(editor).toHaveValue(MINE);
  expect((await stored(page, 'dn:practice')).p[ID].draft).toBe(MINE);
});

test('a replaced draft can be restored after a reload', async ({ page }) => {
  await seed(page, { 'dn:practice': env({ p: { [ID]: { draft: MINE, draftTs: 2_000_000, subs: [sub(OLD)] } } }) });
  await page.goto(`./${PROBLEM}`);
  await openWork(page);
  await page.locator('[data-pp-reset]').click();
  await page.locator('[data-pp-reset]').click();
  await page.reload();
  const desc = page.locator('[data-seg="desc"]'); if (await desc.isVisible()) await desc.click();
  await page.locator('[data-tab="subs"]').click();
  await page.locator('[data-pp-kept] summary').click();
  await page.locator('[data-pp-kept] button').first().click();
  await expect(page.locator('[data-ed-ta]')).toHaveValue(MINE);
});

test('a playground example can be undone', async ({ page }) => {
  await seed(page, { 'dn:playground': env({ code: MINE, stdin: 'in', example: 0 }) });
  await page.goto('./practice/playground/');
  const editor = page.locator('[data-ed-ta]');
  await expect(editor).toHaveValue(MINE);
  await page.locator('[data-ex="1"]').click();
  await expect(editor).not.toHaveValue(MINE);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(editor).toHaveValue(MINE);
  await page.locator('[data-ex="1"]').click();
  await page.reload();
  await page.locator('[data-pg-kept] summary').click();
  await page.locator('[data-pg-kept] button').first().click();
  await expect(editor).toHaveValue(MINE);
  await expect(page.locator('[data-pg-stdin]')).toHaveValue('in');
});

test('importing an older backup keeps newer progress, and can be undone', async ({ page }) => {
  await seed(page, { 'dn:progress': env({ done: { a: 1, b: 2, c: 3 }, scroll: {}, days: {} }) });
  await page.goto('./you/');
  await page.locator('[data-import-file]').setInputFiles(backup({ progress: { done: { a: 1, d: 4 }, scroll: {}, days: {} } }));
  await expect(page.locator('[data-import-summary]')).toBeVisible();
  expect(Object.keys((await stored(page, 'dn:progress')).done), 'nothing changes before confirming').toEqual(['a', 'b', 'c']);
  await page.locator('[data-import-mode="merge"]').click();
  await expect.poll(async () => Object.keys((await stored(page, 'dn:progress')).done).sort()).toEqual(['a', 'b', 'c', 'd']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => Object.keys((await stored(page, 'dn:progress')).done).sort()).toEqual(['a', 'b', 'c']);
});

test('replacing everything keeps a safety copy that can be restored', async ({ page }) => {
  await seed(page, { 'dn:progress': env({ done: { a: 1, b: 2, c: 3 }, scroll: {}, days: {} }) });
  await page.goto('./you/');
  await page.locator('[data-import-file]').setInputFiles(backup({ progress: { done: { z: 9 }, scroll: {}, days: {} } }));
  await page.locator('[data-import-mode="replace"]').click();
  await expect.poll(async () => Object.keys((await stored(page, 'dn:progress')).done)).toEqual(['z']);
  await page.reload();
  page.on('dialog', (d) => d.accept());
  await page.locator('[data-copies] li', { hasText: 'Before an import' }).getByRole('button', { name: 'Restore' }).click();
  await expect.poll(async () => Object.keys((await stored(page, 'dn:progress')).done).sort()).toEqual(['a', 'b', 'c']);
});

test('erase clears playground code too, and can be undone', async ({ page }) => {
  await seed(page, { 'dn:progress': env({ done: { a: 1 }, scroll: {}, days: {} }), 'dn:playground': env({ code: MINE, stdin: '', example: 0 }) });
  await page.goto('./you/');
  page.on('dialog', (d) => d.accept());
  await page.locator('[data-reset]').click();
  await expect.poll(async () => (await stored(page, 'dn:playground')).code).toBe('');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await stored(page, 'dn:playground')).code).toBe(MINE);
});

test('the exported file holds progress, practice and playground code, and imports into an empty browser', async ({ page, browser, baseURL }) => {
  await seed(page, { 'dn:playground': env({ code: MINE, stdin: '', example: 0 }), 'dn:practice': env({ p: { [ID]: { draft: MINE, subs: [] } } }) });
  await page.goto('./you/');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-export]').click()]);
  const file = await download.path();
  const other = await (await browser.newContext({ baseURL, serviceWorkers: 'block' })).newPage();
  await other.goto('./you/');
  await other.locator('[data-import-file]').setInputFiles(file);
  await other.locator('[data-import-mode="merge"]').click();
  await expect.poll(async () => (await stored(other, 'dn:playground'))?.code).toBe(MINE);
  expect((await stored(other, 'dn:practice')).p[ID].draft).toBe(MINE);
  await other.context().close();
});

test('"Continue reading" from a backup made on another device opens the lesson', async ({ page }) => {
  await page.goto('./c/');
  const id = await page.locator('[data-item]').first().getAttribute('data-item');
  // the Android app stores paths without the site folder and with index.html
  await page.evaluate((v) => localStorage.setItem('dn:progress', v), env({ done: {}, scroll: {}, days: {}, last: { id, title: 'x', href: '/somewhere/else/index.html', track: 'c', ts: 1 } }));
  await page.goto('./');
  const link = page.locator('[data-continue="all"]').first();
  await expect(link).toHaveAttribute('href', /getting-started/);
  const response = await page.request.get((await link.getAttribute('href'))!);
  expect(response.status()).toBe(200);
});

test('a crafted backup cannot run script', async ({ page }) => {
  await page.goto('./you/');
  const evil = '<img src=x onerror="window.__pwned=1">';
  await page.locator('[data-import-file]').setInputFiles(backup({
    progress: { done: {}, scroll: {}, days: {}, last: { id: 'nope', title: evil, href: 'javascript:window.__pwned=1', track: 'c', ts: 1 } },
    practice: { p: { [ID]: { subs: [{ ts: 1, verdict: evil, passed: evil, total: evil, ms: evil, code: evil }] } } },
  }));
  await page.locator('[data-import-mode="replace"]').click();
  await page.goto(`./${PROBLEM}`);
  await page.locator('[data-tab="subs"]').click();
  await expect(page.locator('[data-pp-subs] li')).toHaveCount(1);
  await page.goto('./');
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  expect(await page.locator('a[href^="javascript:"]').count()).toBe(0);
});

test('a full storage is reported, not called saved', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.goto('./you/');
  await page.locator('[data-import-file]').setInputFiles(backup({ progress: { done: { a: 1 }, scroll: {}, days: {} } }));
  await page.locator('[data-import-mode="merge"]').click();
  await expect(page.locator('.toast')).toContainText(/could not|not saved|not be saved/i);
  await expect(page.locator('.toast')).not.toContainText(/imported|merged/i);
});

test('data written by a newer version is never overwritten', async ({ page }) => {
  const newer = env({ done: { a: 1 }, scroll: {}, days: {}, extra: true }, 99);
  await seed(page, { 'dn:progress': newer });
  await page.goto('./c/');
  await page.locator('[data-toggle]').first().click();
  await page.goto('./you/');
  expect(await page.evaluate(() => localStorage.getItem('dn:progress'))).toBe(newer);
  await expect(page.locator('[data-storage-note]')).toContainText(/newer version/i);
});

test('unreadable data is kept whole and can be downloaded', async ({ page }) => {
  const broken = '{"v":1,"data":' + 'x'.repeat(300_000);
  await seed(page, { 'dn:practice': broken });
  await page.goto(`./${PROBLEM}`);
  await openWork(page);
  await page.locator('[data-ed-ta]').fill('int a;\n');
  await page.goto('./you/');
  expect(await page.evaluate(() => localStorage.getItem('dn:practice:corrupt')?.length)).toBe(broken.length);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-rescue-download]').click()]);
  expect(await download.path()).toBeTruthy();
});

test('reading position is offered again, and survives a visit that does not scroll', async ({ page }) => {
  await page.goto('./c/getting-started/c-from-zero/');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.4));
  await page.waitForTimeout(900);
  for (let visit = 0; visit < 2; visit++) {      // the second time shows that the first did not reset the position
    await page.goto('./learn/');
    await page.goto('./c/getting-started/c-from-zero/');
    await expect(page.locator('.toast')).toContainText(/Resume at \d+%/);
    await page.waitForTimeout(900);
  }
});

test('"Review again" is remembered', async ({ page }) => {
  await page.goto('./practice/');
  const row = page.locator('[data-pr][data-kind="question"]').first();
  const id = await row.getAttribute('data-id');
  await row.locator('a').first().click();
  await openWork(page);
  await page.locator('[data-q-review]').click();
  await page.goto('./practice/');
  await expect(page.locator(`[data-pr][data-id="${id}"] [data-status], [data-pr][data-id="${id}"][data-status]`).first()).toHaveAttribute('data-state', 'review');
});

test('a draft saved in another tab is kept, not written over', async ({ page }) => {
  await page.goto(`./${PROBLEM}`);
  const other = await page.context().newPage();
  await other.goto(`./${PROBLEM}`);
  await openWork(page); await openWork(other);
  await other.locator('[data-ed-ta]').fill(OLD);
  await expect.poll(async () => (await stored(other, 'dn:practice'))?.p[ID].draft).toBe(OLD);
  await page.locator('[data-ed-ta]').fill(MINE);
  await expect.poll(async () => (await stored(page, 'dn:practice')).p[ID].draft).toBe(MINE);
  expect((await stored(page, 'dn:practice')).p[ID].kept[0].text).toBe(OLD);
});
