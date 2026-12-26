import { expect, test, type Locator, type Page } from '@playwright/test';

// Motion feedback on components (docs/design-system.md §5, §6 catalogue). CSS only: these tests read
// computed styles and boxes. Navigate relative to baseURL; the base path contains a dot.

const BA = 'intern/interaktion/';

/** The engine has scroll-triggered animations (Chrome, Edge 146+): both halves, as in the gate of motion.css. */
const triggered = (page: Page) =>
  page.evaluate(() =>
    CSS.supports('(animation-trigger: --t play-once) and (timeline-trigger: --t view() entry min(1%, 1px))'),
  );

const scrollTo = (target: Locator) =>
  target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

/** Where the divider is, in percent of the stage, over the next `ms` (one sample per frame). */
const dividerSeries = (page: Page, ms: number, click?: string) =>
  page.evaluate(
    async ([ms, click]) => {
      const stage = document.querySelector('.ba__stage')!;
      const divider = document.querySelector('.ba__divider')!;
      const read = () => {
        const s = stage.getBoundingClientRect();
        const d = divider.getBoundingClientRect();
        return ((d.left + d.width / 2 - s.left) / s.width) * 100;
      };
      if (click) document.querySelector<HTMLElement>(click)!.click();
      const samples = [read()];
      const start = performance.now();
      while (performance.now() - start < ms) {
        await new Promise((r) => requestAnimationFrame(() => r(undefined)));
        samples.push(read());
      }
      return samples;
    },
    [ms, click ?? ''] as const,
  );

const between = (values: number[], low: number, high: number) => values.filter((v) => v > low && v < high);

/** Width of the drawn part of the pencil underline, as the `scale` of the pseudo-element. */
const underline = (link: Locator) => link.evaluate((el) => getComputedStyle(el, '::after').scale);
const FULL = /^(none|1|1 1)$/;

const cropMarks = (card: Locator) =>
  card.locator('.project-card__media').evaluate((el) => {
    const { opacity, scale } = getComputedStyle(el, '::after');
    return `${opacity} ${scale}`;
  });
const DRAWN = /^1 (none|1|1 1)$/;
const UNDRAWN = /^0 /;

test.describe('before/after', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('a button slides the divider; dragging follows the pointer without delay', async ({ page }) => {
    await page.goto(BA);
    const ba = page.locator('[data-ba]');
    await expect(ba).toHaveAttribute('data-enhanced', '');
    await scrollTo(ba.locator('.ba__stage'));
    // Focusing a button ends the hint, so the samples are the transition alone.
    await ba.locator('button[data-pos="50"]').evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));

    const samples = await dividerSeries(page, 700, '[data-ba] button[data-pos="0"]');
    expect(between(samples, 2, 48).length, 'intermediate positions').toBeGreaterThan(1);
    expect(samples.at(-1)).toBeCloseTo(0, 0);

    // The smooth scroll of the page must not be under way while the pointer is aimed.
    await scrollTo(ba.locator('.ba__stage'));
    const box = (await ba.locator('.ba__stage').boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.3, y);
    await page.mouse.down();
    for (const share of [0.3, 0.8, 0.2]) {
      await page.mouse.move(box.x + box.width * share, y);
      const [now] = await dividerSeries(page, 0);
      expect(Math.abs(now! - share * 100)).toBeLessThan(2);
    }
    await expect(ba.locator('.ba__divider')).toHaveCSS('transition-property', 'none');
    await page.mouse.up();
  });

  test('the one-time hint sways and ends at 50 %', async ({ page }) => {
    await page.goto(BA);
    test.skip(!(await triggered(page)), 'no animation triggers');
    const ba = page.locator('[data-ba]');
    await expect(ba).toHaveAttribute('data-enhanced', '');
    await scrollTo(ba.locator('.ba__stage'));
    const samples = await dividerSeries(page, 2000);
    expect(Math.max(...samples)).toBeGreaterThan(54);
    expect(Math.min(...samples)).toBeLessThan(48);
    expect(samples.at(-1)).toBeCloseTo(50, 0);
    await expect(ba.locator('.ba__stage')).toHaveCSS('--pos', '50%');
  });

  test('focusing the range stops the hint', async ({ page }) => {
    await page.goto(BA);
    test.skip(!(await triggered(page)), 'no animation triggers');
    const ba = page.locator('[data-ba]');
    await expect(ba).toHaveAttribute('data-enhanced', '');
    await ba.locator('.ba__range').focus();
    await scrollTo(ba.locator('.ba__stage'));
    for (const value of await dividerSeries(page, 700)) expect(value).toBeCloseTo(50, 0);
  });

  test('with reduced motion the jump is instant and there is no hint', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(BA);
    const ba = page.locator('[data-ba]');
    await expect(ba).toHaveAttribute('data-enhanced', '');
    await scrollTo(ba.locator('.ba__stage'));
    await expect(ba.locator('.ba__divider')).toHaveCSS('animation-name', 'none');
    for (const value of await dividerSeries(page, 500)) expect(value).toBeCloseTo(50, 0);
    const samples = await dividerSeries(page, 200, '[data-ba] button[data-pos="0"]');
    for (const value of samples) expect(value).toBeCloseTo(0, 0);
  });
});

test.describe('project card crop marks', () => {
  test('keyboard focus draws them on a linked card and on a lightbox card', async ({ page }) => {
    await page.goto('referenzen/');
    for (const selector of ['a.project-card__link', 'a.project-card__zoom']) {
      const link = page.locator(`.refs ${selector}`).first();
      const card = page.locator('.refs .project-card', { has: page.locator(selector) }).first();
      await expect.poll(() => cropMarks(card)).toMatch(UNDRAWN);
      // A key press first, so that the programmatic focus counts as keyboard focus.
      await page.keyboard.press('Shift');
      await link.focus();
      await expect.poll(() => cropMarks(card)).toMatch(DRAWN);
      await link.blur();
    }
  });

  test('close in from outside, or only fade with reduced motion', async ({ page }) => {
    const card = () => page.locator('.refs .project-card').first();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('referenzen/');
    expect(await cropMarks(card())).toBe('0 1.06');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await cropMarks(card())).toBe('0 none');
  });

  test('hover draws them and no longer zooms the photo', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no hover');
    await page.goto('referenzen/');
    const card = page.locator('.refs .project-card').first();
    await card.hover();
    await expect.poll(() => cropMarks(card)).toMatch(DRAWN);
    await expect(card.locator('img')).toHaveCSS('scale', 'none');
  });

  test('the marks stay out of the morph into the project page', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      addEventListener('pageswap', (e) => {
        if (!(e as Event & { viewTransition: unknown }).viewTransition) return;
        const media = document.querySelector('.refs a.project-card__link .project-card__media')!;
        sessionStorage.setItem('marks', getComputedStyle(media, '::after').display);
      });
    });
    await page.goto('referenzen/');
    const link = page.locator('.refs a.project-card__link').first();
    test.skip(!(await page.evaluate(() => 'onpageswap' in window)), 'no cross-document view transitions');
    await link.click();
    await expect(page).toHaveURL(/referenzen\/[a-z0-9-]+\/$/);
    expect(await page.evaluate(() => sessionStorage.getItem('marks'))).toBe('none');
  });
});

test.describe('nav pencil underline', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
  test.skip(({ isMobile }) => isMobile, 'desktop navigation');

  test('draws on hover and focus, and leaves again', async ({ page }) => {
    await page.goto('');
    const link = page.locator('.nav__link').first();
    expect(await underline(link)).toBe('0 1');
    await link.hover();
    await expect.poll(() => underline(link)).toMatch(FULL);
    await expect(link).toHaveCSS('text-decoration-line', 'none');
    await page.mouse.move(0, 600);
    await expect.poll(() => underline(link)).toBe('0 1');
    await page.keyboard.press('Shift');
    await link.focus();
    await expect.poll(() => underline(link)).toMatch(FULL);
  });

  test('shows the full line on the current page and on „Leistungen“ inside that section', async ({ page }) => {
    await page.goto('ueber-uns/');
    const current = page.locator('.nav__link[aria-current="page"]');
    expect(await underline(current)).toMatch(FULL);
    await expect(current).toHaveCSS('text-decoration-line', 'none');
    await page.goto('leistungen/boeden/');
    expect(await underline(page.locator('.nav__trigger'))).toMatch(FULL);
  });
});

test.describe('button lift', () => {
  test.skip(({ isMobile }) => isMobile, 'no hover');

  const filledButton = (page: Page) => page.locator('main a.btn:not(.btn--secondary, .btn--ghost)').first();

  test('only filled buttons lift', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('');
    const filled = filledButton(page);
    await filled.hover();
    await expect(filled).toHaveCSS('translate', '-2px -2px');
    await expect(filled).toHaveCSS('box-shadow', / 6px 6px 0px 0px$/);
    const secondary = page.locator('main .btn--secondary:visible').first();
    await secondary.hover();
    await expect(secondary).toHaveCSS('translate', 'none');
    await expect(secondary).toHaveCSS('box-shadow', 'none');
    // No ghost button is visible without opening a wizard branch, so restyle the filled one.
    // The locator would move on to the next filled button once this one changes class.
    await filled.evaluate((el) => {
      el.id = 'restyled';
      el.classList.add('btn--ghost');
    });
    const ghost = page.locator('#restyled');
    await ghost.hover();
    await expect(ghost).toHaveCSS('translate', 'none');
    await expect(ghost).toHaveCSS('box-shadow', 'none');
  });

  test('no lift with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('');
    await filledButton(page).hover();
    await expect(filledButton(page)).toHaveCSS('translate', 'none');
  });
});

test.describe('rating stars', () => {
  test('are all visible at rest', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('');
    for (const selector of ['.rating-badge__stars path', '.testimonials__star']) {
      const stars = page.locator(selector);
      await expect(stars).toHaveCount(5);
      await scrollTo(stars.first());
      await expect
        .poll(() =>
          stars.evaluateAll((els) => els.map((el) => `${getComputedStyle(el).opacity} ${getComputedStyle(el).scale}`)),
        )
        .toEqual(Array(5).fill(expect.stringMatching(/^1 (none|1)$/)));
    }
  });
});

test.describe('breadcrumbs', () => {
  for (const path of ['leistungen/boeden/', 'referenzen/einbauschrankwand/']) {
    test(`share one baseline on ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      // A zero-height inline-block sits exactly on the baseline of its line.
      const { baselines, targets } = await page.locator('.breadcrumbs').evaluate((nav) => {
        const texts = [...nav.querySelectorAll('li > :is(a, span)')];
        const baselines = texts.map((el) => {
          const probe = document.createElement('span');
          probe.style.display = 'inline-block';
          el.append(probe);
          const { bottom } = probe.getBoundingClientRect();
          probe.remove();
          return bottom;
        });
        const targets = [...nav.querySelectorAll('a')].map((a) => a.getBoundingClientRect().height);
        return { baselines, targets };
      });
      expect(Math.max(...baselines) - Math.min(...baselines)).toBeLessThanOrEqual(1);
      for (const height of targets) expect(height).toBeGreaterThanOrEqual(24);
    });
  }
});

test.describe('configurator tick', () => {
  test('is drawn when an option is checked and ends unclipped', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('konfigurator/');
    const choice = page.locator('.choice-group--cards .choice:visible').first();
    await choice.click();
    await expect(choice.locator('input')).toBeChecked();
    const tick = () =>
      choice.evaluate((el) => {
        const s = getComputedStyle(el, '::after');
        return `${s.animationName} ${s.clipPath}`;
      });
    // `backwards` fill: once drawn, nothing clips the overshoot.
    await expect.poll(tick).toBe('choice-tick none');
  });
});
