import { expect, test, type Page } from '@playwright/test';
import type * as Paint from '../harness/paint';

/** These import source files straight into the page, so they use the development server. */
test.use({ baseURL: 'http://localhost:4180' });
test.beforeEach(({ page }, { project }) => {
  test.skip(project.name !== 'desktop', 'Pixels do not depend on the screen size');
  return page.goto('/tests/harness/blank.html').then(() => undefined);
});

const run = <K extends keyof typeof Paint>(page: Page, name: K) =>
  page.evaluate(async (fn) => {
    const path = '/tests/harness/paint.ts';
    return ((await import(path)) as Record<string, () => unknown>)[fn]();
  }, name) as Promise<ReturnType<(typeof Paint)[K]>>;

test('no transition ever shows an empty edge', async ({ page }) => {
  // The clips are pure white (255). Mirrored edges may dim by a fifth, on purpose.
  expect(await run(page, 'darkestPixel')).toBeGreaterThan(195);
});

test('clips appear the right way up and not mirrored', async ({ page }) => {
  expect(await run(page, 'cornersAtRest')).toEqual([
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 0],
  ]);
});

test('a frame is identical however you arrive at it', async ({ page }) => {
  expect(await run(page, 'repeatsExactly')).toBe(true);
});

test('the flash brightens skin without bleaching it or changing its color', async ({ page }) => {
  for (const { before, during } of await run(page, 'skinUnderFlash')) {
    const [r, g, b] = during;
    expect(r + g + b).toBeGreaterThan(before[0] + before[1] + before[2]);
    // Still warm, still in the same order, and with detail left in the highlights.
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(r - b).toBeGreaterThan(0.6 * (before[0] - before[2]));
    expect(r).toBeLessThan(254);
  }
});
