import { expect, test, type Page } from '@playwright/test';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { renderTrack } from '../../src/demo/synthTrack';
import { toWav } from './wav';

/** Everything the page logged as an error or threw. Any at all fails the test. */
let problems: string[];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
});
test.afterEach(() => expect(problems).toEqual([]));

const status = (page: Page) => page.getByRole('status');

test('the demo song is analyzed, plays, and moves the picture', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(status(page)).toContainText('128 beats a minute, with one big drop');

  await page.getByRole('button', { name: /drops at 0:22/ }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  const seconds = async () => Number(await page.getByLabel('Position in song').inputValue());
  const before = await seconds();
  await expect.poll(seconds).toBeGreaterThan(before + 0.5);

  const picture = async () =>
    (await page.getByRole('img', { name: 'Your edit' }).screenshot()).toString('base64');
  const first = await picture();
  await expect.poll(async () => (await picture()) !== first).toBe(true);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('the demo edit plays, and transitions, feels and shapes can be changed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(status(page)).toContainText('one big drop');
  const picture = page.getByRole('img', { name: 'Your edit' });
  const look = async () => (await picture.screenshot()).toString('base64');

  // Paused a hair after the drop's cut, where every transition looks different.
  const drop = Number(await page.locator('[data-drop]').first().getAttribute('data-drop'));
  await page.getByLabel('Position in song').fill((drop + 0.05).toFixed(2));
  await page.getByRole('button', { name: 'Magic sync', exact: true }).click();
  const looks = new Set<string>();
  for (const kind of ['Hard cut', 'Spin', 'Whip left', 'Zoom in']) {
    await page.getByRole('combobox', { name: 'Transition' }).selectOption({ label: kind });
    await expect.poll(async () => looks.has(await look())).toBe(false);
    looks.add(await look());
  }
  const snappy = await look();
  await page.getByRole('combobox', { name: 'Feel' }).selectOption({ label: 'Silky flow' });
  await expect.poll(look).not.toBe(snappy);

  const shape = async () => {
    const box = (await picture.boundingBox())!;
    return box.width / box.height;
  };
  for (const [name, ratio] of [
    ['Wide 16:9', 16 / 9],
    ['Portrait 4:5', 4 / 5],
    ['Tall 9:16', 9 / 16],
  ] as const) {
    await page.getByLabel(name).check();
    await expect.poll(shape).toBeCloseTo(ratio, 1);
  }

  // The guide marks where TikTok's buttons go. It sits above the picture and is never part of it.
  const guide = page.locator('[data-guide]');
  await expect(guide).toBeHidden();
  await page.getByRole('checkbox', { name: 'TikTok safe zone' }).check();
  await expect(guide).toBeVisible();
  const [over, under] = [await guide.boundingBox(), await picture.boundingBox()];
  expect(over!.width).toBeCloseTo(under!.width, 0);
  expect(over!.x).toBeCloseTo(under!.x, 0);
  await page.getByLabel('Wide 16:9').check();
  await expect(guide).toBeHidden(); // TikTok's layout only applies to tall videos.
  await page.getByLabel('Tall 9:16').check();
  await page.getByRole('checkbox', { name: 'TikTok safe zone' }).uncheck();

  const paused = await look();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(look).not.toBe(paused);
});

test('an uploaded 44.1 kHz file gets frame-accurate timing through the whole browser path', async ({
  page,
}) => {
  const track = renderTrack({ ...DEMO_SONG, bpm: 117, sampleRate: 44100 });
  await page.goto('/');
  await page.locator('[data-welcome] [data-file]').setInputFiles({
    name: 'Summer.wav',
    mimeType: 'audio/wav',
    buffer: toWav(track.samples, 44100),
  });
  await expect(status(page)).toContainText('Summer runs at 117 beats a minute');
  const drop = Number(await page.locator('[data-drop]').first().getAttribute('data-drop'));
  expect(Math.abs(drop - track.truth.drops[0])).toBeLessThan(1 / 60);
});

test('a file that is not music gets a helpful answer', async ({ page }) => {
  await page.goto('/');
  await page
    .locator('[data-welcome] [data-file]')
    .setInputFiles({ name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not audio') });
  await expect(status(page)).toHaveText(/can’t read that file/);
  await expect(page.getByRole('button', { name: 'Try the demo song' })).toBeVisible();
});

test('nothing spills off the side of the screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(status(page)).toContainText('beats a minute');
  const { width, height } = page.viewportSize()!;
  for (const step of ['Song', 'Moments', 'Magic sync', 'Export'])
    for (const size of [width, 340]) {
      await page.setViewportSize({ width: size, height });
      await page.getByRole('button', { name: step, exact: true }).click();
      const spill = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(spill).toBe(0);
    }
});
