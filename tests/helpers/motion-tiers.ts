// The engine tiers of content motion as the e2e tests see them (docs/design-system.md §6).
import { expect, test, type Page } from '@playwright/test';

/** The gate of the triggered tier, exactly as motion.css writes it. */
export const TRIGGERED =
  '(animation-trigger: --t play-once) and (timeline-trigger: --t view() entry min(1%, 1px)) and (corner: 0)';

/** Below this, Chrome crashes on triggers in size containers; `(corner: 0)` keeps it out (§10). */
const FIRST_CHROME = 160;

/** Whether this engine is in the triggered tier. */
export const supportsTriggers = (page: Page) => page.evaluate((condition) => CSS.supports(condition), TRIGGERED);

/**
 * For tests of the triggered tier: skips them in engines that are not in it. For Chromium the version
 * decides what is right, so neither a broken gate nor one that lets a crashing Chrome in goes unnoticed.
 */
export async function requireTriggers(page: Page) {
  const supported = await supportsTriggers(page);
  const browser = page.context().browser()!;
  if (browser.browserType().name() === 'chromium') {
    const version = browser.version();
    expect(supported, `Chromium ${version} in the triggered tier`).toBe(Number.parseInt(version) >= FIRST_CHROME);
  }
  test.skip(!supported, 'this engine is not in the triggered tier');
}

/** After a jump Chrome 160 and 161 start a triggered animation one to three frames later. */
const STEP_FRAMES = 6;

/**
 * Scrolls through the whole page in steps of 60 % of the window (instant, whatever `scroll-behavior`
 * says) and rests a few frames at every step, the last one included. Moving on faster is a jump over
 * the content, which by design stays pending until it is scrolled to (§6 "Engine tiers").
 */
export const scrollThrough = (page: Page) =>
  page.evaluate(async (frames) => {
    const rest = async () => {
      for (let i = 0; i < frames; i++) await new Promise((next) => requestAnimationFrame(next));
    };
    const bottom = () => document.documentElement.scrollHeight - window.innerHeight;
    for (let y = 0; y < bottom(); y += window.innerHeight * 0.6) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await rest();
    }
    window.scrollTo({ top: bottom(), behavior: 'instant' });
    await rest();
  }, STEP_FRAMES);
