/** The whole flow, the way a first-timer would go through it. */
import { expect, test, type Page } from '@playwright/test';

let problems: string[];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(status(page)).toContainText('one big drop');
});
test.afterEach(() => expect(problems).toEqual([]));

const status = (page: Page) => page.getByRole('status');
const step = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).first().click();
const addClips = (page: Page, ...names: string[]) =>
  page.locator('[data-clips]').setInputFiles(names.map((name) => `tests/media/${name}`));
const clips = (page: Page) => page.locator('[data-clip-list] li');

test('own clips replace the samples, and undo brings back what was removed', async ({ page }) => {
  await page.getByRole('button', { name: 'Next: add your clips' }).click();
  await expect(clips(page)).toHaveCount(8);
  await addClips(page, 'counter.mp4', 'sideways.jpg');
  await expect(status(page)).toHaveText('2 clips added.');
  await expect(clips(page)).toHaveText([/counter\.mp4/, /sideways\.jpg/]);

  await page.getByRole('button', { name: 'Remove counter.mp4' }).click();
  await expect(clips(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(clips(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(clips(page)).toHaveCount(8);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(clips(page)).toHaveCount(2);
});

test('a file the browser cannot open gets a helpful answer', async ({ page }) => {
  await step(page, 'Clips');
  await page
    .locator('[data-clips]')
    .setInputFiles([
      { name: 'IMG_1.mov', mimeType: 'video/quicktime', buffer: Buffer.from('not a video') },
    ]);
  await expect(status(page)).toContainText('can’t open IMG_1.mov');
  await expect(clips(page)).toHaveCount(8);
});

test('pinning a moment plays it landing, and can be undone', async ({ page }) => {
  await step(page, 'Clips');
  await page.getByRole('button', { name: 'Pin a moment in Layup' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Moment in clip').fill('1.5');
  await dialog.getByRole('button', { name: 'Forward a frame' }).click();
  await expect(dialog).toContainText('1.53 s');
  await dialog.getByRole('button', { name: 'Pin this moment' }).click();
  await expect(dialog).toBeHidden();
  await expect(status(page)).toHaveText(/^Pinned\. It lands on the beat at 0:\d\d\. Watch\.$/);
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(clips(page).filter({ hasText: 'Layup' })).toContainText('Pinned at 1.5 s');
  // It stops by itself soon after the landing.
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(clips(page).filter({ hasText: 'Layup' })).toContainText('Best moment at 1.6 s');
});

test('every setting explains itself in one sentence', async ({ page }) => {
  await step(page, 'Edit');
  const settings = page.locator('[data-look] [aria-describedby]');
  await expect(settings).toHaveCount(6);
  for (const setting of await settings.all()) {
    await expect(setting).toHaveAccessibleDescription(/^[^.]+\.$/);
  }
});

test('a different cut really is different', async ({ page }) => {
  await step(page, 'Edit');
  const strip = async () => (await page.locator('[data-strip]').screenshot()).toString('base64');
  await page.getByRole('button', { name: 'Try another cut' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByLabel('Position in song').fill('15.2');
  const second = await strip();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(strip).not.toBe(second);
});

test('exports a tall video that cuts on the drop, without the guide', async ({ page }) => {
  test.setTimeout(240_000); // Test machines have no graphics chip, so exporting is slow here.
  await step(page, 'Clips');
  await addClips(page, 'sideways.jpg', 'counter.mp4');
  await expect(status(page)).toHaveText('2 clips added.');
  const part = page.locator('[data-drop]').first();
  const dropsAt =
    Number(await part.getAttribute('data-drop')) - Number(await part.getAttribute('data-start'));
  await step(page, 'Edit');
  await page.getByRole('combobox', { name: 'Transition' }).selectOption('cut');
  await page.getByRole('checkbox', { name: 'TikTok safe zone' }).check();
  await step(page, 'Export');
  await page.getByText('Smaller').click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await expect(page.getByLabel('Export progress')).toBeVisible();
  await expect(status(page)).toHaveText('Your video is ready.', { timeout: 180_000 });

  const video = await page.locator('[data-result]').evaluate(async (element, drop) => {
    const result = element as HTMLVideoElement;
    if (result.readyState < 2) await new Promise((r) => (result.onloadeddata = r));
    const canvas = new OffscreenCanvas(result.videoWidth, result.videoHeight);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    /** The colors from the left edge to a quarter of the way in, halfway down. */
    const look = async (time: number) => {
      const arrived = new Promise((r) => (result.onseeked = r));
      result.currentTime = time;
      await arrived;
      ctx.drawImage(result, 0, 0);
      const { data } = ctx.getImageData(0, canvas.height / 2, canvas.width / 4, 1);
      return Array.from({ length: data.length / 4 }, (_, i) => [...data.slice(i * 4, i * 4 + 3)]);
    };
    const isPhoto = (colors: number[][]) => colors[60][2] > 150;
    const frame = 1 / 30;
    const before = await look(drop - 1.5 * frame);
    const after = await look(drop + 1.5 * frame);
    const photo = isPhoto(before) ? before : after;
    return {
      width: canvas.width,
      height: canvas.height,
      cutsOnTheDrop: isPhoto(before) !== isPhoto(after),
      // The photo is plain blue here. The guide's left line would be white.
      reddest: Math.max(...photo.map(([red]) => red)),
    };
  }, dropsAt);
  expect(video).toMatchObject({ width: 720, height: 1280, cutsOnTheDrop: true });
  expect(video.reddest).toBeLessThan(110);
  await expect(page.locator('[data-download]')).toHaveAttribute(
    'download',
    /^PulseCut edit\.(mp4|webm)$/,
  );
  // Changing the edit throws the finished video away, so an old one is never saved by mistake.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('link', { name: 'Save video' })).toBeHidden();
});

test('the sample clips are real videos, and every one of them plays', async ({ page }) => {
  await step(page, 'Clips');
  for (const button of await page.getByRole('button', { name: /^Pin a moment in/ }).all()) {
    await button.click();
    const view = page.getByRole('img', { name: 'The clip at this moment' });
    const look = async () => (await view.screenshot()).toString('base64');
    const first = await look();
    await page.getByLabel('Moment in clip').fill('0.2');
    await expect.poll(look).not.toBe(first);
    await page.getByRole('button', { name: 'Close' }).click();
  }
});

test('export can be cancelled', async ({ page }) => {
  await step(page, 'Export');
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByRole('button', { name: 'Cancel export' }).click();
  await expect(status(page)).toHaveText('Export cancelled.');
  await expect(page.getByRole('button', { name: 'Export video' })).toBeVisible();
});

test('opens without a connection', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  const film = page.waitForResponse((response) => response.url().endsWith('.webm'));
  await page.reload();
  // Browsers may ask for the end of a film before its start, so check whichever piece was wanted.
  const piece = await film;
  expect(piece.status()).toBe(206);
  const wanted = /^bytes=(\d+)-/.exec((await piece.request().allHeaders()).range ?? '')?.[1];
  const headers = piece.headers();
  const [start, end, size] = (headers['content-range'].match(/\d+/g) ?? []).map(Number);
  expect(start).toBe(Number(wanted));
  expect(end).toBeLessThan(size);
  expect(Number(headers['content-length'])).toBe(end - start + 1);
  await expect
    .poll(() => page.locator('[data-film]').evaluate((v) => (v as HTMLVideoElement).readyState))
    .toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(status(page)).toContainText('one big drop');
  await context.setOffline(false);
});
