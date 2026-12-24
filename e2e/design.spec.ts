// The design system in a real browser: looks and contrast, touch targets, the search sheet, sheets and Back, the bars, page transitions
// and reduced motion.
import { test, expect, type Page } from '@playwright/test';

const DIAGRAM = './c/toolchain-and-foundations/compilation-pipeline-and-elf/';
const LESSON = './c/getting-started/c-from-zero/';
const back = (page: Page) => page.evaluate(() => (window as unknown as { dnBack: () => boolean }).dnBack());
const settings = (page: Page, s: Record<string, string>) => page.addInitScript((v) => {
  if (!localStorage.getItem('dn:settings')) localStorage.setItem('dn:settings', JSON.stringify({ v: 3, data: { theme: 'system', text: 'm', motion: 'system', glass: 'glass', goal: null, ...v } }));
}, s);

test('a look is applied at once, kept on other pages, and set before the first paint', async ({ page }) => {
  await page.goto('./you/');
  await expect(page.locator('html')).toHaveAttribute('data-look', 'petrol');
  await expect(page.locator('[data-set="look"][data-value="petrol"]')).toHaveAttribute('aria-pressed', 'true');
  const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor + getComputedStyle(document.body).fontFamily);
  await page.locator('[data-set="look"][data-value="bench"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'bench');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor + getComputedStyle(document.body).fontFamily)).not.toBe(before);
  await page.addInitScript(() => document.addEventListener('readystatechange', () => { (window as unknown as { first?: string }).first ??= document.documentElement.dataset.look; }));
  await page.goto('./learn/');
  expect(await page.evaluate(() => (window as unknown as { first?: string }).first)).toBe('bench');
});

// Glass has no single background, so this measures the picture itself: what is drawn behind each piece of text, against the text's color.
// 4.5 for text, 3 for large text (WCAG AA). The darkest and lightest 2 % behind it are left out: single pixels of what lies under the glass.
async function unreadable(page: Page) {
  const texts = await page.evaluate(() => {
    const out: { x: number; y: number; w: number; h: number; c: string; big: boolean; t: string }[] = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const docks = Array.from(document.querySelectorAll<HTMLElement>('.dock, .topbar, .toolbar, .alpha')), open = document.querySelector('dialog[open]');
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const e = n.parentElement!; if (!n.textContent!.trim() || e.closest('.sr-only, .skip, option, script, style, [hidden], .cm-editor, .xterm') || (open && !open.contains(e))) continue;
      const within = open?.getBoundingClientRect();
      const s = getComputedStyle(e); if (!e.checkVisibility({ visibilityProperty: true })) continue;
      let o = 1; for (let p: HTMLElement | null = e; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); if (o < 0.99) continue;     // arriving, or switched off
      const r = document.createRange(); r.selectNodeContents(n); const b = r.getClientRects()[0]; if (!b || b.width < 4 || b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > (within?.bottom ?? innerHeight)) continue;
      if (!e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)) && !document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.contains(e)) continue;     // covered
      if (docks.some((d) => !d.contains(e) && d.getBoundingClientRect().top - 60 < b.bottom && d.getBoundingClientRect().bottom + 24 > b.top)) continue;                     // fading out under a bar
      const px = parseFloat(s.fontSize); out.push({ x: b.left, y: b.top, w: b.width, h: b.height, c: s.color, big: px >= 24 || (px >= 18.6 && Number(s.fontWeight) >= 600), t: n.textContent!.trim().slice(0, 24) });
    }
    return out;
  });
  const style = await page.addStyleTag({ content: '*, *::before, *::after { color: transparent !important; caret-color: transparent !important; text-decoration-color: transparent !important; transition: none !important; } :is(body, dialog) :is(svg, .check::before, .state, .thumb.none) { opacity: 0 !important; }' });
  const shot = (await page.screenshot({ scale: 'css' })).toString('base64');
  await style.evaluate((e) => (e as HTMLElement).remove());
  return page.evaluate(async ({ texts, shot }) => {
    const img = new Image(); img.src = `data:image/png;base64,${shot}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0);
    const p = document.createElement('canvas').getContext('2d')!; const lum = (r: number, gr: number, b: number) => { const f = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(gr) + 0.0722 * f(b); };
    return texts.flatMap((t) => {
      p.clearRect(0, 0, 1, 1); p.fillStyle = t.c; p.fillRect(0, 0, 1, 1); const [r, gr, b, a] = p.getImageData(0, 0, 1, 1).data; if (a < 250) return [];
      const d = g.getImageData(Math.floor(t.x), Math.floor(t.y), Math.max(1, Math.round(t.w)), Math.max(1, Math.round(t.h))).data, l: number[] = []; for (let i = 0; i < d.length; i += 4) l.push(lum(d[i], d[i + 1], d[i + 2])); l.sort((x, y) => x - y);
      const own = lum(r, gr, b), worst = Math.min(...[l[Math.floor(l.length * 0.02)], l[Math.floor(l.length * 0.98)]].map((v) => (Math.max(v, own) + 0.05) / (Math.min(v, own) + 0.05)));
      return worst < (t.big ? 3 : 4.5) ? [`"${t.t}" ${worst.toFixed(2)}`] : [];
    });
  }, { texts, shot });
}

for (const look of ['petrol', 'bench', 'blackout']) for (const theme of ['light', 'dark']) {
  test(`text on glass is readable: ${look}, ${theme}`, async ({ page }) => {
    test.slow();                                                              // some thirty screenshots
    await settings(page, { look, theme, motion: 'reduce' });
    const found: string[] = [];
    for (const path of ['./', './c/', './linux/', './networking/', LESSON, './practice/', './practice/labs/', './practice/c/popcount/', './you/', './glossary/']) {
      await page.goto(path);
      const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      for (const y of [0, 420, end].filter((v, i, all) => v <= end && all.indexOf(v) === i)) {
        await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(60);
        found.push(...(await unreadable(page)).map((f) => `${path} at ${y}: ${f}`));
      }
    }
    await page.goto('./learn/'); await page.keyboard.press('/'); await page.locator('[data-search-sheet] [data-search-input]').fill('pointer'); await page.locator('.result').first().waitFor();
    found.push(...(await unreadable(page)).map((f) => `search sheet: ${f}`));
    expect([...new Set(found)]).toEqual([]);
  });
}

test('everything that can be tapped is at least 44 px high on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only');
  await settings(page, { motion: 'reduce' });                               // surfaces are a little smaller while they arrive
  const small: string[] = [];
  for (const path of ['./', './learn/', './c/', LESSON, './practice/', './practice/labs/', './practice/playground/', './practice/c/popcount/', './you/', './search/', './glossary/', './start/']) {
    await page.goto(path);
    await page.waitForTimeout(300);
    small.push(...await page.evaluate((p) => Array.from(document.querySelectorAll<HTMLElement>('button, summary, input:not([type=radio]):not([type=file]), select, .btn, .seg a, .dock a, .icon-btn, .chip, .row-main, .continue, .card[href], .result')).flatMap((el) => {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return [];
      const after = getComputedStyle(el, '::after'), hit = after.content !== 'none' && after.position === 'absolute' ? parseFloat(after.height) || 0 : 0;
      return Math.max(r.height, hit) >= 43.5 ? [] : [`${p} ${el.tagName}.${el.className} ${el.textContent!.trim().slice(0, 20)}: ${r.height.toFixed(1)}`];
    }), path));
  }
  expect([...new Set(small)]).toEqual([]);
});

test('search opens as a sheet on any page, finds a lesson, and Escape or Back closes it', async ({ page }) => {
  await page.goto('./learn/');
  const url = page.url(), sheet = page.locator('[data-search-sheet]');
  await page.locator('[data-search-open]').first().click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-search-input]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.keyboard.press('/');
  await expect(sheet).toBeVisible();
  expect(await back(page)).toBe(true);
  await expect(sheet).toBeHidden();
  expect(await back(page), 'nothing left to close').toBe(false);
  expect(page.url()).toBe(url);
  await page.keyboard.press('Control+k');
  await sheet.locator('[data-search-input]').fill('pointers');
  await sheet.locator('.result').first().click();
  await expect(page).not.toHaveURL(url);
  await expect(page.locator('h1').first()).toBeVisible();
});

test('a search index that does not load is not shown as "nothing found"', async ({ page }) => {
  await page.route('**/search-index.json', (r) => r.abort());
  await page.goto('./search/');
  await page.locator('[data-search-input]').fill('pointer');
  await expect(page.locator('[data-search-fail]')).toBeVisible();
  await expect(page.locator('[data-search-hint]')).toBeHidden();
  await page.unroute('**/search-index.json');
  await page.locator('[data-search-retry]').click();
  await expect(page.locator('.result').first()).toBeVisible();
  await expect(page.locator('[data-search-fail]')).toBeHidden();
});

test.describe('reading on a phone', () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'phone only'));

  test('one bar holds contents, complete, previous and next; Back closes the contents and stays on the lesson', async ({ page }) => {
    await page.goto(LESSON);
    const url = page.url(), sheet = page.locator('[data-contents]');
    await expect(page.locator('.dock')).toHaveCount(1);
    await page.locator('[data-open-contents]').tap();
    await expect(sheet).toBeVisible();
    expect(await back(page)).toBe(true);
    await expect(sheet).toBeHidden();
    expect(page.url()).toBe(url);
    const done = page.locator('.read-done');
    await done.tap();
    await expect(done).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.readdock a').last().tap();
    await expect(page).not.toHaveURL(url);
  });

  test('the bar names the section being read', async ({ page }) => {
    await page.goto(LESSON);
    const heading = page.locator('.prose h2').nth(2);
    await heading.evaluate((h) => scrollTo(0, h.getBoundingClientRect().top + scrollY - 80));
    await expect(page.locator('[data-read-now]')).toHaveText((await heading.evaluate((h) => h.firstChild!.textContent))!);
  });

  test('a sheet can be dragged down; a short drag springs back', async ({ page }) => {
    await page.goto(LESSON);
    await page.locator('[data-open-contents]').tap();
    const sheet = page.locator('[data-contents]'), head = sheet.locator('.sheet-head');
    await sheet.evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished)));      // its spring passes the resting place before it settles
    const drag = async (by: number, steps: number) => {
      const b = (await head.boundingBox())!;
      await page.mouse.move(b.x + 40, b.y + 30); await page.mouse.down();
      for (let i = 1; i <= steps; i++) { await page.mouse.move(b.x + 40, b.y + 30 + (by * i) / steps); await page.waitForTimeout(20); }
      await page.mouse.up();
    };
    const rest = (await head.boundingBox())!.y;
    await drag(20, 4);
    await expect(sheet).toBeVisible();
    await expect.poll(async () => Math.round((await head.boundingBox())!.y)).toBe(Math.round(rest));
    await drag(220, 6);
    await expect(sheet).toBeHidden();
  });

  test('the top bar leaves while scrolling down and returns on the way up', async ({ page }) => {
    await page.goto(LESSON);
    const top = () => page.locator('.topbar').evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
    await page.mouse.wheel(0, 900);
    await expect.poll(top).toBeLessThanOrEqual(0);
    await page.mouse.wheel(0, -200);
    await expect.poll(top).toBeGreaterThan(40);
  });
});

test.describe('page transitions', () => {
  const record = (page: Page) => page.addInitScript(() => addEventListener('pagereveal', (e) => {
    const vt = (e as unknown as { viewTransition?: { types: Set<string>; ready: Promise<unknown> } }).viewTransition, w = window as unknown as { vt: { types: string[]; ran: boolean } };
    w.vt = { get types() { return vt ? [...vt.types] : []; }, ran: false };    // read later: the page adds its types in its own listener
    vt?.ready.then(() => { w.vt.ran = true; }, () => {});
  }));
  const seen = (page: Page) => page.evaluate(() => (window as unknown as { vt: { types: string[]; ran: boolean } }).vt);
  const types = async (page: Page) => (await seen(page))?.types.sort();

  test('tabs slide sideways, pages open inward, and a tapped lesson grows into its header', async ({ page, isMobile }) => {
    await record(page);
    await page.goto('./learn/');
    const nav = page.locator(isMobile ? '.tabbar' : '.topnav');
    await nav.getByRole('link', { name: 'Practice' }).click();
    await page.waitForURL(/practice\/$/);
    await expect.poll(() => types(page)).toEqual(['next']);
    await nav.getByRole('link', { name: 'Learn' }).click();
    await page.waitForURL(/learn\/$/);
    await expect.poll(() => types(page)).toEqual(['prev']);
    await page.locator('.track-card').first().click();
    await page.waitForURL(/\/c\/$/);
    await expect.poll(() => types(page)).toEqual(['in', 'morph']);
    await page.locator('.row-main').first().click();
    await page.waitForURL(/c-from-zero/);
    await expect.poll(() => types(page)).toEqual(['in', 'morph']);
    await expect.poll(async () => (await seen(page))?.ran, 'the transition really ran').toBe(true);
    await page.goBack();
    await page.waitForURL(/\/c\/$/);
    await expect.poll(() => types(page)).toEqual(['out']);
    expect(await page.locator('[style*="view-transition-name"]').count()).toBe(0);
  });

  test('"Reduce motion" in the settings stops page transitions and scripted scrolling', async ({ page }) => {
    await settings(page, { motion: 'reduce' });
    await record(page);
    await page.addInitScript(() => {
      const w = window as unknown as { how: unknown[] }; w.how = [];
      const scroll = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (o) { w.how.push((o as ScrollIntoViewOptions)?.behavior); scroll.call(this, o); };
    });
    await page.goto('./learn/');
    await page.goto('./start/');
    expect((await seen(page))?.ran ?? false).toBe(false);
    await page.locator('[data-start-area]').first().check({ force: true });
    await page.locator('[data-start-level]').first().check({ force: true });
    const how = await page.evaluate(() => (window as unknown as { how: unknown[] }).how);
    expect(how.length).toBeGreaterThan(0);
    expect(new Set(how)).toEqual(new Set(['auto']));
  });
});

test('the glossary can be filtered', async ({ page }) => {
  await page.goto('./glossary/');
  const shown = page.locator('.gl-item:visible'), all = await shown.count();
  await page.locator('[data-filter-q]').fill('subnet');
  await expect.poll(() => shown.count()).toBeLessThan(all / 4);
  await expect(shown.first()).toContainText(/subnet/i);
  await page.locator('[data-filter-q]').fill('zzzzqq');
  await expect(page.locator('[data-filter-empty]')).toBeVisible();
});

test('Home shows the week, what to review and where to continue', async ({ page }) => {
  await page.addInitScript(() => {
    const d = new Date(), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem('dn:progress', JSON.stringify({ v: 1, data: { done: {}, scroll: { 'c/00-getting-started/01-c-from-zero': 0.5 }, days: { [key]: 600 }, last: { id: 'c/00-getting-started/01-c-from-zero', title: 'x', href: '/x', track: 'c', ts: 1 } } }));
    localStorage.setItem('dn:practice', JSON.stringify({ v: 1, data: { p: { 'c/swap-ints': { subs: [], review: 1 } } } }));
  });
  await page.goto('./');
  await expect(page.locator('[data-stat="today-min"]')).toHaveText('10');
  await expect(page.locator('[data-week] li')).toHaveCount(7);
  await expect(page.locator('[data-week] li').last()).toHaveAttribute('aria-label', /: 10 min$/);
  await expect(page.locator('[data-due] a.row')).toHaveCount(1);
  const card = page.locator('.hero-card');
  await expect(card).toHaveAttribute('data-tint', 'c');
  await expect(card).toContainText('50% read');
  await card.click();
  await expect(page).toHaveURL(/c-from-zero/);
});

test('labels and buttons on a colored header are readable', async ({ page }) => {
  for (const look of ['petrol', 'bench', 'blackout']) {
    for (const path of ['./c/', './practice/labs/', DIAGRAM]) {
      await page.goto(path);
      if (path.includes('labs')) await page.locator('.row-main').first().click();
      const same = await page.evaluate((l) => {
        document.documentElement.dataset.look = l;
        return Array.from(document.querySelectorAll<HTMLElement>('.band .continue, .band .badge, .band a')).filter((e) => { const c = getComputedStyle(e); return c.color === c.backgroundColor || (c.backgroundColor === 'rgba(0, 0, 0, 0)' && c.color === getComputedStyle(e.closest('.band')!).backgroundColor); }).map((e) => e.className + e.textContent);
      }, look);
      expect(same, `${look} ${page.url()}`).toEqual([]);
      const own = page.locator('.band .badge.kind-lab, .band code').first();      // elements with colors of their own elsewhere
      if (await own.count()) expect(await own.evaluate((e) => getComputedStyle(e).color === getComputedStyle(e.closest('.band')!).color)).toBe(true);
    }
  }
});

test('in the Android app the search button opens the sheet too', async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { Capacitor: object }).Capacitor = { isNativePlatform: () => true }; });
  await page.goto('./learn/index.html');
  await page.locator('[data-search-open]').first().click();
  await expect(page.locator('[data-search-sheet]')).toBeVisible();
  await page.waitForTimeout(300);
  expect(page.url()).toMatch(/learn\/index\.html$/);
});

test('a result on the page itself closes the sheet and shows the entry, also when a filter hid it', async ({ page }) => {
  await page.goto('./glossary/');
  await page.locator('[data-filter-q]').fill('subnet');
  await page.locator('[data-search-open]').first().click();
  const sheet = page.locator('[data-search-sheet]');
  await sheet.locator('[data-search-input]').fill('avl tree');
  await sheet.locator('.result[href*="glossary"]').first().click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#avl-tree')).toBeInViewport();
});

test('selecting text in the search box with the mouse does not close the sheet', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a mouse');
  await page.goto('./learn/');
  await page.keyboard.press('/');
  const sheet = page.locator('[data-search-sheet]'), input = sheet.locator('[data-search-input]');
  await input.fill('pointer');
  const b = (await input.boundingBox())!, d = (await sheet.boundingBox())!;
  await page.mouse.move(b.x + 60, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(d.x - 40, b.y + b.height / 2, { steps: 4 }); await page.mouse.up();
  await expect(sheet).toBeVisible();
  await page.mouse.click(d.x - 40, b.y);
  await expect(sheet).toBeHidden();
});

test('a key the code editor uses does not also open search', async ({ page, isMobile }) => {
  test.skip(isMobile, 'needs a keyboard');
  await page.goto('./practice/playground/');
  await page.locator('.cm-content').click();
  const lines = await page.locator('.cm-line').count();
  await page.keyboard.press('Control+Shift+K');
  await expect(page.locator('.cm-line')).toHaveCount(lines - 1);
  await expect(page.locator('[data-search-sheet]')).toBeHidden();
});

test('a wide diagram keeps a readable size and scrolls in its box', async ({ page }) => {
  await page.goto(DIAGRAM);
  const svg = page.locator('.diagram svg').first();
  await expect(svg).toBeVisible({ timeout: 15000 });
  const m = await svg.evaluate((e) => ({ shown: e.getBoundingClientRect().width, natural: (e as SVGSVGElement).viewBox.baseVal.width, box: e.parentElement!.clientWidth, page: document.documentElement.scrollWidth - innerWidth }));
  expect(m.shown).toBeGreaterThanOrEqual(m.natural * 0.79);
  expect(m.page).toBeLessThanOrEqual(0);
  if (m.shown > m.box) await expect(page.locator('.diagram').first()).toHaveAttribute('tabindex', '0');
});

test.describe('drawn under the system bars, as in the Android app', () => {
  // the browser has no insets, so the test sets the variables that hold them
const at = async (page: Page, path: string, insets: Record<'t' | 'r' | 'b' | 'l', number>) => {
    await page.goto(path);
    await page.evaluate((x) => { for (const [k, px] of Object.entries(x)) document.documentElement.style.setProperty(`--safe-${k}`, `${px}px`); }, insets);
  };
  const box = async (page: Page, s: string) => (await page.locator(s).first().boundingBox())!;

  test('upright: bars and controls keep clear, and text does not run under the clock', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone only');
    const insets = { t: 40, r: 0, b: 48, l: 0 };
    const { height } = page.viewportSize()!;
    for (const path of ['./learn/', LESSON, './practice/c/popcount/']) {
      await at(page, path, insets);
      const top = path.includes('popcount') ? '.pp-bar' : '.topbar [data-search-open]';
      expect((await box(page, top)).y, path).toBeGreaterThanOrEqual(40);
      if (!path.includes('popcount')) { const d = await box(page, '.dock'); expect(d.y + d.height, path).toBeLessThanOrEqual(height - 48); }
    }
    await at(page, LESSON, insets);
    await page.mouse.wheel(0, 900);
    await expect(page.locator('html')).toHaveAttribute('data-bar', 'hidden');
    await expect.poll(async () => { const b = await box(page, '.topbar'); return Math.round(b.y + b.height); }, 'the strip behind the status bar stays').toBe(40);
  });

  test('on its side: nothing sits under the cutout or the navigation buttons, and nothing scrolls sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone only');
    await page.setViewportSize({ width: 839, height: 412 });
    const insets = { t: 24, r: 48, b: 0, l: 40 };
    for (const path of ['./', './learn/', './c/', LESSON, './practice/', './practice/c/popcount/', './practice/playground/', './you/']) {
      await at(page, path, insets);
      const out = await page.evaluate(() => {
        const bad = Array.from(document.querySelectorAll<HTMLElement>('main a, main button, main h1, main p, main input, .topbar a, .topbar button, .dock a, .dock button')).filter((e) => {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') return false;
          for (let p = e.parentElement; p; p = p.parentElement) if (p !== document.body && p !== document.documentElement && /auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) return false;   // a row that scrolls
          return r.left < 40 || r.right > innerWidth - 48;
        }).map((e) => `${e.tagName}.${e.className} ${e.textContent!.trim().slice(0, 20)}`);
        return { bad: bad.slice(0, 5), wide: document.documentElement.scrollWidth - innerWidth };
      });
      expect(out, path).toEqual({ bad: [], wide: 0 });
      const band = page.locator('.band');
      if (await band.count()) { const b = (await band.boundingBox())!; expect([b.x, b.width]).toEqual([0, 839]); }
    }
  });
});

test.describe('liquid glass', () => {
  test('the bottom bar bends what passes behind it, and "Solid" turns all glass off', async ({ page, isMobile }) => {
    await page.goto('./you/');
    const dock = page.locator('.dock'), alpha = () => page.locator('.card').first().evaluate((e) => { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data[3]; });
    await expect.poll(alpha).toBeLessThan(200);
    if (isMobile) await expect.poll(() => dock.evaluate((e) => getComputedStyle(e).backdropFilter)).toContain('url(');
    await page.locator('[data-set="glass"][data-value="solid"]').click();
    await expect.poll(alpha).toBe(255);
    if (isMobile) await expect.poll(() => dock.evaluate((e) => getComputedStyle(e).backdropFilter)).toBe('none');
    expect(await page.evaluate(() => getComputedStyle(document.body, '::before').display)).toBe('none');
  });

  test('floating glass blurs the text that passes under it, also after a page change', async ({ page, isMobile }) => {
    // the average step (x1000) between neighboring pixels at the top left of the emptied, unfilled bar. At the bottom and right headless Chromium
    // lets a backdrop blur fade out, on any page (seen with a plain fixed bar over plain text)
    const step = async (sel: string, css = '') => {
      const r = (await page.locator(sel).boundingBox())!, png = (await page.screenshot({ clip: { x: r.x + 32, y: r.y + 2, width: r.width * 0.6, height: r.height * 0.3 }, style: `${sel} > * { visibility: hidden !important; } ${sel} { background: none !important; box-shadow: none !important; } ${css}` })).toString('base64');
      return page.evaluate(async (src) => {
        const i = new Image(); i.src = `data:image/png;base64,${src}`; await i.decode();
        const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0;
        for (let k = 0; k < d.length - 8; k += 4) if ((k / 4) % c.width < c.width - 1) sum += Math.abs(d[k + 1] - d[k + 5]);
        return Math.round((sum * 4000) / d.length);
      }, png);
    };
    // compared with the same bar without the blur, at places where text lies under it
    const blurs = async (sel: string) => {
      let seen = 0;
      await page.evaluate(() => scrollTo(0, 880)); await page.waitForTimeout(700);       // the top bar slides away, and the bar moves up with it
      for (let y = 900; y < 1100; y += 20) {
        await page.evaluate((to) => scrollTo(0, to), y); await page.waitForTimeout(150);
        const plain = await step(sel, `${sel} { backdrop-filter: none !important; }`); if (plain < 3000) continue;
        seen++; expect(await step(sel), `${sel} at ${y}, ${plain} without blur`).toBeLessThan(plain * 0.65);
      }
      expect(seen, `text passed under ${sel}`).toBeGreaterThan(0);
    };
    await page.goto('./learn/');
    await page.locator('.track-card').first().click();
    await page.waitForURL(/\/c\/$/);
    await expect(page.locator('html[data-vt]')).toHaveCount(0);
    await blurs('.toolbar');
    if (!isMobile) return;
    await page.goto('./glossary/');
    await blurs('.alpha');
  });

  test('narrow phones: nothing scrolls sideways, also with large text', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone only');
    for (const [width, text] of [[360, 'l'], [320, 'm']] as const) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('./you/'); await page.locator(`[data-set="text"][data-value="${text}"]`).click();
      for (const path of ['./', './learn/', './c/', './practice/', './you/', './search/', './glossary/']) { await page.goto(path); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} at ${width}, ${text}`).toBe(0); }
    }
  });

  test('a device that cannot keep up gets the plain blur', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone only');
    await page.goto('./glossary/');
    const filter = () => page.locator('.dock').evaluate((e) => getComputedStyle(e).backdropFilter);
    await expect.poll(filter).toContain('url(');
    await page.evaluate(() => { const busy = () => { const t = performance.now(); while (performance.now() - t < 45); requestAnimationFrame(busy); }; busy(); });
    for (let i = 0; i < 30 && (await filter()).includes('url('); i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(80); }
    expect(await filter()).toMatch(/^blur\((?!.*url)/);
    await page.goto('./learn/');
    await page.waitForTimeout(300);
    expect(await filter(), 'and keeps it on the next page').not.toContain('url(');
  });

  test('the drop under the chosen option slides to the next one', async ({ page }) => {
    await page.goto('./you/');
    const seg = page.locator('.seg', { has: page.locator('[data-set="text"]') }), thumb = seg.locator('.thumb'), under = async (v: string) => {
      const a = (await thumb.boundingBox())!, b = (await seg.locator(`[data-value="${v}"]`).boundingBox())!; return Math.abs(a.x - b.x) + Math.abs(a.width - b.width);
    };
    await seg.scrollIntoViewIfNeeded();
    await expect.poll(() => under('m')).toBeLessThan(2);
    await seg.locator('[data-value="s"]').click();
    expect(await thumb.evaluate((e) => e.getAnimations().length)).toBe(1);
    await expect.poll(() => under('s')).toBeLessThan(2);
    await page.locator('[data-set="motion"][data-value="reduce"]').click();
    await seg.locator('[data-value="l"]').click();
    expect(await thumb.evaluate((e) => e.getAnimations().length)).toBe(0);
    await expect.poll(() => under('l')).toBeLessThan(2);
  });
});
