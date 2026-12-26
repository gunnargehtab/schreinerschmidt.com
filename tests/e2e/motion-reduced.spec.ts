import { expect, test, type Page } from '@playwright/test';
import { scrollThrough } from '../helpers/motion-tiers';

// Reduced motion is respected everywhere (docs/design-system.md §6 principle 6; docs/plan.md §9,
// Phase 5 definition of done), and every engine shows every page in its finished state after a full
// scroll, or at once where it has no scroll-driven animations (§9 "Testing").
// Content motion is scroll-triggered in Chrome and Edge 160+ (§6 "Engine tiers"): a pending
// item is a PAUSED time-based animation on its first keyframe, so "nothing is left pending" is checked
// next to "nothing is running". tests/e2e/motion-tiers.spec.ts covers the resting positions in between.
// Navigate relative to baseURL; the base path contains a dot. The configurator entry is checked
// read-only, like every other page type.

/** One page of every type. */
const PAGES = [
  { path: '', name: 'Home' },
  { path: 'leistungen/', name: 'Leistungen' },
  { path: 'leistungen/boeden/', name: 'service page' },
  { path: 'referenzen/', name: 'Referenzen' },
  { path: 'referenzen/einbauschrankwand/', name: 'project detail' },
  { path: 'ueber-uns/', name: 'Über uns' },
  { path: 'karriere/', name: 'Karriere' },
  { path: 'karriere/bauschreiner/', name: 'job page' },
  { path: 'kontakt/', name: 'Kontakt' },
  { path: 'gibt-es-nicht/', name: '404' },
  { path: 'impressum/', name: 'legal page' },
  { path: 'konfigurator/', name: 'Konfigurator entry' },
] as const;

/** Longer than about one frame: anything above this is a real animation, not a 0 s transition. */
const ONE_FRAME_MS = 20;
/**
 * The allowed exception: fades. Colour and opacity transitions of UI feedback (link and chip colours,
 * the in-page nav's `:target-current` state, the popovers' opacity-only fade, docs/design-system.md
 * §6 "Popovers": reduce = opacity only) move nothing, so they stay on under reduced motion, capped at
 * --dur-2. `display` and `overlay` are the discrete companions that keep a fading popover rendered.
 */
const FADE_MS = 220;
const FADE_PROPERTIES =
  /^(?:opacity|display|overlay|color|background-color|border-(?:\w+-)?color|outline-color|text-decoration-color)$/;

interface RunningAnimation {
  name: string;
  target: string;
  duration: number;
}

/**
 * Time-based animations and transitions in the given play state that last longer than one frame and
 * are not an allowed fade. `running`: playing right now. `paused`: a triggered animation that is
 * still waiting for its trigger and holds its first keyframe (nothing else on the site pauses an
 * animation). Scroll-driven animations (scroll/view timelines) are left out here because they are
 * "running" by definition; under reduced motion none exist at all, which `finishedState` asserts
 * through the computed `animation-name`.
 */
const animationsIn = (page: Page, state: 'running' | 'paused'): Promise<RunningAnimation[]> =>
  page.evaluate(
    ([min, fadeMs, fade, state]) => {
      const label = (t: Element | null | undefined, pseudo?: string | null) =>
        t ? `${t.tagName.toLowerCase()}${t.id ? `#${t.id}` : ''}.${[...t.classList].join('.')}${pseudo ?? ''}` : '?';
      const isFade = new RegExp(fade);
      return document
        .getAnimations()
        .filter((a) => a.playState === state && a.timeline instanceof DocumentTimeline)
        .map((a) => {
          const effect = a.effect as KeyframeEffect | null;
          const timing = effect?.getComputedTiming();
          const duration = typeof timing?.duration === 'number' ? timing.duration : Number.NaN;
          const name =
            (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? a.id ?? 'animation';
          return { name, target: label(effect?.target as Element | null, effect?.pseudoElement), duration };
        })
        .filter((a) => !(a.duration <= min))
        .filter((a) => !(isFade.test(a.name) && a.duration <= fadeMs + 1));
    },
    [ONE_FRAME_MS, FADE_MS, FADE_PROPERTIES.source, state] as const,
  );
const runningAnimations = (page: Page) => animationsIn(page, 'running');
/** Triggered animations whose trigger has not fired: content that is still hidden on its first keyframe. */
const pendingAnimations = (page: Page) => animationsIn(page, 'paused');

interface Finished {
  problems: string[];
  counts: Record<string, number>;
}

/**
 * - `reduce`: prefers-reduced-motion. No animation may be attached at all, and the counters' real
 *   figure is the visible text.
 * - `static`: an engine without scroll-driven animations (see "older engines"). Nothing scroll-bound or
 *   triggered may be attached; the time-based draws at load (headline Maßlinie, 404 shelf,
 *   configurator lead: `draw`, `mass-draw`) may, because they run everywhere and end in the
 *   finished state.
 * - `scrolled`: a full engine after a complete scroll. Only the finished values count.
 */
type Mode = 'reduce' | 'static' | 'scrolled';
const TIME_BASED = ['draw', 'mass-draw', 'mass-draw-v'];
/** Selectors whose time-based draw is bound to the scroll position (`data-draw="scroll"`): never in `static`. */
const SCROLL_DRAWN = '[data-draw~="scroll"]';

/**
 * Every rendered element with a motion catalogue entry (§6) in its finished state: reveals opaque
 * and in place, sketches fully drawn, Maßlinien (lines, extension lines, the headline's) at full
 * length, counters showing their final figure, the hero framed and the header rule visible, the
 * sketch→photo pencil layer gone and its photo settled, the parts of the drawings in their place, all
 * tree rings there with the milestones in the accent colour, stars shown, popovers not displaced. Elements without a box (`display: none`, e.g. the hero's vertical
 * annotation on phones) are skipped: Chromium reports their animations at the start value, and
 * nobody can see them.
 */
const finishedState = (page: Page, mode: Mode): Promise<Finished> =>
  page.evaluate(
    ([mode, timeBased, scrollDrawn]) => {
      const problems: string[] = [];
      const counts: Record<string, number> = {};
      const all = (sel: string) => {
        const els = [...document.querySelectorAll<HTMLElement | SVGElement>(sel)].filter((el) => el.checkVisibility());
        counts[sel] = els.length;
        return els;
      };
      const css = (el: Element, pseudo?: string) => getComputedStyle(el, pseudo);
      const check = (sel: string, ok: (s: CSSStyleDeclaration, el: Element) => string | null, pseudo?: string) => {
        for (const el of all(sel)) {
          const why = ok(css(el, pseudo), el);
          if (why) problems.push(`${sel}${pseudo ?? ''}: ${why}`);
        }
      };
      const unit = (v: string) => v === 'none' || v === '1' || v === '1 1' || v === '0px';
      /** An attached animation that the mode forbids. `scrollBound`: no time-based exception in `static`. */
      const noAnim = (s: CSSStyleDeclaration, scrollBound = false) => {
        const names = s.animationName === 'none' ? [] : s.animationName.split(', ');
        const bad = names.filter(
          (n) => mode === 'reduce' || (mode === 'static' && (scrollBound || !timeBased.includes(n))),
        );
        return bad.length > 0 ? `animation ${bad.join(', ')}` : null;
      };
      /** `clip-path` that hides nothing. */
      const unclipped = (v: string) => v === 'none' || /^inset\((?:0(?:px|%)?\s*)+\)$/.test(v);

      check('.reveal > *', (s) =>
        s.opacity !== '1' ? `opacity ${s.opacity}` : !unit(s.translate) ? `translate ${s.translate}` : noAnim(s, true),
      );
      check('svg.sketch path', (s, el) =>
        Number.parseFloat(s.strokeDashoffset) !== 0
          ? `dashoffset ${s.strokeDashoffset}`
          : mode === 'reduce' && s.strokeDasharray !== 'none'
            ? `dasharray ${s.strokeDasharray}`
            : noAnim(s, el.closest(scrollDrawn) !== null),
      );
      check('.mass__line', (s, el) =>
        !unit(s.scale) ? `scale ${s.scale}` : noAnim(s, el.closest(scrollDrawn) !== null),
      );
      // The extension lines at both ends are drawn with their line.
      for (const pseudo of ['::before', '::after']) {
        check('.mass', (s, el) => (!unit(s.scale) ? `scale ${s.scale}` : noAnim(s, el.matches(scrollDrawn))), pseudo);
      }
      // The headline Maßlinie (Home): drawn at load in every engine, never clipped at rest.
      check(
        '.hero__title em',
        (s) => (!unclipped(s.clipPath) ? `clip-path ${s.clipPath}` : !unit(s.scale) ? `scale ${s.scale}` : noAnim(s)),
        '::before',
      );
      check('.hero__title em', (s) =>
        s.opacity !== '1' ? `opacity ${s.opacity}` : !unit(s.translate) ? `translate ${s.translate}` : noAnim(s, true),
      );
      // The desktop Maßlinie belongs to the list, the pieces of the vertical line to the steps.
      for (const sel of ['.process__list', '.process__step']) {
        check(sel, (s) => (!unit(s.scale) ? `scale ${s.scale}` : noAnim(s, true)), '::before');
      }
      check('.stat__value:not(.stat__value--static)', (s, el) => {
        const to = s.getPropertyValue('--to').trim();
        const n = s.getPropertyValue('--n').trim();
        const anim = noAnim(s, true);
        if (anim) return anim;
        if (n !== to) return `--n ${n} (final ${to})`;
        const num = el.querySelector('.stat__num');
        if (mode !== 'scrolled' && num && css(num).clipPath !== 'none') return 'figure is visually hidden';
        if (num && !num.checkVisibility()) return 'figure not visible';
        return null;
      });
      check('.hero__media', (s) => noAnim(s));
      // Condensed (.85) is the finished state once scrolled; without the scroll timeline it stays at 1.
      check('.site-header .wordmark', (s) => (mode !== 'scrolled' && !unit(s.scale) ? `scale ${s.scale}` : noAnim(s)));
      check('.site-header', (s) => (s.borderBlockEndColor === 'rgba(0, 0, 0, 0)' ? 'rule transparent' : noAnim(s)));
      // Sketch → photo: the photo is the finished state. Without the scene the clipping wrapper with the
      // pencil layer is not rendered at all (`all()` only returns rendered elements); after it, the
      // wrapper has moved out of the figure.
      check('.sketch-photo__cut', (s) =>
        mode !== 'scrolled'
          ? 'pencil layer rendered'
          : /^100%( 0px)?$/.test(s.translate)
            ? null
            : `pencil layer not cut away (translate ${s.translate})`,
      );
      check('.sketch-photo__img', (s) =>
        s.opacity !== '1' ? `opacity ${s.opacity}` : !unit(s.scale) ? `scale ${s.scale}` : noAnim(s),
      );
      check('.rings__ring--mark', (s) => noAnim(s));
      // Every year of the tree is there (motion hides a year until its turn).
      check('.rings [data-year]', (s) => (s.visibility !== 'visible' ? 'ring hidden' : noAnim(s)));
      // Moving parts of the drawings (§3): each one stands where it is drawn.
      check('.sketch [data-part]', (s) =>
        !/^(?:none|0px(?: 0px)?)$/.test(s.translate)
          ? `translate ${s.translate}`
          : !/^(?:none|0deg)$/.test(s.rotate)
            ? `rotate ${s.rotate}`
            : !unit(s.scale)
              ? `scale ${s.scale}`
              : !/^(?:none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(s.transform)
                ? `transform ${s.transform}`
                : noAnim(s, true),
      );
      check('.rating-badge__stars path, .testimonials__star', (s) =>
        s.opacity !== '1' ? `opacity ${s.opacity}` : !unit(s.scale) ? `scale ${s.scale}` : noAnim(s, true),
      );
      // Before/after: the one-time hint exists in the triggered tier only.
      check('.ba__before, .ba__divider', (s) => noAnim(s, true));
      check('.nav-sheet, .nav__panel, .theme-toggle__panel', (s) =>
        !unit(s.translate) ? `translate ${s.translate}` : null,
      );
      return { problems, counts };
    },
    [mode, TIME_BASED, SCROLL_DRAWN] as const,
  );

/** Records, on every document, whether `pagereveal` came with a cross-document view transition. */
const recordPageReveal = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __reveal: { fired: boolean; vt: boolean } };
    w.__reveal = { fired: false, vt: false };
    addEventListener('pagereveal', (e) => {
      w.__reveal = { fired: true, vt: (e as Event & { viewTransition: unknown }).viewTransition != null };
    });
  });
/** `fired: false` also when the document never got the init script (not expected, but never a crash). */
const pageReveal = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __reveal?: { fired: boolean; vt: boolean } }).__reveal ?? { fired: false, vt: false },
  );

/** Counts `document.startViewTransition` calls (same-document transitions: theme switch, filter, lightbox). */
async function countSameDocumentTransitions(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __vt: number };
    w.__vt = 0;
    const original = document.startViewTransition?.bind(document);
    if (original) {
      document.startViewTransition = ((cb?: () => void) => {
        w.__vt++;
        return original(cb);
      }) as typeof document.startViewTransition;
    }
  });
  return () => page.evaluate(() => (window as unknown as { __vt: number }).__vt);
}

test.describe('reduced motion @cross-engine', () => {
  test.use({ reducedMotion: 'reduce' });

  for (const { path, name } of PAGES) {
    test(`${name} (/${path}): nothing animates and everything is finished`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await page.evaluate(() => document.fonts.ready);

      const atLoad = await finishedState(page, 'reduce');
      expect(atLoad.problems, 'finished state at load').toEqual([]);
      expect(await runningAnimations(page), 'running animations at load').toEqual([]);
      expect(await pendingAnimations(page), 'pending (triggered) animations at load').toEqual([]);

      await scrollThrough(page);
      const afterScroll = await finishedState(page, 'reduce');
      expect(afterScroll.problems, 'finished state after a full scroll').toEqual([]);
      expect(await runningAnimations(page), 'running animations after a full scroll').toEqual([]);
      expect(await pendingAnimations(page), 'pending (triggered) animations after a full scroll').toEqual([]);
    });
  }

  test('Home carries every catalogue element the check looks for', async ({ page }) => {
    await page.goto('');
    const { counts } = await finishedState(page, 'reduce');
    for (const sel of [
      '.reveal > *',
      'svg.sketch path',
      '.mass__line',
      '.mass',
      '.hero__title em',
      '.stat__value:not(.stat__value--static)',
      '.hero__media',
      '.process__list',
      '.site-header .wordmark',
      '.site-header',
      // Not .sketch-photo__cut: its finished state is hidden, so checkVisibility() never counts it.
      '.sketch-photo__img',
      '.sketch [data-part]',
      '.rating-badge__stars path, .testimonials__star',
      '.ba__before, .ba__divider',
    ]) {
      expect(counts[sel], sel).toBeGreaterThan(0);
    }
    await page.goto('ueber-uns/');
    const rings = (await finishedState(page, 'reduce')).counts;
    expect(rings['.rings__ring--mark']).toBeGreaterThan(0);
    expect(rings['.rings [data-year]']).toBeGreaterThan(10);
  });

  test('navigating between pages starts no view transition', async ({ page }) => {
    await recordPageReveal(page);
    await page.goto('');
    await page.getByRole('link', { name: 'Referenzen ansehen' }).click();
    await expect(page).toHaveURL(/referenzen\/$/);
    const reveal = await pageReveal(page);
    // Engines without `pagereveal` (Firefox) cannot run a cross-document transition in the first place.
    if (reveal.fired) expect(reveal.vt, 'pagereveal.viewTransition').toBe(false);
    await page.locator('.refs a.project-card__link').first().click();
    await expect(page).toHaveURL(/referenzen\/[a-z0-9-]+\/$/);
    const detail = await pageReveal(page);
    if (detail.fired) expect(detail.vt, 'pagereveal.viewTransition on the detail page').toBe(false);
    expect((await finishedState(page, 'reduce')).problems).toEqual([]);
  });

  test('the theme switch and the Referenzen filter run without a view transition', async ({ page }) => {
    const transitions = await countSameDocumentTransitions(page);
    await page.goto('referenzen/');
    await page.getByRole('button', { name: 'Farbschema' }).click();
    await page.getByLabel('Werkstatt bei Nacht').check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('.refs .chip', { hasText: 'Möbel' }).click();
    await expect(page.locator('.refs [data-status]')).toContainText('6 Projekte');
    expect(await transitions()).toBe(0);
    expect(await runningAnimations(page)).toEqual([]);
  });

  test('popovers keep an opacity fade only, never a translate', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('');
    await page.locator('.menu-button').click();
    const sheet = page.locator('#site-menu');
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveCSS('translate', 'none');
    // `display` and `overlay` are the discrete transitions that keep the fading sheet rendered.
    const running = await runningAnimations(page);
    for (const a of running)
      expect(['opacity', 'display', 'overlay'], `${a.target} animates ${a.name}`).toContain(a.name);
  });
});

test.describe('cross-document view transitions run when motion is allowed', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'the control for the reduced-motion check, Chromium only');

  test('a link click reveals the next page inside a view transition', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await recordPageReveal(page);
    await page.goto('');
    await page.getByRole('link', { name: 'Referenzen ansehen' }).click();
    await expect(page).toHaveURL(/referenzen\/$/);
    await expect.poll(() => pageReveal(page)).toEqual({ fired: true, vt: true });
  });
});

test.describe('finished state after a full scroll @cross-engine', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const { path, name } of PAGES) {
    test(`${name} (/${path}) shows all content`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await page.evaluate(() => document.fonts.ready);
      // Time-based draw-ons (the headline Maßlinie, the 404 shelf, whatever is triggered in the first
      // viewport) take about 2.5 s at most.
      await expect.poll(() => runningAnimations(page), { timeout: 8000 }).toEqual([]);
      await scrollThrough(page);
      await expect.poll(() => runningAnimations(page), { timeout: 8000 }).toEqual([]);
      // In every engine, a full scroll leaves nothing half drawn, half faded or still waiting.
      expect((await finishedState(page, 'scrolled')).problems, 'finished state after a full scroll').toEqual([]);
      expect(await pendingAnimations(page), 'pending (triggered) animations after a full scroll').toEqual([]);
    });
  }
});

// Every engine these tests run in has scroll-driven animations by now. Safari before 26, Firefox before
// 159 and Chrome before 115 have not, so Chromium plays them: the page is served with those gates closed.
test.describe('older engines, without scroll-driven animations', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'played by Chromium');
  // The changed stylesheets no longer match their CSP hashes.
  test.use({ reducedMotion: 'no-preference', bypassCSP: true });

  const GATES = /\((animation-timeline|animation-trigger|timeline-trigger|timeline-scope):/g;

  for (const { path, name } of PAGES) {
    test(`${name} (/${path}) shows everything at once`, async ({ page }) => {
      let closed = 0;
      await page.route(
        (url) => url.pathname.endsWith('/'),
        async (route) => {
          const response = await route.fetch();
          const body = (await response.text()).replace(GATES, (_, property: string) => {
            closed++;
            return `(x-${property}:`;
          });
          await route.fulfill({ response, body });
        },
      );
      await page.goto(path);
      expect(closed, 'gates closed').toBeGreaterThan(3);
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => runningAnimations(page), { timeout: 8000 }).toEqual([]);
      // Nothing hides, nothing waits for a scroll or a trigger.
      expect((await finishedState(page, 'static')).problems, 'finished state at load').toEqual([]);
      expect(await pendingAnimations(page), 'pending (triggered) animations at load').toEqual([]);
    });
  }
});
