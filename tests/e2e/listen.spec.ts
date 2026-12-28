import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { renderTrack } from '../../src/demo/synthTrack';
import { toWav } from './wav';

/**
 * Real tabs and the browser's real capture. That takes the full browser, as the smaller one used
 * for the other tests cannot share tabs, and it must not be muted, or tabs share silence.
 */
const HOME = 'http://localhost:4181';
const MUSIC = 'A tab with music';

test.skip(({ isMobile }) => isMobile, 'Phones cannot share tabs.');

let browser: Browser;
let server: Server;
let musicUrl: string;

test.beforeAll(async () => {
  const track = renderTrack(DEMO_SONG);
  const song = toWav(track.samples, track.sampleRate);
  server = createServer((request, response) => {
    const isSong = request.url === '/song.wav';
    response.setHeader('content-type', isSong ? 'audio/wav' : 'text/html');
    response.end(isSong ? song : `<title>${MUSIC}</title><audio src="/song.wav" loop></audio>`);
  }).listen(0);
  musicUrl = `http://localhost:${(server.address() as AddressInfo).port}/`;
  browser = await chromium.launch({
    channel: 'chromium',
    ignoreDefaultArgs: ['--mute-audio'],
    args: [`--auto-select-tab-capture-source-by-title=${MUSIC}`],
  });
});
test.afterAll(async () => {
  await browser?.close();
  server?.close();
});

async function openBoth(): Promise<{ music: Page; page: Page; strangers: string[] }> {
  const context = await browser.newContext({ viewport: { width: 420, height: 300 } });
  const music = await context.newPage();
  await music.goto(musicUrl);
  const page = await context.newPage();
  const strangers: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(HOME) || request.method() !== 'GET')
      strangers.push(request.url());
  });
  page.on('pageerror', (error) => strangers.push(String(error)));
  // Notes every shared track, so the test can see what becomes of the picture.
  await page.addInitScript(() => {
    const real = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    const shared: MediaStreamTrack[] = [];
    Object.assign(window, { shared });
    navigator.mediaDevices.getDisplayMedia = async (options) => {
      const stream = await real(options);
      shared.push(...stream.getTracks());
      return stream;
    };
  });
  await page.goto(HOME);
  return { music, page, strangers };
}
const tracks = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { shared: MediaStreamTrack[] }).shared.map(
      ({ kind, readyState }) => `${kind} ${readyState}`,
    ),
  );
const play = (music: Page) => music.locator('audio').evaluate((a: HTMLAudioElement) => a.play());

test('moves to the music of another tab, and keeps only its sound', async () => {
  test.setTimeout(60_000);
  const { music, page, strangers } = await openBoth();
  const status = page.getByRole('status');
  await play(music);
  await page.getByRole('button', { name: 'Listen to a tab' }).click();
  await expect(status).toHaveText('Listening to your tab');
  expect((await tracks(page)).sort()).toEqual(['audio live', 'video ended']);
  // It hears the music: silence would be mentioned after six seconds.
  await page.waitForTimeout(8000);
  await expect(status).toHaveText('Listening to your tab');

  await page.mouse.move(200, 100);
  await page.getByRole('button', { name: 'Stop listening' }).click();
  await expect(page.getByRole('button', { name: 'Listen to a tab' })).toBeVisible();
  expect((await tracks(page)).sort()).toEqual(['audio ended', 'video ended']);
  expect(strangers).toEqual([]);
});

test('says so when the tab is silent, and carries on when it is not', async () => {
  test.setTimeout(60_000);
  const { music, page } = await openBoth();
  const status = page.getByRole('status');
  await page.getByRole('button', { name: 'Listen to a tab' }).click();
  await expect(status).toContainText('That tab is silent', { timeout: 20_000 });
  await play(music);
  await expect(status).toHaveText('Listening to your tab', { timeout: 10_000 });
  await music.close();
  await expect(status).toHaveText('That tab stopped sharing its sound.');
});

test('choosing a song lets go of the tab', async () => {
  const { page } = await openBoth();
  await page.getByRole('button', { name: 'Listen to a tab' }).click();
  await expect(page.getByRole('status')).toHaveText('Listening to your tab');
  await page.getByRole('button', { name: 'Play the demo' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 15_000 });
  expect(await tracks(page)).not.toContain('audio live');
});
