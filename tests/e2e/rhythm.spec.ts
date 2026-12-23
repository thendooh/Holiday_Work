import { expect, test, type Page } from '@playwright/test';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { renderTrack } from '../../src/demo/synthTrack';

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

/** Wraps samples in a 16-bit WAV file, as any recorder would. */
function toWav(samples: Float32Array, sampleRate: number): Buffer {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => wav.writeInt16LE(Math.round(v * 32767), 44 + i * 2));
  return wav;
}

test('the demo song is analyzed, plays, and moves the picture', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(status(page)).toContainText('128 beats a minute, with one big drop');

  await page.getByRole('button', { name: /drops at 0:22/ }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  const seconds = async () => Number(await page.getByLabel('Position in song').inputValue());
  const before = await seconds();
  await expect.poll(seconds).toBeGreaterThan(before + 0.5);

  const picture = () =>
    page.locator('[data-visualizer]').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  for (const scene of ['Bars and caps', 'Slow tide', 'Kick bloom']) {
    const button = page.getByRole('button', { name: scene });
    const first = await picture();
    await expect.poll(async () => (await picture()) !== first).toBe(true);
    await button.click();
  }
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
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
  const spill = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(spill).toBe(0);
});
