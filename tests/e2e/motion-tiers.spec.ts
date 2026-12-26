import { expect, test, type Page } from '@playwright/test';

// Engine tiers of content motion (docs/design-system.md §0.9, §6 "Engine tiers").
// Content is scroll-TRIGGERED where `animation-trigger` exists (Chrome, Edge 146+): it plays once, at
// its own pace, and always finishes, so every resting position is presentable: no half-faded card,
// no counter on a wrong figure. Safari gets a short scrubbed fallback, Firefox the finished state.
// The two content gates must never match together, or cards would carry two animations.
// tests/e2e/motion-reduced.spec.ts covers reduced motion and the state after a full scroll.
// Navigate relative to baseURL; the base path contains a dot.

/** The gate of the triggered tier, exactly as motion.css writes it: both halves of a trigger. */
const TRIGGERED = '(animation-trigger: --t play-once) and (timeline-trigger: --t view() entry min(1%, 1px))';
/** No visible card may stay below 0.99 opacity once this long has passed at a resting position. */
const SETTLE_MS = 1500;
/** A card with this much of it in view (or all of it) counts as visible; the trigger fires at ≤ 3.5rem. */
const VISIBLE_PX = 60;

const PAGES = [
  { path: '', name: 'Home' },
  { path: 'leistungen/', name: 'Leistungen' },
  { path: 'referenzen/', name: 'Referenzen' },
] as const;

const supportsTriggers = (page: Page) => page.evaluate((c) => CSS.supports(c), TRIGGERED);

/**
 * The triggered tier is Chromium's. There it must exist (a silent skip would hide a broken gate);
 * any other engine skips these tests until it ships `animation-trigger`.
 */
async function requireTriggers(page: Page, browserName: string) {
  const supported = await supportsTriggers(page);
  if (browserName === 'chromium') expect(supported, `Chromium supports ${TRIGGERED}`).toBe(true);
  test.skip(!supported, 'no animation-trigger: this engine is not in the triggered tier');
}

const frames = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(undefined)))));

const scrollTo = async (page: Page, top: number) => {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);
  await frames(page);
};

/**
 * What is wrong at the current scroll position: revealed cards that are in view but not solid, cards
 * anywhere in view that hang between hidden and solid, and counters in view that show anything but
 * their final figure.
 */
const restProblems = (page: Page): Promise<string[]> =>
  page.evaluate((visiblePx) => {
    const problems: string[] = [];
    const height = window.innerHeight;
    const name = (el: Element) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`;
    for (const el of document.querySelectorAll('.reveal > *')) {
      if (!el.checkVisibility()) continue;
      const box = el.getBoundingClientRect();
      const inView = Math.min(box.bottom, height) - Math.max(box.top, 0);
      if (inView <= 0) continue;
      const opacity = Number(getComputedStyle(el).opacity);
      if (opacity >= 0.99) continue;
      if (inView >= Math.min(visiblePx, box.height)) {
        problems.push(`${name(el)}: opacity ${opacity.toFixed(2)} with ${Math.round(inView)} px in view`);
      } else if (opacity > 0.01) {
        problems.push(`${name(el)}: half faded (${opacity.toFixed(2)}) at the edge of the window`);
      }
    }
    for (const el of document.querySelectorAll<HTMLElement>('.stat__value:not(.stat__value--static)')) {
      const box = el.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= height) continue;
      const style = getComputedStyle(el);
      const [n, to] = [style.getPropertyValue('--n').trim(), style.getPropertyValue('--to').trim()];
      if (n !== to) problems.push(`counter shows ${n}, not ${to}`);
    }
    return problems;
  }, VISIBLE_PX);

test.describe('triggered content rests finished', () => {
  for (const { path, name } of PAGES) {
    test(`${name} (/${path}): no card rests half faded, no counter on a wrong figure`, async ({
      page,
      browserName,
    }) => {
      test.slow(); // one resting position per third of a window, each with its settle time
      await page.goto(path);
      await requireTriggers(page, browserName);
      await page.evaluate(() => document.fonts.ready);
      const { max, step } = await page.evaluate(() => ({
        max: document.documentElement.scrollHeight - window.innerHeight,
        // Not a divisor of any row height: the positions drift through the cards.
        step: Math.round(window.innerHeight * 0.37),
      }));
      let cards = 0;
      for (let y = 0; y < max + step; y += step) {
        const top = Math.min(y, max);
        await scrollTo(page, top);
        await expect
          .poll(() => restProblems(page), {
            message: `resting at ${top} px, ${SETTLE_MS} ms after the scroll stopped`,
            timeout: SETTLE_MS,
            intervals: [50, 100, 150],
          })
          .toEqual([]);
        cards += await page.evaluate(
          () =>
            [...document.querySelectorAll('.reveal > *')].filter((el) => {
              const box = el.getBoundingClientRect();
              return box.bottom > 0 && box.top < window.innerHeight;
            }).length,
        );
      }
      expect(cards, 'the page has revealed cards to check').toBeGreaterThan(0);
    });
  }

  test('a card plays once: back in view it is simply there', async ({ page, browserName }) => {
    await page.goto('');
    await requireTriggers(page, browserName);
    const card = page.locator('.reveal > *').first();
    const state = () =>
      card.evaluate((el) => ({
        opacity: getComputedStyle(el).opacity,
        states: el.getAnimations().map((a) => a.playState),
      }));
    // Home's first grid starts below the fold: pending, held on the first keyframe.
    expect(await state()).toEqual({ opacity: '0', states: ['paused'] });
    await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(state, { timeout: SETTLE_MS }).toEqual({ opacity: '1', states: ['finished'] });
    await scrollTo(page, 0);
    expect(await state()).toEqual({ opacity: '1', states: ['finished'] });
    await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await frames(page);
    expect(await state()).toEqual({ opacity: '1', states: ['finished'] });
  });
});

test.describe('Referenzen: the first row and the filter', () => {
  test('the first three cards are never transparent', async ({ page, browserName }) => {
    // Sample from the first frame on: a start state would show before any assertion could run.
    await page.addInitScript(() => {
      const w = window as unknown as { __firstRow: { min: number; samples: number } };
      w.__firstRow = { min: 1, samples: 0 };
      const tick = () => {
        for (const el of document.querySelectorAll('[data-filter-list] > :nth-child(-n + 3)')) {
          let opacity = 1;
          for (let node: Element | null = el; node; node = node.parentElement) {
            opacity *= Number(getComputedStyle(node).opacity);
          }
          w.__firstRow.min = Math.min(w.__firstRow.min, opacity);
          w.__firstRow.samples++;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto('referenzen/');
    await requireTriggers(page, browserName);
    const first = page.locator('[data-filter-list] > :nth-child(-n + 3)');
    await expect(first).toHaveCount(3);
    for (const card of await first.all()) {
      await expect(card).toHaveCSS('animation-name', 'none');
      await expect(card).toHaveCSS('opacity', '1');
    }
    // The first card holds the LCP image (eager, high priority).
    await expect(first.first().locator('img[fetchpriority="high"]')).toHaveCount(1);
    // The control: the rows below do take part in the reveal.
    await expect(page.locator('[data-filter-list] > :nth-child(4)')).toHaveCSS('animation-name', 'fade-up');
    // Through a scroll down and back up.
    const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    for (const top of [200, 600, max, 300, 0]) await scrollTo(page, top);
    const seen = await page.evaluate(
      () => (window as unknown as { __firstRow: { min: number; samples: number } }).__firstRow,
    );
    expect(seen.samples).toBeGreaterThan(0);
    expect(seen.min, 'lowest opacity of the first three cards in any frame').toBe(1);
  });

  test('the filter still works after scrolling and leaves nothing pending', async ({ page, browserName }) => {
    await page.goto('referenzen/');
    await requireTriggers(page, browserName);
    const list = page.locator('[data-filter-list]');
    const items = list.locator('> *');
    const total = await items.count();
    const state = () =>
      list.evaluate((ul) => {
        const shown = [...ul.children].filter((el) => el.checkVisibility());
        return {
          shown: shown.length,
          dim: shown.filter((el) => getComputedStyle(el).opacity !== '1').length,
          pending: ul.getAnimations({ subtree: true }).filter((a) => a.playState === 'paused').length,
        };
      });
    // Scroll into the list: the rows above have played, the rows below are still pending.
    await expect(list).toHaveClass(/\breveal\b/);
    await scrollTo(page, await items.nth(4).evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 200));
    await expect.poll(async () => (await state()).pending).toBeGreaterThan(0);

    const chip = page.locator('.refs .chip', { hasText: 'Möbel' });
    const expected = Number(await chip.locator('input').getAttribute('data-n'));
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(total);
    await chip.click();
    await expect(page.locator('.refs [data-status]')).toContainText(`${expected} Projekt`);
    // The first change takes the list out of the reveal: what the filter shows is simply there.
    await expect(list).not.toHaveClass(/\breveal\b/);
    await expect(list).not.toHaveClass(/\bis-filtering\b/);
    expect(await state()).toEqual({ shown: expected, dim: 0, pending: 0 });
    for (const item of await items.all()) {
      if (await item.isVisible()) await expect(item).toHaveAttribute('data-cat', /(^| )moebel( |$)/);
    }

    // Back to all projects: the cards that return from `display: none` do not start over.
    await page.locator('.refs .chip', { hasText: 'Alle' }).click();
    await expect(page.locator('.refs [data-status]')).toContainText(`${total} Projekt`);
    await expect(list).not.toHaveClass(/\bis-filtering\b/);
    expect(await state()).toEqual({ shown: total, dim: 0, pending: 0 });
    // ...and none of them appears later either: scroll to the end of the list.
    await scrollTo(page, await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight));
    expect(await state()).toEqual({ shown: total, dim: 0, pending: 0 });
  });
});

test.describe('keyboard', () => {
  test('a card that receives the focus is solid, wherever its link sat in the window @cross-engine', async ({
    page,
  }) => {
    // At this height the first service links start just above the lower edge of the window.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('leistungen/');
    await page.evaluate(() => document.fonts.ready);
    for (const index of [0, 1, 4]) {
      const link = page.locator('.reveal a.service-card__link').nth(index);
      await link.focus();
      await expect
        .poll(() => link.evaluate((a) => getComputedStyle(a.closest('.reveal > *')!).opacity), { timeout: 3000 })
        .toBe('1');
    }
  });
});

test.describe('the content gates', () => {
  /** Selectors of content that both tiers animate, and of content that only the triggered tier may. */
  const BOTH = ['.reveal > *', '.sketch[data-draw~="scroll"] path', '.mass[data-draw~="scroll"] .mass__line'];
  const TRIGGERED_ONLY = ['.stat__value'];

  test('the fallback gate and the triggered gate are mutually exclusive in the built CSS @cross-engine', async ({
    page,
  }) => {
    await page.goto('');
    const css = await page.evaluate(() => {
      const squash = (text: string) => text.replace(/\s+/g, '');
      const conditions = new Set<string>();
      /** selector → the innermost-to-outermost @supports conditions of every rule that sets an animation name. */
      const animated: { selector: string; supports: string[] }[] = [];
      const walk = (rules: CSSRuleList, supports: string[]) => {
        for (const rule of rules) {
          if (rule instanceof CSSSupportsRule) {
            conditions.add(squash(rule.conditionText));
            walk(rule.cssRules, [...supports, squash(rule.conditionText)]);
          } else if (rule instanceof CSSStyleRule) {
            const name = rule.style.getPropertyValue('animation-name');
            if (name && name !== 'none') animated.push({ selector: rule.selectorText.replaceAll("'", '"'), supports });
            if (rule.cssRules.length > 0) walk(rule.cssRules, supports);
          } else if ('cssRules' in rule) {
            walk((rule as CSSGroupingRule).cssRules, supports);
          }
        }
      };
      for (const sheet of document.styleSheets) walk(sheet.cssRules, []);
      return { conditions: [...conditions], animated };
    });

    const squash = (text: string) => text.replace(/\s+/g, '');
    const triggered = squash(TRIGGERED);
    const negated = `not(${triggered})`;
    const mentions = css.conditions.filter((c) => c.includes('animation-trigger'));
    const positive = mentions.filter((c) => !c.includes('not('));
    const fallback = mentions.filter((c) => c.includes('not('));
    // Both gates exist, and every gate that mentions the trigger uses the one condition: the
    // triggered tier is exactly that condition, the fallback negates exactly it and asks for view
    // timelines. So for any engine at most one of them matches.
    expect(positive.length, 'triggered gate').toBeGreaterThan(0);
    expect(fallback.length, 'fallback gate').toBeGreaterThan(0);
    for (const condition of positive) expect(condition).toBe(triggered);
    for (const condition of fallback) {
      expect(condition).toContain(negated);
      expect(condition).toContain('(animation-timeline:view())');
      expect(condition.replace(negated, ''), 'the trigger appears only negated').not.toContain('animation-trigger');
    }

    // Content rules sit behind one of the two gates, never behind a bare view-timeline gate (which
    // would match Chromium too and stack a scrubbed animation on the triggered one).
    const gateOf = (supports: string[]) =>
      supports.some((c) => c.includes(negated)) ? 'fallback' : supports.includes(triggered) ? 'triggered' : 'none';
    for (const selector of BOTH) {
      const gates = css.animated.filter((rule) => rule.selector === selector).map((rule) => gateOf(rule.supports));
      expect(gates.toSorted(), selector).toEqual(['fallback', 'triggered']);
    }
    for (const selector of TRIGGERED_ONLY) {
      const gates = css.animated
        .filter((rule) => rule.selector.includes(selector))
        .map((rule) => gateOf(rule.supports));
      expect(gates.length, selector).toBeGreaterThan(0);
      for (const gate of gates) expect(gate, selector).toBe('triggered');
    }

    // And in this engine: never both, and the cards carry the animation of the tier that matched.
    const here = await page.evaluate(
      ([trig, fall]) => {
        const card = document.querySelector('.reveal > *')!;
        const style = getComputedStyle(card);
        return {
          triggered: CSS.supports(trig),
          fallback: CSS.supports(fall),
          names: style.animationName,
          scrollBound: card.getAnimations().some((a) => !(a.timeline instanceof DocumentTimeline)),
          counter: getComputedStyle(document.querySelector('.stat__value:not(.stat__value--static)')!).animationName,
        };
      },
      [TRIGGERED, `(animation-timeline: view()) and (not (${TRIGGERED}))`] as const,
    );
    expect(here.triggered && here.fallback, 'both gates match').toBe(false);
    if (here.triggered) {
      expect(here).toMatchObject({ names: 'fade-up', scrollBound: false, counter: 'count-up' });
    } else if (here.fallback) {
      expect(here).toMatchObject({ names: 'fade-up', scrollBound: true, counter: 'none' });
    } else {
      expect(here).toMatchObject({ names: 'none', counter: 'none' });
    }
  });
});
