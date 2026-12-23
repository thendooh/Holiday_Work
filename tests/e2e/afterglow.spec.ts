import { expect, test } from '@playwright/test';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { renderTrack } from '../../src/demo/synthTrack';
import { toWav } from './wav';

const HOME = 'http://localhost:4181';
test.use({ baseURL: HOME, viewport: { width: 420, height: 300 }, deviceScaleFactor: 1 }); // Small, for speed.

test('plays a song in light, privately, and gets out of the way', async ({ page, context }) => {
  test.setTimeout(60_000);
  const problems: string[] = [];
  const strangers: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  context.on('request', (request) => {
    const isOwn = request.url().startsWith(HOME) && request.method() === 'GET';
    if (!isOwn && !request.url().startsWith('blob:')) strangers.push(request.url());
  });
  await page.goto('/');
  const picture = async () => (await page.locator('[data-sky]').screenshot()).toString('base64');
  const before = await picture();
  expect(before.length).toBeGreaterThan(60_000); // A blank picture packs down to almost nothing.
  await expect.poll(async () => (await picture()) !== before).toBe(true);

  const track = renderTrack(DEMO_SONG);
  await page.locator('[data-file]').setInputFiles({
    name: 'Summer.wav',
    mimeType: 'audio/wav',
    buffer: toWav(track.samples, track.sampleRate),
  });
  await expect(page.getByRole('status')).toHaveText('Summer');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Next scene' }).click();
  await expect(page.getByRole('status')).toHaveText('Veil');

  // Left alone, there is only the picture. The slightest touch brings the controls back.
  await page.locator('[data-sky]').hover({ position: { x: 5, y: 5 } });
  await expect(page.locator('body')).toHaveClass(/resting/, { timeout: 15_000 });
  await page.mouse.move(200, 100);
  await expect(page.locator('body')).not.toHaveClass(/resting/);

  expect(problems).toEqual([]);
  expect(strangers).toEqual([]);
  expect(await page.locator('meta[http-equiv]').getAttribute('content')).toContain(
    "connect-src 'none'",
  );
});
