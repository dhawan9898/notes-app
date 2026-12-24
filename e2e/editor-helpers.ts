import { expect, type Page } from '@playwright/test';

/** The code in the editor, as its lines show it (the programs in these tests are short enough to be drawn whole). */
export const editorText = (page: Page) => page.locator('[data-ed-ta]').evaluate((el) => [...el.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\n'));
export const expectCode = (page: Page, code: string) => expect.poll(() => editorText(page)).toBe(code);

/** Clicks into the editor, selects everything and puts `code` in its place, as a paste or a keyboard's suggestion would. */
export async function replaceCode(page: Page, code: string) {
  await page.locator('[data-ed-ta]').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.insertText(code);
  await expectCode(page, code);
}
