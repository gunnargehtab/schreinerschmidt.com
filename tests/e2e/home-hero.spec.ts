import { expect, test, type Page } from '@playwright/test';

// Home hero and StatCounter (docs/design-system.md §5, §6, §8). Navigate relative to the base.
// Engine-independent checks carry @cross-engine: Firefox is the "finished state" reference
// (no scroll-driven animations), Chromium the enhanced path: the frame is scrubbed, the annotations
// and the counters are triggered once when they come into view (§6 "Engine tiers").

const WIDTHS = [320, 360, 390, 768, 1024, 1280, 1440];

/**
 * The clip-path inset of the hero media in px, measured by hit-testing (the computed clip-path keeps
 * its `max()` expression): the first x at the media's vertical middle where the image is hit.
 * `null` when the media is not inside the viewport.
 */
async function heroInset(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const media = document.querySelector('.hero__media');
    const img = media?.querySelector('img');
    if (!media || !img) return null;
    const r = media.getBoundingClientRect();
    // Probe row: the media's middle, or the last visible row when it starts near the fold.
    const y = Math.min(r.top + r.height / 2, window.innerHeight - 2);
    if (y < 1 || y <= r.top + 1 || y >= r.bottom - 1) return null;
    for (let x = Math.ceil(r.left) + 1; x < r.left + r.width / 2; x += 2) {
      if (document.elementFromPoint(x, y) === img) return x - 1 - r.left;
    }
    return r.width / 2;
  });
}

/** Lines of Maßlinien that are actually rendered (the vertical one is display: none on narrow containers). */
const VISIBLE_LINES = '.hero__mass .mass__line';
const visibleLineState = (page: Page) =>
  page.evaluate((selector) => {
    return [...document.querySelectorAll(selector)]
      .filter((el) => el.checkVisibility())
      .map((el) => getComputedStyle(el).scale);
  }, VISIBLE_LINES);
const drawn = (scale: string) => scale === 'none' || scale === '1' || scale === '1 1';

/** The gate of the triggered tier (motion.css). Chromium must be in it; the other engines are not yet. */
const TRIGGERED = '(animation-trigger: --t play-once) and (timeline-trigger: --t view() entry min(1%, 1px))';
const supportsTriggers = (page: Page) => page.evaluate((c) => CSS.supports(c), TRIGGERED);

/** The headline Maßlinie: the `::before` of the accent phrase, measured against the phrase's own box. */
const headlineMass = (page: Page) =>
  page.evaluate(() => {
    const em = document.querySelector('.hero__title em')!;
    const line = getComputedStyle(em, '::before');
    const text = getComputedStyle(em);
    const box = em.getBoundingClientRect();
    return {
      content: line.content,
      animation: line.animationName,
      scale: line.scale,
      clipPath: line.clipPath,
      // Used values of an absolutely positioned box: px.
      top: Number.parseFloat(line.top),
      height: Number.parseFloat(line.height),
      width: Number.parseFloat(line.width),
      emWidth: box.width,
      fontSize: Number.parseFloat(text.fontSize),
      lineHeight: Number.parseFloat(getComputedStyle(em.closest('h1')!).lineHeight),
      textOpacity: text.opacity,
      textTranslate: text.translate,
      textAnimation: text.animationName,
    };
  });
test.describe('home hero @cross-engine', () => {
  test('the LCP image is eager, visible at load and never clipped away', async ({ page }) => {
    await page.goto('');
    const img = page.locator('.hero__media img');
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute('fetchpriority', 'high');
    await expect(img).toHaveAttribute('loading', 'eager');
    await expect(img).toHaveCSS('opacity', '1');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    // The frame insets at most the margins outside the content column: most of the image shows.
    // (On small viewports the media starts below the fold; then the hit-test cannot run at load.)
    const [inset, box] = await Promise.all([heroInset(page), page.locator('.hero__media').boundingBox()]);
    expect(box).not.toBeNull();
    if (inset !== null) {
      expect(inset).toBeGreaterThanOrEqual(0);
      expect(inset * 2, 'visible width ≥ 60% of the media box').toBeLessThanOrEqual(box!.width * 0.4);
    }
  });

  test('one h1 with the accent word, the eyebrow and both CTAs', async ({ page }) => {
    await page.goto('');
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toContainText('Ihr Schreinermeister für');
    await expect(h1).toContainText('in Mannheim');
    await expect(h1.locator('em')).toHaveText('Holz nach Maß');
    await expect(h1.locator('em[data-review]')).toHaveCount(1);
    await expect(page.locator('.hero .eyebrow')).toContainText('seit 2010');
    await expect(page.getByRole('link', { name: /In 3.Minuten zum Angebot/ })).toHaveAttribute(
      'href',
      /konfigurator\/$/,
    );
    await expect(page.getByRole('link', { name: 'Referenzen ansehen' })).toHaveAttribute('href', /referenzen\/$/);
    const rating = page.locator('.rating-badge');
    await expect(rating).toContainText('5,0');
    await expect(rating).toContainText('115');
    await expect(rating).toContainText('30.09.2026');
    await expect(rating.locator('a')).toHaveCount(0); // profile URL is a placeholder
  });

  test('the accent phrase is measured: a Maßlinie above it, drawn once at load', async ({ page }) => {
    await page.goto('');
    await page.evaluate(() => document.fonts.ready);
    const line = await headlineMass(page);
    expect(line.content).toBe('""');
    // As wide as the phrase (the ticks overhang a little), a few pixels tall, and above the glyphs:
    // it ends in the top fifth of an em, the capitals start below that.
    expect(line.width).toBeGreaterThanOrEqual(line.emWidth);
    expect(line.width).toBeLessThanOrEqual(line.emWidth + line.fontSize * 0.3);
    expect(line.height).toBeGreaterThanOrEqual(5);
    expect(line.top + line.height).toBeLessThanOrEqual(line.fontSize * 0.2);
    // Room for it: the title's line height is 1.2 (§5 Heroes).
    expect(line.lineHeight / line.fontSize).toBeCloseTo(1.2, 2);
    // Time-based, in every engine, with the keyframes of every Maßlinie (scale only); the text itself
    // is never hidden, moved or animated.
    expect(line.animation).toBe('mass-draw');
    expect(line.clipPath).toBe('none');
    expect(line.textOpacity).toBe('1');
    expect(line.textTranslate).toBe('none');
    expect(line.textAnimation).toBe('none');
    // 900 ms after a 380 ms wait: the line is at full length.
    await expect.poll(async () => drawn((await headlineMass(page)).scale), { timeout: 5000 }).toBe(true);
  });

  test('the annotations keep their colours on the photo in the dark theme', async ({ page }) => {
    const colours = async (colorScheme: 'light' | 'dark') => {
      await page.emulateMedia({ colorScheme });
      await page.goto('');
      return page.evaluate(() => {
        const background = (selector: string) => getComputedStyle(document.querySelector(selector)!).backgroundColor;
        return {
          page: background('body'),
          line: background('.hero__annotations .mass__line'),
          label: background('.hero__annotations .mass__label'),
        };
      });
    };
    const light = await colours('light');
    const dark = await colours('dark');
    expect(dark.page, 'the dark theme is on').not.toBe(light.page);
    expect(dark).toEqual({ ...light, page: dark.page });
  });

  test('counters show their final figures as real text', async ({ page }) => {
    await page.goto('');
    const stats = page.locator('.stat');
    await expect(stats).toHaveCount(3);
    const nums = await page.locator('.stat__num').allTextContents();
    expect(nums[0]).toMatch(/^\d{2}$/); // years since 2010
    expect(nums[1]).toBe('115');
    expect(nums[2]).toBe('5,0');
    // Only the triggered tier counts. Everywhere else (Firefox, and Safari, which would have to scrub
    // the figure) the number itself is the visible text and nothing is attached to it.
    if (!(await supportsTriggers(page))) {
      const num = page.locator('.stat__num').nth(1);
      await expect(num).toHaveCSS('clip-path', 'none');
      await expect(page.locator('.stat__value').nth(1)).toHaveCSS('animation-name', 'none');
      await page.locator('.stats').scrollIntoViewIfNeeded();
      await expect(page.locator('.stat__value').nth(1)).toHaveCSS('animation-name', 'none');
    }
  });

  test('reduced motion: framed hero, static counters, finished annotations', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('');
    await expect(page.locator('.hero__media')).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.stat__value').nth(1)).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.stat__num').nth(1)).toHaveCSS('clip-path', 'none');
    const lines = await visibleLineState(page);
    expect(lines.length).toBeGreaterThan(0);
    for (const scale of lines) expect(scale).toBe('none');
    const headline = await headlineMass(page);
    expect(headline.content).toBe('""');
    expect(headline.animation).toBe('none');
    expect(headline.scale).toBe('none');
    expect(headline.clipPath).toBe('none');
    // Scrolling never opens the frame: the media is still inset once it is in view.
    await page.locator('.hero__media').scrollIntoViewIfNeeded();
    await expect.poll(async () => (await heroInset(page)) ?? -1).toBeGreaterThan(0);
    // ...and it stays inset: a second reading after the scroll settled shows the same frame.
    await expect.poll(async () => (await heroInset(page)) ?? -1, { intervals: [100, 100] }).toBeGreaterThan(0);
  });

  for (const width of WIDTHS) {
    test(`no horizontal scroll at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('');
      const overflow = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        iw: document.documentElement.clientWidth,
      }));
      expect(overflow.sw).toBeLessThanOrEqual(overflow.iw);
      const box = await page.locator('.hero__media').boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(-1);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    });
  }
});

test.describe('home hero enhancements (chromium)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'scroll-driven animations');

  test('the frame opens to full bleed over the first half viewport of scroll', async ({ page, isMobile }) => {
    test.skip(isMobile, 'on phones the media starts below the fold, so the framed state is not observable at load');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('');
    const framed = await heroInset(page);
    expect(framed).not.toBeNull();
    expect(framed!).toBeGreaterThan(0);
    const height = await page.evaluate(() => window.innerHeight);
    await page.evaluate((y) => window.scrollTo(0, y), height * 0.5);
    await expect.poll(async () => (await heroInset(page)) ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(2);
  });

  test('annotations wait below the fold and draw once when they come into view', async ({ page }) => {
    await page.goto('');
    expect(await supportsTriggers(page), 'Chromium is in the triggered tier').toBe(true);
    // A Maßlinie that is not fully in view yet is pending: paused on its first keyframe, not drawn
    // out of sight. (At 1280 × 720 and on phones the horizontal one is below the fold.)
    const atLoad = await page.evaluate((selector) => {
      return [...document.querySelectorAll(selector)]
        .filter((el) => el.checkVisibility())
        .map((el) => ({
          inView: el.closest('.mass')!.getBoundingClientRect().bottom <= window.innerHeight,
          scale: getComputedStyle(el).scale,
          states: el.getAnimations().map((a) => a.playState),
        }));
    }, VISIBLE_LINES);
    const waiting = atLoad.filter((line) => !line.inView);
    expect(waiting.length, 'lines below the fold at load').toBeGreaterThan(0);
    for (const line of waiting) {
      expect(line.states).toEqual(['paused']);
      expect(drawn(line.scale), `scale ${line.scale}`).toBe(false);
    }
    // In view: every line draws and ends at the finished line.
    await page.locator('.hero__media').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(async () => (await visibleLineState(page)).every(drawn), { timeout: 6000 }).toBe(true);
    // Once: leaving and coming back does not draw them again.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.locator('.hero__media').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect((await visibleLineState(page)).every(drawn)).toBe(true);
  });

  test('the counters wait for their row, count once and rest on the final figure', async ({ page }) => {
    await page.goto('');
    expect(await supportsTriggers(page), 'Chromium is in the triggered tier').toBe(true);
    const counter = () =>
      page.evaluate(() => {
        const value = document.querySelectorAll('.stat__value')[1]!;
        return {
          n: getComputedStyle(value).getPropertyValue('--n'),
          states: value.getAnimations().map((a) => a.playState),
          inView: value.getBoundingClientRect().top < window.innerHeight,
        };
      });
    const atLoad = await counter();
    expect(atLoad.inView, 'the stats row starts below the fold').toBe(false);
    expect(atLoad.states).toEqual(['paused']);
    // `--n` is the registered integer behind `counter(n)`; it must settle on `--to`.
    await page.locator('.stats').scrollIntoViewIfNeeded();
    // (The eased count shows 115 a little before its 1.2 s are over; wait for the end.)
    await expect.poll(counter, { timeout: 5000 }).toMatchObject({ n: '115', states: ['finished'] });
    const content = await page.evaluate(
      () => getComputedStyle(document.querySelectorAll('.stat__value')[1]!, '::after').content,
    );
    expect(content).toContain('counter(n)');
    // At rest anywhere the figure is the final one: a little further, far away, and back again.
    for (const scroll of [120, 4000, -4000]) {
      await page.evaluate((dy) => window.scrollBy({ top: dy, behavior: 'instant' }), scroll);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      expect(await counter()).toMatchObject({ n: '115', states: ['finished'] });
    }
  });
});

test.describe('home hero without JS', () => {
  test('renders the hero, image and counters with no script', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('');
    await expect(page.locator('html')).not.toHaveClass(/\bjs\b/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const img = page.locator('.hero__media img');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    await expect(page.locator('.stat__num').nth(1)).toHaveText('115');
    await expect(page.locator('.schriftfeld')).toContainText('Projekt');
    await context.close();
  });
});
