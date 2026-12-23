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
  await page.getByRole('button', { name: 'Next: add your moments' }).click();
  await expect(clips(page)).toHaveCount(6);
  await addClips(page, 'counter.mp4', 'sideways.jpg');
  await expect(status(page)).toHaveText('2 moments added.');
  await expect(clips(page)).toHaveText([/counter\.mp4/, /sideways\.jpg/]);

  await page.getByRole('button', { name: 'Remove counter.mp4' }).click();
  await expect(clips(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(clips(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(clips(page)).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(clips(page)).toHaveCount(2);
});

test('a file the browser cannot open gets a helpful answer', async ({ page }) => {
  await step(page, 'Moments');
  await page
    .locator('[data-clips]')
    .setInputFiles([
      { name: 'IMG_1.mov', mimeType: 'video/quicktime', buffer: Buffer.from('not a video') },
    ]);
  await expect(status(page)).toContainText('can’t open IMG_1.mov');
  await expect(clips(page)).toHaveCount(6);
});

test('pinning a moment plays it landing, and can be undone', async ({ page }) => {
  await step(page, 'Moments');
  await page.getByRole('button', { name: 'Pin a moment in Beach leap' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Moment in clip').fill('5');
  await dialog.getByRole('button', { name: 'Forward a frame' }).click();
  await expect(dialog).toContainText('5.03 s');
  await dialog.getByRole('button', { name: 'Pin this moment' }).click();
  await expect(dialog).toBeHidden();
  await expect(status(page)).toHaveText(/^Pinned\. It lands on the beat at 0:\d\d\. Watch\.$/);
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(clips(page).nth(1)).toContainText('Pinned at 5.0 s');
  // It stops by itself soon after the landing.
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(clips(page).nth(1)).toContainText('PulseCut picks the moment');
});

test('every setting explains itself in one sentence', async ({ page }) => {
  await step(page, 'Magic sync');
  const hints = page.getByRole('button', { name: /^About / });
  await expect(hints).toHaveCount(6);
  for (const hint of await hints.all()) await hint.click();
  const texts = await page.locator('.hint-text').allTextContents();
  for (const text of texts) expect(text.match(/\./g)).toHaveLength(1);
  await expect(page.locator('.hint-text').first()).toBeVisible();
});

test('a different cut really is different', async ({ page }) => {
  await step(page, 'Magic sync');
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
  await step(page, 'Moments');
  await addClips(page, 'sideways.jpg', 'counter.mp4');
  await expect(status(page)).toHaveText('2 moments added.');
  const part = page.locator('[data-drop]').first();
  const dropsAt =
    Number(await part.getAttribute('data-drop')) - Number(await part.getAttribute('data-start'));
  await step(page, 'Magic sync');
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
  await page.reload();
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(status(page)).toContainText('one big drop');
  await context.setOffline(false);
});
