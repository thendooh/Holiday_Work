import { expect, test, type Page } from '@playwright/test';
import type * as Paint from '../harness/paint';

/** These import source files straight into the page, so they use the development server. */
test.use({ baseURL: 'http://localhost:4180' });
test.beforeEach(({ page }, { project }) => {
  test.skip(project.name !== 'desktop', 'Pixels do not depend on the screen size');
  return page.goto('/tests/harness/blank.html').then(() => undefined);
});

const run = <K extends keyof typeof Paint>(
  page: Page,
  name: K,
  ...args: Parameters<(typeof Paint)[K]>
) =>
  page.evaluate(
    async ([fn, input]) => {
      const path = '/tests/harness/paint.ts';
      return ((await import(path)) as Record<string, (...a: unknown[]) => unknown>)[fn](...input);
    },
    [name, args] as [string, unknown[]],
  ) as Promise<ReturnType<(typeof Paint)[K]>>;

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

for (const [name, keepTasteful, mostTint, leastDetail] of [
  ['tasteful effects', true, 0.05, 0.6],
  // Turning the guard off allows a stronger look, but still never an unnatural face.
  ['effects at full strength', false, 0.1, 0.3],
] as const) {
  test(`${name} keep every skin tone natural`, async ({ page }) => {
    const faces = await run(page, 'skinThroughTheDrop', keepTasteful);
    expect(faces).toHaveLength(20);
    const sum = (color: number[]) => color[0] + color[1] + color[2];
    for (const { skin, background, rest, drop } of faces) {
      const label = `${skin} on ${background}`;
      for (const part of ['lit', 'shaded'] as const) {
        const before = rest[part];
        const during = drop[part];
        // Not muddied: never darker.
        expect(sum(during), label).toBeGreaterThanOrEqual(sum(before));
        // Not bleached: no channel reaches white.
        expect(Math.max(...during), label).toBeLessThan(255);
        // Not tinted or greyed: the mix of red, green and blue holds. Screens round colors to whole
        // steps, which matters for the deepest tones, so one step is forgiven.
        for (const channel of [0, 1, 2]) {
          const share = (sum(during) * before[channel]) / sum(before);
          expect(Math.abs(during[channel] - share), label).toBeLessThan(1.5 + mostTint * share);
        }
      }
      // Not flattened: light and shade still shape the face.
      const contrast = (face: typeof rest) => sum(face.lit) - sum(face.shaded);
      expect(contrast(drop), label).toBeGreaterThan(leastDetail * contrast(rest));
    }
    const changed = faces.filter(({ rest, drop }) => sum(drop.lit) > sum(rest.lit));
    expect(changed.length).toBeGreaterThan(15); // The flash really was on.
  });
}
