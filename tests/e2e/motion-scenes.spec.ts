import { expect, test, type Page } from '@playwright/test';

// The two scroll-scrubbed scenes (docs/design-system.md §3 "Sketch → photo", §6 "Scenes", §8):
// the straight-edge wipe on its pinned stage on Home, and the growing tree rings on /ueber-uns/.
// Navigate relative to baseURL; the base path contains a dot.

const STAGE = 'section[aria-labelledby="entwurf-title"]';

/** Scroll-driven animations follow the scroll position a frame later. */
const settle = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), Math.round(y));
  await settle(page);
};

const open = async (page: Page, path: string) => {
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
};

/** Whether this engine runs the scenes tier at all (Chrome, Edge, Safari 26+, Firefox 159+). */
const hasScenes = (page: Page) =>
  page.evaluate(() => CSS.supports('animation-timeline: view()') && CSS.supports('timeline-scope: --a'));

const overflowX = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

interface Wipe {
  /** The stage: document offset, height, and whether its content sticks. */
  top: number;
  height: number;
  position: string;
  viewport: number;
  /** The sticky offset below the header (`--header-sticky-h`) in px. */
  header: number;
  /** Layers: computed display of the clipping wrapper, generated content of the edge. */
  cut: string;
  edge: string;
  /** Left border of the visible drawing, as a share of the photo's width: 0 = all drawing, 1 = all photo. */
  cutAt: number;
  /** Position of the edge on the same scale, and its length (0 = retracted, 1 = full). */
  edgeAt: number;
  edgeLength: number;
  /** How far the drawing itself has moved against the photo, in px. It must stand still. */
  drift: number;
  /** Box of the sticky content, the figure, the photo and the text, in viewport px. */
  split: { top: number; bottom: number; height: number };
  figure: { top: number; bottom: number; left: number; right: number };
  photo: { top: number; bottom: number; left: number; right: number; width: number; height: number };
  text: { top: number; bottom: number };
}

const wipe = (page: Page): Promise<Wipe> =>
  page.evaluate((sel) => {
    const stage = document.querySelector<HTMLElement>(sel)!;
    const q = (s: string) => stage.querySelector<HTMLElement>(s)!;
    const split = q('.split');
    const figure = q('.sketch-photo');
    const photo = q('.sketch-photo__img').getBoundingClientRect();
    const cutStyle = getComputedStyle(q('.sketch-photo__cut'));
    const edgeStyle = getComputedStyle(figure, '::after');
    const rect = stage.getBoundingClientRect();
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    // The transforms come from the running animations; without them the layers are not displayed.
    const cut = q('.sketch-photo__cut').getBoundingClientRect();
    const sketch = q('.sketch-photo__sketch').getBoundingClientRect();
    // The edge is a pseudo-element without a box to measure: read the x part of its `translate`,
    // `<n>px` or `calc(<n>% - <n>px)` with % of its own width (the photo's), and its `scale`.
    const x = /^calc\(([^)]*)\)|^(\S+)/.exec(edgeStyle.translate)?.slice(1).find(Boolean) ?? '0px';
    const percent = Number(/(-?[\d.]+)%/.exec(x)?.[1] ?? 0);
    const px = Number(/(-?[\d.]+)px/.exec(x.replace(/([-+]) /, '$1'))?.[1] ?? 0);
    const edgeX = px + (percent / 100) * photo.width;
    const edgeScale = edgeStyle.scale === 'none' ? [1, 1] : edgeStyle.scale.split(' ').map(Number);
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;block-size:var(--header-sticky-h)';
    document.body.append(probe);
    const header = probe.getBoundingClientRect().height;
    probe.remove();
    return {
      top: rect.top + scrollY,
      height: rect.height,
      position: getComputedStyle(split).position,
      viewport: innerHeight,
      header,
      cut: cutStyle.display,
      edge: edgeStyle.content,
      cutAt: photo.width ? (cut.left - photo.left) / photo.width : 0,
      edgeAt: photo.width ? edgeX / photo.width : 0,
      edgeLength: edgeScale[1] ?? edgeScale[0] ?? 1,
      drift: sketch.width ? sketch.left - photo.left : 0,
      split: box(split),
      figure: box(q('.split__media')),
      photo: box(q('.sketch-photo__img')),
      text: box(q('.split__text')),
    };
  }, STAGE);

/** Scrolls to a share of the pinned stretch: 0 = the content starts to stick, 1 = it lets go. */
const pinAt = async (page: Page, share: number) => {
  const { top, height, viewport, header } = await wipe(page);
  await scrollTo(page, top - header + (height - (viewport - header)) * share);
};

interface Tree {
  /** One entry per year, inside out. */
  years: {
    year: number;
    /** The milestone (1-based) whose group the year belongs to. */
    group: number;
    visible: boolean;
    /** The size the ring is drawn at, against its full size: 1 = grown. */
    grown: number;
    animated: boolean;
  }[];
  figure: { top: number; bottom: number; height: number };
  listTop: number;
  viewport: number;
  header: number;
}

const tree = (page: Page): Promise<Tree> =>
  page.evaluate(() => {
    const figure = document.querySelector<HTMLElement>('.jahresringe__rings')!;
    const svg = figure.querySelector<SVGSVGElement>('svg.rings')!;
    // Read from the transforms, not from the boxes: Firefox counts the stroke into an SVG client rect.
    const full = svg.getScreenCTM()!.a;
    let group = 0;
    const years = [...svg.querySelectorAll<SVGGElement>('[data-year]')].map((g) => {
      group = Number(g.dataset['milestone'] ?? group);
      const path = g.querySelector<SVGPathElement>(':scope > g > path')!;
      return {
        year: Number(g.dataset['year']),
        group,
        visible: getComputedStyle(path).visibility === 'visible',
        grown: path.getScreenCTM()!.a / full,
        animated: getComputedStyle(g).animationName !== 'none',
      };
    });
    const rect = figure.getBoundingClientRect();
    return {
      years,
      figure: { top: rect.top, bottom: rect.bottom, height: rect.height },
      listTop: document.querySelector('.jahresringe__list')!.getBoundingClientRect().top,
      viewport: innerHeight,
      header: document.querySelector('.site-header')!.getBoundingClientRect().bottom,
    };
  });

/** Computed `content` of a pseudo-element that is not generated. */
const NO_PSEUDO = /^(?:none|normal)$/;

const GROWN = 0.01;
const allGrown = (t: Tree) => t.years.every((y) => y.visible && Math.abs(y.grown - 1) < GROWN);

/** Scrolls so that the top of the n-th milestone (1-based) is `px` above the line it has to cross. */
const milestonePast = async (page: Page, n: number, px: number) => {
  const y = await page.evaluate((index) => {
    const item = document.querySelector<HTMLElement>(`.jahresringe__item:nth-child(${index})`)!;
    const insets = getComputedStyle(item).getPropertyValue('view-timeline-inset').split(' ');
    const inset = Number.parseFloat(insets.at(-1) ?? '0') / 100;
    return item.getBoundingClientRect().top + scrollY - innerHeight * (1 - inset);
  }, n);
  await scrollTo(page, y + px);
};

test.describe('scenes at rest: reduced motion @cross-engine', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Home shows the photo only, in a section of natural height', async ({ page }) => {
    await open(page, '');
    const w = await wipe(page);
    expect(w.cut, 'pencil layer').toBe('none');
    expect(w.edge, 'straight edge').toMatch(NO_PSEUDO);
    await expect(page.locator(`${STAGE} .sketch-photo__sketch`)).toBeHidden();
    await expect(page.locator(`${STAGE} .sketch-photo__img`)).toBeVisible();
    expect(w.position, 'content is not pinned').not.toBe('sticky');
    expect(Math.abs(w.height - 1.8 * w.viewport), 'section is not 180svh tall').toBeGreaterThan(50);
    expect(w.height).toBeLessThan(w.split.height + 400);
  });

  test('/ueber-uns/ shows every ring, full-grown and still', async ({ page }) => {
    await open(page, 'ueber-uns/');
    const t = await tree(page);
    expect(t.years.length).toBeGreaterThan(10);
    expect(allGrown(t)).toBe(true);
    expect(t.years.filter((y) => y.animated)).toEqual([]);
    await page.locator('.jahresringe__list').scrollIntoViewIfNeeded();
    expect(allGrown(await tree(page))).toBe(true);
  });
});

test.describe('scenes at rest: engines without view timelines @cross-engine', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('Home shows the photo only, /ueber-uns/ every ring', async ({ page }) => {
    await open(page, '');
    test.skip(await hasScenes(page), 'this engine runs the scenes');
    const w = await wipe(page);
    expect(w.cut, 'pencil layer').toBe('none');
    expect(w.edge, 'straight edge').toMatch(NO_PSEUDO);
    expect(w.position, 'content is not pinned').not.toBe('sticky');
    expect(Math.abs(w.height - 1.8 * w.viewport), 'section is not 180svh tall').toBeGreaterThan(50);
    await open(page, 'ueber-uns/');
    const t = await tree(page);
    expect(allGrown(t)).toBe(true);
    expect(t.years.filter((y) => y.animated)).toEqual([]);
  });
});

test.describe('the finished picture in every engine @cross-engine', () => {
  test.use({ reducedMotion: 'no-preference' });

  // On a phone the figure leaves the screen before the milestones arrive, so the tree has to be complete
  // while it is in the middle of the window, also in engines without math in `animation-range`.
  test('on a phone the tree is complete while the figure is in the middle of the window', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'ueber-uns/');
    await page.evaluate(() => {
      document.querySelector('.jahresringe__rings')!.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await settle(page);
    await expect.poll(async () => allGrown(await tree(page))).toBe(true);
  });

  // The growth rests on the SVG `transform` attribute being the value a CSS animation returns to.
  // Whatever an engine makes of that, a reader who has scrolled past must see the whole tree.
  test('past the milestones the tree is complete, past the stage the photo is alone', async ({ page }) => {
    await open(page, 'ueber-uns/');
    const end = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < end; y += 400) await scrollTo(page, y);
    await expect.poll(async () => allGrown(await tree(page))).toBe(true);

    await open(page, '');
    const w = await wipe(page);
    await scrollTo(page, w.top + w.height);
    if (await hasScenes(page)) {
      await expect.poll(async () => (await wipe(page)).cutAt).toBeGreaterThan(0.999);
      expect((await wipe(page)).edgeLength).toBeLessThan(0.001);
    }
    await expect(page.locator(`${STAGE} .sketch-photo__img`)).toHaveCSS('opacity', '1');
  });
});

test.describe('the straight-edge wipe on Home', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('drawing at the start, both in the middle, the photo alone at the end', async ({ page }) => {
    await open(page, '');
    test.skip(!(await hasScenes(page)), 'needs view timelines');
    expect((await wipe(page)).position).toBe('sticky');

    // Start: the stage has just begun to stick. The drawing covers the photo; no edge yet.
    await pinAt(page, 0);
    let w = await wipe(page);
    expect(w.cut).toBe('block');
    expect(w.cutAt, 'drawing covers the photo').toBeCloseTo(0, 3);
    expect(w.edgeLength, 'edge not drawn yet').toBeCloseTo(0, 3);
    expect(Math.abs(w.drift)).toBeLessThan(1);

    // The edge draws itself in before it moves.
    await pinAt(page, 0.15);
    w = await wipe(page);
    expect(w.cutAt, 'still all drawing').toBeCloseTo(0, 3);
    expect(w.edgeLength).toBeGreaterThan(0.2);
    expect(w.edgeLength).toBeLessThan(1);

    // Middle: photo left of the edge, drawing right of it, and the drawing has not moved.
    await pinAt(page, 0.45);
    w = await wipe(page);
    expect(w.cutAt).toBeGreaterThan(0.3);
    expect(w.cutAt).toBeLessThan(0.7);
    expect(w.edgeLength, 'edge at full length').toBeCloseTo(1, 3);
    // The line (2 px) always touches the cut: it starts right of it and ends left of it.
    expect((w.cutAt - w.edgeAt) * w.photo.width, 'the edge travels with the cut').toBeGreaterThanOrEqual(-0.01);
    expect((w.cutAt - w.edgeAt) * w.photo.width, 'the edge travels with the cut').toBeLessThanOrEqual(2.01);
    expect(Math.abs(w.drift), 'the drawing stands still').toBeLessThan(1);
    await expect(page.locator(`${STAGE} .sketch-photo__img`)).toHaveCSS('opacity', '1');
    await expect(page.locator(`${STAGE} .sketch-photo__sketch`)).toHaveCSS('opacity', '1');

    // End: still pinned, the photo alone, the edge retracted.
    await pinAt(page, 1);
    w = await wipe(page);
    expect(w.cutAt, 'drawing cut away').toBeGreaterThan(0.999);
    expect(w.edgeLength, 'edge retracted').toBeCloseTo(0, 3);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });

  test('the stage pins from 40rem window height, not below', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await open(page, '');
    test.skip(!(await hasScenes(page)), 'needs view timelines');
    let w = await wipe(page);
    expect(w.position).toBe('sticky');
    expect(w.height).toBeCloseTo(1.8 * 640, 0);

    await page.setViewportSize({ width: 1280, height: 639 });
    await settle(page);
    w = await wipe(page);
    expect(w.position).not.toBe('sticky');
    expect(w.height, 'natural height').toBeLessThan(900);

    // Unpinned, the wipe still runs, on the figure's own timeline.
    await scrollTo(page, w.top - 639);
    expect((await wipe(page)).cutAt).toBeCloseTo(0, 3);
    await scrollTo(page, w.top + w.height);
    w = await wipe(page);
    expect(w.cutAt).toBeGreaterThan(0.999);
    expect(w.edgeLength).toBeCloseTo(0, 3);
  });

  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
    [1920, 640],
    [320, 640],
    [768, 1024],
  ] as const) {
    test(`the stage holds its content at ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, '');
      test.skip(!(await hasScenes(page)), 'needs view timelines');
      for (const share of [0, 0.5, 1]) {
        await pinAt(page, share);
        const w = await wipe(page);
        const at = `at ${share * 100} % of the pinned stretch`;
        expect(w.position).toBe('sticky');
        expect(w.split.top, `sticks below the header ${at}`).toBeCloseTo(w.header, 0);
        expect(w.split.height, `content is not taller than the stage ${at}`).toBeLessThanOrEqual(
          height - w.header + 0.5,
        );
        for (const box of [w.figure, w.text]) {
          expect(box.top, at).toBeGreaterThanOrEqual(w.header);
          expect(box.bottom, at).toBeLessThanOrEqual(height);
        }
        // The crop marks are the figure's background: they stay on the photo when it is sized by height.
        const pads = [
          w.photo.left - w.figure.left,
          w.photo.top - w.figure.top,
          w.figure.right - w.photo.right,
          w.figure.bottom - w.photo.bottom,
        ];
        for (const pad of pads) expect(Math.abs(pad - pads[0]!), `frame padding ${pads.join(' / ')}`).toBeLessThan(1);
        expect(pads[0]).toBeGreaterThan(8);
        expect(w.photo.height, 'photo is at most 65svh tall').toBeLessThanOrEqual(0.65 * height + 1);
        expect(await overflowX(page)).toBeLessThanOrEqual(0);
      }
    });
  }

  test('an anchor into the pinned stage lands on a visible heading, and scrolling shifts no layout', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __shift: number };
      w.__shift = 0;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
            if (!shift.hadRecentInput) w.__shift += shift.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {
        // Engines without the Layout Instability API report no shifts.
      }
    });
    await open(page, '');
    test.skip(!(await hasScenes(page)), 'needs view timelines');
    await page.evaluate(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      location.hash = '#entwurf-title';
    });
    await settle(page);
    const w = await wipe(page);
    const heading = await page.locator('#entwurf-title').boundingBox();
    expect(heading).not.toBeNull();
    expect(heading!.y, 'below the sticky header').toBeGreaterThanOrEqual(w.header);
    expect(heading!.y + heading!.height, 'inside the window').toBeLessThanOrEqual(w.viewport);

    // The stage is laid out in CSS alone: pinning and the wipe move nothing else.
    const before = await page.evaluate(() => (window as unknown as { __shift: number }).__shift);
    for (const share of [-0.3, 0, 0.25, 0.5, 0.75, 1, 1.2]) await pinAt(page, share);
    await page.waitForTimeout(100);
    const after = await page.evaluate(() => (window as unknown as { __shift: number }).__shift);
    expect(after - before).toBeLessThan(0.001);
  });
});

test.describe('scenes on paper', () => {
  test.use({ reducedMotion: 'no-preference' });
  test.skip(({ browserName }) => browserName !== 'chromium', 'print emulation checked in Chromium');

  test('print shows the photo in a section of natural height, and the whole tree', async ({ page }) => {
    await open(page, '');
    await page.emulateMedia({ media: 'print' });
    const w = await wipe(page);
    expect(w.position, 'content is not pinned').not.toBe('sticky');
    expect(w.height).toBeLessThan(w.split.height + 100);
    await expect(page.locator(`${STAGE} .sketch-photo__sketch`)).toBeHidden();
    await expect(page.locator(`${STAGE} .sketch-photo__img`)).toBeVisible();
    // Whatever is left of the edge has no length.
    expect(w.edge === 'none' || w.edgeLength === 0, `edge ${w.edge}, length ${w.edgeLength}`).toBe(true);

    await open(page, 'ueber-uns/');
    await page.emulateMedia({ media: 'print' });
    const t = await tree(page);
    expect(allGrown(t)).toBe(true);
    expect(t.years.filter((y) => y.animated)).toEqual([]);
  });
});

test.describe('the growing tree rings on /ueber-uns/', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('beside the list, each milestone grows its own years', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, 'ueber-uns/');
    test.skip(!(await hasScenes(page)), 'needs view timelines');

    // Before the first milestone reaches the line: only the pith.
    await milestonePast(page, 1, -40);
    let t = await tree(page);
    expect(
      t.years.filter((y) => y.visible),
      'only the pith at the start',
    ).toEqual([]);
    expect(t.figure.top, 'the figure is on screen by then').toBeLessThan(t.viewport);

    const groups = [...new Set(t.years.map((y) => y.group))];
    expect(groups.length).toBeGreaterThan(2);
    for (const group of groups.slice(1)) {
      // Just before its milestone: its years are absent, the tree ends with the group before.
      await milestonePast(page, group, -8);
      t = await tree(page);
      expect(
        t.years.filter((y) => y.group >= group && y.visible),
        `group ${group} before its turn`,
      ).toEqual([]);
      const before = groups[groups.indexOf(group) - 1];
      expect(t.years.filter((y) => y.group === before).some((y) => y.visible)).toBe(true);
      // Well past it: the group is complete.
      await milestonePast(page, group, 360);
      t = await tree(page);
      const own = t.years.filter((y) => y.group <= group);
      expect(
        own.filter((y) => !y.visible || Math.abs(y.grown - 1) > GROWN),
        `group ${group} after its turn`,
      ).toEqual([]);
    }
    expect(allGrown(t)).toBe(true);
  });

  test('a year appears on the ring before it and moves out, never ahead of it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, 'ueber-uns/');
    test.skip(!(await hasScenes(page)), 'needs view timelines');
    /** The visible rings, inside out: drawn width and full-grown width. */
    const rings = () =>
      page.evaluate(() => {
        const svg = document.querySelector<SVGSVGElement>('svg.rings')!;
        const unit = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
        // The years are nested, so the paths come in document order from the bark inwards.
        return [...svg.querySelectorAll<SVGPathElement>('[data-year] > g > path')]
          .reverse()
          .filter((p) => getComputedStyle(p).visibility === 'visible')
          .map((p) => ({ width: p.getBoundingClientRect().width, full: p.getBBox().width * unit }));
      });
    // Through the turn of the third milestone, in steps of 12 px of scroll.
    await milestonePast(page, 3, -12);
    let seen = (await rings()).length;
    let joined = 0;
    for (let px = 0; px <= 240; px += 12) {
      await milestonePast(page, 3, px);
      const now = await rings();
      // Whole rings in their order at every stop: none ahead of the ring before it.
      for (let i = 1; i < now.length; i++) {
        expect(now[i]!.width, `ring ${i} at ${px}px`).toBeGreaterThanOrEqual(now[i - 1]!.width - 0.01);
      }
      expect(now.length, 'years only ever join').toBeGreaterThanOrEqual(seen);
      expect(now.length - seen, `one year after the other (at ${px}px)`).toBeLessThanOrEqual(1);
      if (now.length > seen) {
        // A year that has just joined is still close to the ring it came from.
        const [before, fresh] = [now.at(-2)!, now.at(-1)!];
        expect(fresh.width - before.width).toBeLessThan(0.4 * (fresh.full - before.full) + 1);
        joined++;
      }
      seen = now.length;
    }
    expect(joined, 'the group has more than one year').toBeGreaterThan(1);
  });

  test('above the list (phones), the whole tree grows while the figure is in view', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'ueber-uns/');
    test.skip(!(await hasScenes(page)), 'needs view timelines');
    const figureTop = await page.evaluate(
      () => document.querySelector('.jahresringe__rings')!.getBoundingClientRect().top + scrollY,
    );
    // Entering at the lower edge: only the pith.
    await scrollTo(page, figureTop - 844 + 4);
    let t = await tree(page);
    expect(t.years.filter((y) => y.visible)).toEqual([]);

    // Half way: an inner part of the tree, whole rings only.
    const cover = 844 + t.figure.height;
    await scrollTo(page, figureTop - 844 + 0.3 * cover);
    t = await tree(page);
    const visible = t.years.filter((y) => y.visible).length;
    expect(visible).toBeGreaterThan(0);
    expect(visible).toBeLessThan(t.years.length);

    // `cover 45%`: complete, with the figure still fully on screen and the list not yet there.
    await scrollTo(page, figureTop - 844 + 0.45 * cover);
    t = await tree(page);
    expect(allGrown(t)).toBe(true);
    expect(t.figure.top).toBeGreaterThanOrEqual(t.header);
    expect(t.figure.bottom).toBeLessThanOrEqual(t.viewport);

    // The rings do not stick: they never lie on the milestones.
    await scrollTo(page, figureTop + t.figure.height + 200);
    t = await tree(page);
    expect(t.figure.bottom).toBeLessThanOrEqual(t.listTop);
    expect(allGrown(t)).toBe(true);
  });
});

test.describe('scenes, layout', () => {
  test.use({ reducedMotion: 'no-preference' });

  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    test(`no horizontal scroll at ${width}px while the scenes run`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, '');
      for (const share of [0, 0.5, 1]) {
        await pinAt(page, share);
        expect(await overflowX(page), `Home, stage at ${share}`).toBeLessThanOrEqual(0);
      }
      await open(page, 'ueber-uns/');
      await page.locator('.jahresringe__list').scrollIntoViewIfNeeded();
      await settle(page);
      expect(await overflowX(page), '/ueber-uns/').toBeLessThanOrEqual(0);
    });
  }
});

test.describe('the process line on a phone', () => {
  test.use({ reducedMotion: 'no-preference' });

  /** The number boxes and the pieces of the line between them, in viewport px. `tip` = how far a piece is drawn. */
  const processLine = (page: Page) =>
    page.evaluate(() => {
      const steps = [...document.querySelectorAll<HTMLElement>('.process__step')];
      const numbers = steps.map((step) => {
        const box = step.querySelector('.process__no')!.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom };
      });
      const pieces = steps.map((step) => {
        const style = getComputedStyle(step, '::before');
        if (style.content === 'none' || style.content === 'normal') return null;
        const top = step.getBoundingClientRect().top + Number.parseFloat(style.top);
        const height = Number.parseFloat(style.height);
        const length = style.scale === 'none' ? 1 : Number.parseFloat(style.scale.split(' ')[1] ?? style.scale);
        return { top, end: top + height, tip: top + height * length };
      });
      return { numbers, pieces };
    });

  test('runs from number to number and ends at the last one @cross-engine', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '');
    // Past the list, so that every piece is drawn and every step has been revealed.
    const end = await page.evaluate(() => {
      const list = document.querySelector('.process__list')!;
      return list.getBoundingClientRect().bottom + scrollY - 200;
    });
    for (let y = end - 1200; y < end; y += 300) await scrollTo(page, y);
    await scrollTo(page, end);
    await expect
      .poll(async () => {
        const { numbers, pieces } = await processLine(page);
        // How far the pieces miss the boxes they connect, start and end, and what is not drawn yet.
        return pieces.map((piece, i) => {
          const next = numbers[i + 1];
          if (!piece) return next ? 'missing' : 'none';
          if (!next) return 'past the last number';
          const off = Math.max(
            Math.abs(piece.top - numbers[i]!.bottom),
            Math.abs(piece.end - next.top),
            Math.abs(piece.end - piece.tip),
          );
          return off <= 1 ? 'ok' : `off by ${off.toFixed(1)} px`;
        });
      })
      .toEqual(['ok', 'ok', 'ok', 'ok', 'none']);
  });

  test('takes the text colour when the system forces its colours', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '');
    const colours = await page.evaluate(() => ({
      text: getComputedStyle(document.body).color,
      canvas: getComputedStyle(document.body).backgroundColor,
      line: getComputedStyle(document.querySelector('.process__step')!, '::before').backgroundColor,
    }));
    expect(colours.text).not.toBe(colours.canvas);
    expect(colours.line).toBe(colours.text);
  });

  test('its tip follows the reader at 70 % of the window height', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '');
    test.skip(!(await hasScenes(page)), 'needs view timelines');
    const row = 844 * 0.7;
    const top = await page.evaluate(() => {
      return document.querySelector('.process__list')!.getBoundingClientRect().top + scrollY;
    });
    for (const px of [150, 420, 700, 980]) {
      // The row lies `px` below the top of the list. The reveal of the steps has to be over: it moves them.
      await scrollTo(page, top + px - row);
      await page.waitForTimeout(500);
      const { numbers, pieces } = await processLine(page);
      for (const [i, piece] of pieces.entries()) {
        if (!piece) continue;
        const expected = Math.min(Math.max(row, piece.top), piece.end);
        expect(Math.abs(piece.tip - expected), `piece ${i + 1} at ${px} px`).toBeLessThanOrEqual(2);
      }
      expect(
        numbers.some((n) => n.top < row),
        'the row is inside the list',
      ).toBe(true);
    }
  });
});
