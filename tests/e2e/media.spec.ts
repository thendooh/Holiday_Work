import { expect, test, type Page } from '@playwright/test';
import type * as Media from '../harness/media';

/** Real files through the real library and players. Uses the development server. */
test.use({ baseURL: 'http://localhost:4180' });
test.beforeEach(({ page }, { project }) => {
  test.skip(project.name !== 'desktop', 'Playback does not depend on the screen size');
  return page.goto('/tests/harness/blank.html').then(() => undefined);
});

const run = <K extends keyof typeof Media>(
  page: Page,
  name: K,
  ...args: Parameters<(typeof Media)[K]>
) =>
  page.evaluate(
    async ([fn, input]) => {
      const path = '/tests/harness/media.ts';
      return ((await import(path)) as Record<string, (...a: unknown[]) => unknown>)[fn](...input);
    },
    [name, args] as [string, unknown[]],
  ) as Promise<Awaited<ReturnType<(typeof Media)[K]>>>;

for (const name of ['counter.mp4', 'counter.webm']) {
  test(`${name} shows the right frame at the right time`, async ({ page }) => {
    const result = await run(page, 'playInTime', name);
    test.info().annotations.push({ type: 'timing', description: JSON.stringify(result) });
    expect(result.pausedFrames).toBeLessThan(1.1);
    expect(result.frames).toBeGreaterThan(30);
    expect(result.missing).toBeLessThan(result.frames * 0.1);
    // Within two frames of the footage, while its speed is changing all the time.
    expect(result.typical).toBeLessThan(2 / 30);
    expect(result.onTheBeat).toBeLessThan(2 / 30);
  });
}

test('the liveliest moment of a clip is found', async ({ page }) => {
  const clip = await run(page, 'openClip', 'counter.mp4');
  expect(clip).toMatchObject({ width: 160, height: 288, isPhoto: false });
  expect(clip.duration).toBeCloseTo(6, 1);
  expect(Math.abs(clip.moments[0] - 4)).toBeLessThan(0.4);
});

test('photos taken sideways stand upright', async ({ page }) => {
  // The file is stored 600 wide and 400 tall, with a note to turn it.
  expect(await run(page, 'openClip', 'sideways.jpg')).toMatchObject({
    width: 400,
    height: 600,
    isPhoto: true,
  });
});

test('a broken file is refused politely', async ({ page }) => {
  expect(await run(page, 'openBroken')).toBe('UnreadableClipError');
});

test('links to private files are withdrawn as soon as clips leave', async ({ page }) => {
  expect(await run(page, 'linksOpen')).toEqual([2, 1, 2, 2, 0]);
});

test('a clip that comes back with the same instant is ready at once', async ({ page }) => {
  expect(await run(page, 'sameInstantAgain')).toBeLessThan(700);
});
