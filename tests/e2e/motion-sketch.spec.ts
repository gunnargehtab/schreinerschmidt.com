import { expect, test, type Locator, type Page } from '@playwright/test';

// Moving parts of the sketches (docs/design-system.md §3 "Moving parts", §6; src/styles/motion-sketch.css).
// The path draws, the group moves: every check reads the `[data-part]` groups and the dash offset of
// the paths. Motion is checked in Chromium (triggered tier); the finished state carries @cross-engine
// and also holds in Firefox (no scroll-driven animations) and WebKit (scrubbed fallback).
// Navigate relative to baseURL; the base path contains a dot.

const HOME = '';

/** Where a part stands relative to the drawing, in viewBox units: `0, 0, 1, 0` is as drawn. */
interface Pose {
  x: number;
  y: number;
  scaleX: number;
  rotate: number;
}

interface Frame {
  /** Milliseconds since the recording began. */
  t: number;
  /** The first group of every part name inside the scope. */
  parts: Record<string, Pose>;
  /** Whether all groups of one name (a part may span passes) stand in the same place. */
  together: boolean;
  /** Dash offset of the red pass: 1.05 = not drawn, 0 = drawn. */
  red: number;
  /** The largest dash offset among passes 1 to 3. */
  black: number;
}

/** Records the parts and the passes inside `scope` on every frame for `ms` (0 = one frame). */
function record(scope: Locator, ms = 0): Promise<Frame[]> {
  return scope.evaluate(
    (root, duration) =>
      new Promise<Frame[]>((resolve) => {
        const numbers = (value: string) => (value.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
        const pose = (g: Element): Pose => {
          const style = getComputedStyle(g);
          const [tx = 0, ty = 0] = numbers(style.translate);
          const [a = 1, , , , e = 0, f = 0] = style.transform === 'none' ? [] : numbers(style.transform);
          const [sx = 1] = numbers(style.scale);
          const [deg = 0] = numbers(style.rotate);
          return { x: tx + e, y: ty + f, scaleX: sx * a, rotate: deg };
        };
        const offset = (path: Element) => Number.parseFloat(getComputedStyle(path).strokeDashoffset) || 0;
        const frames: Frame[] = [];
        const start = performance.now();
        const tick = () => {
          const parts: Record<string, Pose> = {};
          let together = true;
          for (const g of root.querySelectorAll('[data-part]')) {
            const name = g.getAttribute('data-part') ?? '';
            const now = pose(g);
            const first = parts[name];
            if (!first) parts[name] = now;
            else if (JSON.stringify(first) !== JSON.stringify(now)) together = false;
          }
          const red = [...root.querySelectorAll('[data-pass="4"] path')].map(offset);
          const black = [...root.querySelectorAll('[data-pass]:not([data-pass="4"]) path')].map(offset);
          const t = performance.now() - start;
          frames.push({ t, parts, together, red: Math.max(0, ...red), black: Math.max(0, ...black) });
          if (t >= duration) resolve(frames);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

const now = async (scope: Locator): Promise<Frame> => (await record(scope))[0] as Frame;
const part = (frame: Frame, name: string): Pose => frame.parts[name] ?? { x: NaN, y: NaN, scaleX: NaN, rotate: NaN };

/** Parts that do not stand as drawn, as readable strings. `passedOnly`: sketches above the viewport. */
function movedParts(page: Page, passedOnly = false): Promise<string[]> {
  return page.evaluate((passed) => {
    const numbers = (value: string) => (value.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    const near = (values: number[], rest: number[]) =>
      values.every((n, i) => Math.abs(n - (rest[i] ?? rest[0] ?? 0)) < 0.01);
    return [...document.querySelectorAll<SVGGElement>('svg.sketch [data-part]')]
      .filter((g) => !passed || (g.ownerSVGElement?.getBoundingClientRect().bottom ?? 0) < 0)
      .map((g) => {
        const style = getComputedStyle(g);
        const still =
          near(numbers(style.translate), [0]) &&
          near(numbers(style.scale), [1]) &&
          near(numbers(style.rotate), [0]) &&
          (style.transform === 'none' || near(numbers(style.transform), [1, 0, 0, 1, 0, 0]));
        return still
          ? ''
          : `${g.dataset['part']}: translate ${style.translate}, scale ${style.scale}, rotate ${style.rotate}, transform ${style.transform}`;
      })
      .filter(Boolean);
  }, passedOnly);
}

/** Scrolls through the whole page in viewport steps (instant, whatever `scroll-behavior` says). */
async function scrollToEnd(page: Page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));
    const bottom = () => document.documentElement.scrollHeight - window.innerHeight;
    for (let y = 0; y < bottom(); y += window.innerHeight * 0.6) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await frame();
      await frame();
    }
    window.scrollTo({ top: bottom(), behavior: 'instant' });
    await frame();
  });
}

/** Puts the middle of `target` in the middle of the viewport, without smooth scrolling. */
const centre = (target: Locator) =>
  target.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

/** The sketch that holds `name`, optionally inside `within`. */
const sketchWith = (page: Page, name: string, within = '') =>
  page.locator(`${within} svg.sketch:has([data-part="${name}"])`.trim()).first();

const cardWith = (page: Page, name: string) =>
  page.locator('.service-card', { has: page.locator(`[data-part="${name}"]`) }).first();

/** Waits until the draw-on of the sketch in `scope` has finished: nothing left to draw, nothing moving. */
async function drawn(scope: Locator) {
  await expect
    .poll(
      async () => {
        const frame = await now(scope);
        const still = Object.values(frame.parts).every(
          (p) => p.x === 0 && p.y === 0 && p.scaleX === 1 && p.rotate === 0,
        );
        return frame.red === 0 && frame.black === 0 && still;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
}

test.describe('finished state', () => {
  for (const path of [HOME, 'leistungen/', 'ueber-uns/']) {
    test(`reduced motion: no part is moved or animated on /${path} @cross-engine`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(path);
      const read = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('svg.sketch [data-part]')].map((g) => {
            const s = getComputedStyle(g);
            return [s.transform, s.translate, s.scale, s.rotate, s.animationName].join(' ');
          }),
        );
      const before = await read();
      expect(before.length).toBeGreaterThan(0);
      expect([...new Set(before)]).toEqual(['none none none none none']);
      await scrollToEnd(page);
      expect([...new Set(await read())]).toEqual(['none none none none none']);
    });
  }

  test('reduced motion: a card at work neither moves a part nor redraws @cross-engine', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(HOME);
    const card = cardWith(page, 'tuer');
    await card.locator('a').focus();
    await expect(card.locator('a')).toBeFocused();
    const state = await card.evaluate((c) => {
      const g = getComputedStyle(c.querySelector('[data-part]') as Element);
      const red = getComputedStyle(c.querySelector('[data-pass="4"] path') as Element);
      return [g.scale, g.transform, g.transitionDuration, red.animationName, red.strokeDasharray].join(' ');
    });
    expect(state).toBe('none none 0s none none');
  });

  test('after a full scroll every part stands as drawn @cross-engine', async ({ page, browserName }) => {
    await page.goto(HOME);
    expect(await page.locator('svg.sketch [data-part]').count()).toBeGreaterThan(15);
    await scrollToEnd(page);
    // Chromium plays every sketch it passed to the end. Where the parts are scrubbed (WebKit) a
    // sketch that is still on screen may be mid-way, so only those above the viewport count there.
    const passedOnly = browserName !== 'chromium';
    await expect.poll(() => movedParts(page, passedOnly), { timeout: 12_000 }).toEqual([]);
    // Nothing is left running: the page is at rest.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document
              .getAnimations()
              .filter((a) => a.playState === 'running' && a.timeline instanceof DocumentTimeline)
              .filter((a) => (a.effect as KeyframeEffect | null)?.target?.closest('svg.sketch')).length,
        ),
      )
      .toBe(0);
  });
});

test.describe('the opening cabinet (Home teaser)', () => {
  const names = ['links', 'rechts', 'oben', 'unten'] as const;
  /** Scrolls the teaser sketch to `share` of its way through the viewport (0 = entering, 1 = gone). */
  async function scrub(page: Page, share: number) {
    await page.locator('[data-assemble] svg.sketch').evaluate((svg, p) => {
      const box = svg.getBoundingClientRect();
      const top = box.top + window.scrollY - window.innerHeight + p * (window.innerHeight + box.height);
      window.scrollTo({ top, behavior: 'instant' });
    }, share);
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(undefined)))),
    );
  }
  /** How far each part is from the exploded drawing, towards the closed cabinet: 0 = open, 50 = closed. */
  async function closed(page: Page): Promise<number[]> {
    const frame = await now(page.locator('[data-assemble] svg.sketch'));
    expect(frame.together, 'the two passes of a side move as one').toBe(true);
    const { links, rechts, oben, unten } = frame.parts as Record<(typeof names)[number], Pose>;
    // The sides close along x, top and bottom along y; nothing leaves its construction line.
    expect([links.y, rechts.y, oben.x, unten.x]).toEqual([0, 0, 0, 0]);
    return [links.x, 0 - rechts.x, oben.y, 0 - unten.y];
  }

  test('is closed before its range, opens with the scroll and is open after it', async ({ page }) => {
    await page.goto(HOME);
    const sketch = page.locator('[data-assemble] svg.sketch');
    await expect(sketch).toHaveCount(1);
    for (const name of names) expect(await sketch.locator(`[data-part="${name}"]`).count()).toBeGreaterThan(0);

    await scrub(page, 0.15);
    expect(await closed(page)).toEqual([50, 50, 50, 50]);

    await scrub(page, 0.4);
    const half = await closed(page);
    expect(new Set(half.map((n) => n.toFixed(3))).size, 'all four parts are equally far').toBe(1);
    expect(half[0]).toBeGreaterThan(5);
    expect(half[0]).toBeLessThan(45);

    await scrub(page, 0.62);
    expect(await closed(page)).toEqual([0, 0, 0, 0]);
    expect(await movedParts(page)).not.toContain(expect.stringMatching(/^(links|rechts|oben|unten):/));

    // Scrubbed, not played: scrolling back closes it again.
    await scrub(page, 0.15);
    expect(await closed(page)).toEqual([50, 50, 50, 50]);
  });

  test('closes while the CTA is hovered and opens when the pointer leaves', async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer hover: desktop only');
    await page.goto(HOME);
    const cta = page.locator('[data-assemble] a.btn');
    for (const share of [0.62, 0.4]) {
      await scrub(page, share);
      const open = await closed(page);
      await cta.hover();
      // Whatever the scroll has opened is closed again: exactly the closed cabinet, never beyond.
      await expect.poll(() => closed(page)).toEqual([50, 50, 50, 50]);
      await page.mouse.move(2, 400);
      await expect.poll(() => closed(page)).toEqual(open);
    }
  });

  test('the closing is a transition that passes through the positions in between', async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer hover: desktop only');
    await page.goto(HOME);
    await scrub(page, 0.62);
    await page.locator('[data-assemble] a.btn').hover();
    const frames = await record(page.locator('[data-assemble] svg.sketch'), 600);
    const xs = frames.map((f) => part(f, 'links').x);
    expect(
      xs.some((x) => x > 5 && x < 45),
      `positions: ${xs.map((x) => x.toFixed(1)).join(' ')}`,
    ).toBe(true);
    expect(xs.at(-1)).toBe(50);
    expect(Math.max(...xs), 'no overshoot past the closed cabinet').toBeLessThanOrEqual(50);
  });

  test('closes while the CTA has keyboard focus and opens on blur', async ({ page }) => {
    await page.goto(HOME);
    await scrub(page, 0.62);
    expect(await closed(page)).toEqual([0, 0, 0, 0]);
    const cta = page.locator('[data-assemble] a.btn');
    await cta.evaluate((a: HTMLElement) => a.focus({ preventScroll: true }));
    await expect(cta).toBeFocused();
    await expect.poll(() => closed(page)).toEqual([50, 50, 50, 50]);
    await cta.evaluate((a: HTMLElement) => a.blur());
    await expect.poll(() => closed(page)).toEqual([0, 0, 0, 0]);
  });
});

test.describe('service cards at work', () => {
  /** Where each part stands on a card at work (§3 table). */
  const AT_WORK: Record<string, Pose> = {
    tuer: { x: 0, y: 0, scaleX: -1, rotate: 0 },
    fluegel: { x: 0, y: 0, scaleX: 0.7, rotate: 0 },
    blatt: { x: 0, y: 0, scaleX: 0.7, rotate: 0 },
    stab: { x: 0, y: -5, scaleX: 1, rotate: 0 },
    diele: { x: -6, y: 12, scaleX: 1, rotate: 0 },
    gesims: { x: 0, y: -4, scaleX: 1, rotate: 0 },
  };
  const REST: Pose = { x: 0, y: 0, scaleX: 1, rotate: 0 };
  /** Parts that are (or carry) the red pass. */
  const RED_PARTS = ['stab', 'diele', 'gesims'];
  const rounded = (p: Pose) => ({
    x: +p.x.toFixed(2),
    y: +p.y.toFixed(2),
    scaleX: +p.scaleX.toFixed(2),
    rotate: p.rotate,
  });

  test('hovering redraws the red pass, leaving does not', async ({ page, isMobile }) => {
    test.skip(isMobile, 'pointer hover: desktop only');
    await page.goto(HOME);
    // Treppen has no moving part: the redraw alone.
    const card = page.locator('.service-card', { has: page.locator('a[href$="leistungen/treppen/"]') });
    await centre(card);
    await drawn(card);

    await card.hover();
    const redraw = await record(card, 1300);
    const offsets = redraw.map((f) => f.red);
    const trace = offsets.map((o) => o.toFixed(2)).join(' ');
    expect(Math.max(...offsets), `starts from an empty line: ${trace}`).toBeGreaterThan(0.9);
    expect(
      offsets.some((o) => o > 0.2 && o < 0.8),
      `is drawn over time: ${trace}`,
    ).toBe(true);
    for (let i = 1; i < offsets.length; i++) {
      expect(offsets[i], `only ever draws forward: ${trace}`).toBeLessThanOrEqual((offsets[i - 1] as number) + 0.001);
    }
    expect(offsets.at(-1), `ends drawn: ${trace}`).toBe(0);
    expect(
      redraw.every((f) => f.black === 0),
      'the other passes stay as they are',
    ).toBe(true);

    await page.mouse.move(2, 400);
    const leave = await record(card, 1100);
    expect(Math.max(...leave.map((f) => f.red)), 'no redraw on leave').toBe(0);

    // And again: every hover is a new redraw.
    await card.hover();
    expect(Math.max(...(await record(card, 300)).map((f) => f.red))).toBeGreaterThan(0.5);
  });

  for (const name of Object.keys(AT_WORK)) {
    test(`hovering moves ${name} to work, leaving moves it back`, async ({ page, isMobile }) => {
      test.skip(isMobile, 'pointer hover: desktop only');
      await page.goto(HOME);
      const card = cardWith(page, name);
      await centre(card);
      await drawn(card);

      await card.hover();
      const frames = await record(card, 1300);
      expect(
        frames.every((f) => f.together),
        'all groups of the part move as one',
      ).toBe(true);
      const target = AT_WORK[name] as Pose;
      expect(rounded(part(frames.at(-1) as Frame, name))).toEqual(target);
      // A transition, not a jump: some frame lies strictly between rest and work.
      const key = (['scaleX', 'x', 'y'] as const).find((k) => target[k] !== REST[k]) ?? 'x';
      const [lo, hi] = [Math.min(REST[key], target[key]), Math.max(REST[key], target[key])];
      const between = frames
        .map((f) => part(f, name)[key])
        .filter((v) => v > lo + (hi - lo) * 0.1 && v < hi - (hi - lo) * 0.1);
      expect(between.length, `${name}.${key} passes through the middle`).toBeGreaterThan(0);
      expect(Math.max(...frames.map((f) => f.red)), 'the red pass redraws with it').toBeGreaterThan(0.5);
      // A part that is the red pass itself is redrawn first and moves once its outline stands
      // (the dash offset has passed the half); the black parts move at once.
      const moving = frames.find(
        (f) => Math.abs(part(f, name)[key] - REST[key]) > Math.abs(target[key] - REST[key]) * 0.05,
      );
      if (RED_PARTS.includes(name)) expect(moving?.red, `${name} waits for the pencil`).toBeLessThan(0.6);
      else expect(moving?.red, `${name} moves at once`).toBeGreaterThan(0.6);

      await page.mouse.move(2, 400);
      // No such wait on the way back.
      const back = await record(card, 250);
      expect(Math.abs(part(back.at(-1) as Frame, name)[key] - target[key])).toBeGreaterThan(0);
      await expect.poll(async () => rounded(part(await now(card), name))).toEqual(REST);
    });
  }

  test('keyboard focus does what hover does: the part moves, the red pass redraws', async ({ page }) => {
    await page.goto(HOME);
    const card = cardWith(page, 'tuer');
    await centre(card);
    await drawn(card);
    const link = card.locator('a');
    await link.evaluate((a: HTMLElement) => a.focus({ preventScroll: true }));
    await expect(link).toBeFocused();
    const frames = await record(card, 1300);
    expect(Math.max(...frames.map((f) => f.red))).toBeGreaterThan(0.9);
    expect(frames.at(-1)?.red).toBe(0);
    expect(rounded(part(frames.at(-1) as Frame, 'tuer'))).toEqual(AT_WORK['tuer']);
    await link.evaluate((a: HTMLElement) => a.blur());
    const after = await record(card, 900);
    expect(Math.max(...after.map((f) => f.red)), 'no redraw on blur').toBe(0);
    expect(rounded(part(after.at(-1) as Frame, 'tuer'))).toEqual(REST);
  });

  test('the door swings: its width passes through zero at the hinge, nothing else changes', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'pointer hover: desktop only');
    await page.goto(HOME);
    const card = cardWith(page, 'tuer');
    await centre(card);
    await drawn(card);
    await card.hover();
    const frames = await record(card, 800);
    const widths = frames.map((f) => part(f, 'tuer').scaleX);
    for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeLessThanOrEqual((widths[i - 1] as number) + 0.001);
    expect(widths.some((w) => w > 0.1 && w < 0.9)).toBe(true);
    expect(widths.some((w) => w < -0.1 && w > -0.9)).toBe(true);
    expect(frames.every((f) => part(f, 'tuer').x === 0 && part(f, 'tuer').y === 0)).toBe(true);
    // The hinge line (x = 75 in the viewBox) stays where it is while the leaf turns.
    const origin = await card.locator('[data-part="tuer"]').evaluate((g) => getComputedStyle(g).transformOrigin);
    expect(origin.startsWith('75px')).toBe(true);
  });

  test('a touch screen has no hover: the sticky :hover moves nothing', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch emulation only');
    await page.goto(HOME);
    const card = cardWith(page, 'tuer');
    await centre(card);
    await drawn(card);
    await card.hover();
    const frames = await record(card, 500);
    expect(frames.every((f) => f.red === 0 && part(f, 'tuer').scaleX === 1)).toBe(true);
  });
});

test.describe('process sketches: once, in view, after the drawing is there', () => {
  // Each sketch on its own page load: a part that has played does not play again.
  const process = (page: Page, name: string) => sketchWith(page, name, '.process');
  /** The frame in which `name` first leaves its start pose. */
  const firstMove = (frames: Frame[], name: string, key: keyof Pose) =>
    frames.find((f) => Math.abs(part(f, name)[key] - part(frames[0] as Frame, name)[key]) > 0.05);

  test('Montage: the van waits for the drawing, pulls up, then the bubble swings and settles', async ({ page }) => {
    await page.goto(HOME);
    const sketch = process(page, 'bus');
    // Below the fold the animation is pending on its first keyframe.
    const pending = await now(sketch);
    expect(part(pending, 'bus').x).toBe(10);
    expect(part(pending, 'libelle').x).toBe(-2);
    expect(pending.together).toBe(true);

    await centre(sketch);
    const frames = await record(sketch, 4800);
    const start = firstMove(frames, 'bus', 'x');
    expect(start, 'the van moves').toBeDefined();
    expect([start?.black, start?.red], 'the drawing is there before the van moves').toEqual([0, 0]);
    const van = frames.map((f) => part(f, 'bus').x);
    for (let i = 1; i < van.length; i++)
      expect(van[i], 'one way only, no bounce').toBeLessThanOrEqual((van[i - 1] as number) + 0.001);

    const bubbleStart = firstMove(frames, 'libelle', 'x');
    expect(part(bubbleStart as Frame, 'bus').x, 'the van has all but stopped when the bubble starts').toBeLessThan(1);
    const bubble = frames.map((f) => part(f, 'libelle').x);
    expect(Math.max(...bubble), 'the bubble swings past the middle').toBeGreaterThan(0.5);
    expect(Math.max(...bubble)).toBeLessThanOrEqual(1);
    expect(Math.min(...bubble.slice(bubble.indexOf(Math.max(...bubble)))), 'and back').toBeLessThan(-0.2);
    expect(
      frames.every((f) => f.together),
      'both groups of the van move as one',
    ).toBe(true);

    const end = frames.at(-1) as Frame;
    expect([part(end, 'bus').x, part(end, 'libelle').x]).toEqual([0, 0]);

    // Once: out of view and back, nothing moves again.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(100);
    await centre(sketch);
    const again = await record(sketch, 700);
    expect(
      again.every((f) => part(f, 'bus').x === 0 && part(f, 'libelle').x === 0 && f.red === 0 && f.black === 0),
    ).toBe(true);
  });

  test('Beratung: the folding rule unfolds around its joint after the drawing is there', async ({ page }) => {
    await page.goto(HOME);
    const sketch = process(page, 'zollstock');
    expect(part(await now(sketch), 'zollstock').rotate).toBe(80);
    await centre(sketch);
    const frames = await record(sketch, 3400);
    const start = firstMove(frames, 'zollstock', 'rotate');
    expect([start?.black, start?.red]).toEqual([0, 0]);
    const angles = frames.map((f) => part(f, 'zollstock').rotate);
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeLessThanOrEqual((angles[i - 1] as number) + 0.001);
    expect(angles.at(-1)).toBe(0);
    expect(frames.every((f) => part(f, 'zollstock').x === 0 && part(f, 'zollstock').y === 0)).toBe(true);
    const origin = await sketch.locator('[data-part="zollstock"]').evaluate((g) => getComputedStyle(g).transformOrigin);
    expect(origin, 'the joint of the rule').toBe('60px 58px');
  });

  test('Entwurf: the pencil travels with the head of the red line', async ({ page }) => {
    await page.goto(HOME);
    const sketch = process(page, 'bleistift');
    expect(part(await now(sketch), 'bleistift').x).toBe(-36);
    await centre(sketch);
    const frames = await record(sketch, 3200);
    // The line runs from x = 24 to x = 60; the dash uncovers 54 units of path per unit of offset.
    const travelling = frames.filter((f) => part(f, 'bleistift').x > -35 && part(f, 'bleistift').x < -1);
    expect(travelling.length).toBeGreaterThan(5);
    for (const f of travelling) {
      const head = 24 + Math.min(36, 54 * (1 - f.red));
      const tip = 60 + part(f, 'bleistift').x;
      expect(
        Math.abs(tip - head),
        `tip ${tip.toFixed(1)} vs line ${head.toFixed(1)} at ${f.t.toFixed(0)} ms`,
      ).toBeLessThan(2);
      expect(f.black, 'the sheet is drawn before the pencil moves').toBe(0);
    }
    // Before the line starts the pencil waits at its beginning; it never runs ahead of a line that is not there.
    expect(frames.filter((f) => f.red > 1).every((f) => part(f, 'bleistift').x === -36)).toBe(true);
    const end = frames.at(-1) as Frame;
    expect([part(end, 'bleistift').x, end.red]).toEqual([0, 0]);
  });

  test('Fertigung: one push of the plane, then the red shaving', async ({ page }) => {
    await page.goto(HOME);
    const sketch = process(page, 'hobel');
    expect(part(await now(sketch), 'hobel').x).toBe(-18);
    await centre(sketch);
    const frames = await record(sketch, 4300);
    const start = firstMove(frames, 'hobel', 'x');
    expect(start?.black, 'bench and plane are drawn before the push').toBe(0);
    const push = frames.map((f) => part(f, 'hobel').x);
    for (let i = 1; i < push.length; i++)
      expect(push[i], 'one push, no return').toBeGreaterThanOrEqual((push[i - 1] as number) - 0.001);
    // While the plane is under way the shaving is not there yet.
    expect(frames.filter((f) => part(f, 'hobel').x < -0.5).every((f) => f.red > 1)).toBe(true);
    expect(
      frames.some((f) => f.red > 0.2 && f.red < 0.8 && part(f, 'hobel').x === 0),
      'then it curls off',
    ).toBe(true);
    const end = frames.at(-1) as Frame;
    expect([part(end, 'hobel').x, end.red]).toEqual([0, 0]);
  });

  test('Pflege: the rag wipes twice and comes back to where it lay', async ({ page }) => {
    await page.goto(HOME);
    const sketch = process(page, 'lappen');
    // Its start is its place: nothing to hide while the drawing is pending.
    expect(part(await now(sketch), 'lappen')).toEqual({ x: 0, y: 0, scaleX: 1, rotate: 0 });
    await centre(sketch);
    const frames = await record(sketch, 4300);
    const xs = frames.map((f) => part(f, 'lappen').x);
    const start = frames.find((f) => Math.abs(part(f, 'lappen').x) > 0.05);
    expect([start?.black, start?.red], 'the rag is drawn before it wipes').toEqual([0, 0]);
    // Two strokes: the rag reaches the far end twice, with a return in between.
    const far = xs.map((x, i) => (x > 4.5 ? i : -1)).filter((i) => i >= 0);
    expect(far.length).toBeGreaterThan(1);
    const between = xs.slice(far[0], far.at(-1));
    expect(Math.min(...between), `strokes: ${xs.map((x) => x.toFixed(1)).join(' ')}`).toBeLessThan(0);
    expect(xs.at(-1)).toBe(0);
  });
});
