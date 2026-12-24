// The code editor, typed into for real: undo and redo, the symbol row, compile errors, keys and layout.
import { test, expect, type Page } from '@playwright/test';
import { editorText, expectCode, replaceCode } from './editor-helpers';

test.describe.configure({ timeout: 120_000 });
const SLOW = { timeout: 60_000 };
const open = async (page: Page, url = './practice/c/swap-ints/') => {
  await page.goto(url);
  const seg = page.locator('[data-seg="work"]');
  if (await seg.isVisible()) await seg.click();
  await expect(page.locator('[data-ed-ta]')).toBeVisible();
};
// An Android keyboard's Enter is applied on the next frame, as the editor does on a phone: nobody types within that frame.
const enter = async (page: Page) => { await page.keyboard.press('Enter'); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
const press = async (page: Page, key: string, times: number) => { for (let i = 0; i < times; i++) await page.keyboard.press(key); };

test('typing, Enter, Tab and pairs can all be undone and redone', async ({ page }) => {
  await open(page);
  const start = await editorText(page);
  await page.locator('[data-ed-ta]').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('ArrowRight');                       // the end of the text
  await page.keyboard.type('void g(void) {');
  await enter(page);
  await page.keyboard.type('puts("hi");');
  await enter(page);
  await page.keyboard.press('Tab');
  await page.keyboard.type('x[0');
  const typed = `${start}void g(void) {\n    puts("hi");\n        x[0]\n}`;
  await expectCode(page, typed);
  await press(page, 'Control+z', 40);
  await expectCode(page, start);                                 // no further: the code the page opened with stays
  await press(page, 'Control+y', 40);
  await expectCode(page, typed);
});

test('a closing brace goes back one level, and paired Backspace removes both', async ({ page }) => {
  await open(page, './practice/playground/');
  await replaceCode(page, '');
  await page.keyboard.type('int f(void) {');
  await enter(page);
  await page.keyboard.type('if (1) {');
  await enter(page);
  await page.keyboard.type('return 1;');
  await expectCode(page, 'int f(void) {\n    if (1) {\n        return 1;\n    }\n}');
  await replaceCode(page, '');
  await page.keyboard.type('(');
  await expectCode(page, '()');
  await page.keyboard.press('Backspace');
  await expectCode(page, '');
});

test('Tab indents a selection, Shift+Tab takes it back, and Escape then Tab leaves the editor', async ({ page }) => {
  await open(page, './practice/playground/');
  await replaceCode(page, 'a;\nb;');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Tab');
  await expectCode(page, '    a;\n    b;');
  await page.keyboard.press('Shift+Tab');
  await expectCode(page, 'a;\nb;');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-ed-ta]')).not.toBeFocused();
  await expectCode(page, 'a;\nb;');
});

test('the symbol row types into the editor and keeps it focused', async ({ page, isMobile }) => {
  await open(page, './practice/playground/');
  const row = page.locator('.symbols');
  if (!isMobile) return expect(row).toBeHidden();
  await replaceCode(page, '');
  const tap = (s: string) => row.locator(`[data-sym="${s.replace('"', '\\"')}"]`).tap();
  await tap('{');
  await expectCode(page, '{}');
  await tap('}');                                                // types over the one that was put in
  await expectCode(page, '{}');
  await tap(';'); await tap('->'); await tap('"'); await tap('Tab'); await tap('(');
  await expectCode(page, '{};->"    ()');
  await expect(page.locator('[data-ed-ta]')).toBeFocused();
  await page.keyboard.type('x');
  await expectCode(page, '{};->"    (x)');
});

test('a compile error marks its line, and Go to line puts the caret there', async ({ page }) => {
  await open(page);
  const code = `void swap_ints(int *a, int *b) {\n${'    // .\n'.repeat(40)}    int t = *a\n}`;
  await replaceCode(page, code);
  await page.keyboard.press('Control+Home');
  await page.locator('[data-pp-run]').click();
  const go = page.locator('[data-pp-goto]');
  await expect(go).toHaveText('Go to line 42', SLOW);
  await go.click();
  const marked = page.locator('.cm-line.ed-mark-bad');
  await expect(marked).toHaveText('    int t = *a');
  await expect(marked).toBeInViewport();
  const heights = await page.evaluate(() => ['.ed', '.cm-editor'].map((s) => document.querySelector(s)!.getBoundingClientRect().height));
  expect(heights[1]).toBeLessThanOrEqual(heights[0] + 1);        // the editor scrolls inside its box, not past it
  await expect(page.locator('[data-ed-ta]')).toBeFocused();
  await page.keyboard.type(';');
  await expect(marked).toHaveCount(0);
  expect((await editorText(page)).split('\n')[41]).toContain(';');
});

test('Your output can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await replaceCode(page, '#include <stdio.h>\nvoid swap_ints(int *a, int *b) {\n    puts("seen");\n    int t = *a; *a = *b; *b = t;\n}');
  await page.locator('[data-pp-run]').click();
  await page.locator('[data-pp-copy]').click(SLOW);
  await expect(page.locator('[data-pp-copy]')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('seen');
});

test('keys run and save; a long line scrolls inside the editor; the text is readable', async ({ page, isMobile }) => {
  await open(page);
  await replaceCode(page, `void swap_ints(int *a, int *b) { /* ${'long '.repeat(80)}*/ }`);
  await page.keyboard.press('Control+s');
  await expect(page.locator('[data-pp-saved]')).toHaveText('Saved');
  const widths = await page.evaluate(() => { const s = document.querySelector('.cm-scroller')!; return { inner: s.scrollWidth - s.clientWidth, page: document.documentElement.scrollWidth - innerWidth }; });
  expect(widths.inner).toBeGreaterThan(100);
  expect(widths.page).toBeLessThanOrEqual(0);
  if (isMobile) expect(await page.locator('[data-ed-ta]').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
  await page.locator('[data-ed-ta]').click();
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('[data-pp-res] .verdict')).toContainText('Wrong Answer', SLOW);
});
