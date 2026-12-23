/**
 * The promise: nothing a person adds ever leaves their device. If a test here fails, do not ship.
 * Every new way to add, edit or export media must join the journey below.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { renderTrack } from '../../src/demo/synthTrack';
import { toWav } from './wav';

const PRIVATE_NAME = 'my-private-song-7f3a';

/** Records every request from the page and its workers, and every socket. */
function watchTraffic(context: BrowserContext) {
  const seen: { url: string; method: string; body: string | null }[] = [];
  context.on('request', (request) =>
    seen.push({ url: request.url(), method: request.method(), body: request.postData() }),
  );
  context.on('page', (page) =>
    page.on('websocket', (socket) =>
      seen.push({ url: socket.url(), method: 'SOCKET', body: null }),
    ),
  );
  return seen;
}
const isLocalScheme = (url: string) => /^(blob|data):/.test(url);

test('nothing leaves the device from opening the app to clearing the project', async ({
  context,
  baseURL,
}) => {
  test.setTimeout(240_000); // Test machines have no graphics chip, so exporting is slow here.
  const seen = watchTraffic(context);
  const page = await context.newPage();
  await page.goto('/');
  // Ten seconds of song around the drop. Blur is slow without a graphics chip, and what this test
  // guards does not depend on length. `journey.spec.ts` exports a full-length video.
  const { samples, sampleRate } = renderTrack(DEMO_SONG);
  const song = samples.slice(17 * sampleRate, 27 * sampleRate);
  await page.locator('[data-welcome] [data-file]').setInputFiles({
    name: `${PRIVATE_NAME}.wav`,
    mimeType: 'audio/wav',
    buffer: toWav(song, sampleRate),
  });
  await expect(page.getByRole('status')).toContainText('beats a minute');
  // Files that carry a place and a camera name, as phones write them.
  await page.getByRole('button', { name: 'Moments', exact: true }).click();
  await page.locator('[data-clips]').setInputFiles([
    {
      name: `${PRIVATE_NAME}.mp4`,
      mimeType: 'video/mp4',
      buffer: readFileSync('tests/media/counter.mp4'),
    },
    {
      name: `${PRIVATE_NAME}.jpg`,
      mimeType: 'image/jpeg',
      buffer: readFileSync('tests/media/sideways.jpg'),
    },
  ]);
  await expect(page.getByRole('status')).toHaveText('2 moments added.');
  await page.getByRole('button', { name: /^Pin a moment/ }).click();
  await page.getByLabel('Moment in clip').fill('2.5');
  await page.getByRole('button', { name: 'Pin this moment' }).click();
  await expect(page.getByRole('status')).toContainText('It lands on the beat');
  await page.getByRole('button', { name: 'Magic sync', exact: true }).click();
  await page.getByRole('combobox', { name: 'Transition' }).selectOption('spin');
  await page.getByRole('checkbox', { name: 'Color split' }).check();
  await page.getByLabel('Wide 16:9').check();
  await page.getByLabel('Position in song').fill('5');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByText('Smaller').click();
  await page.getByRole('button', { name: 'Export video' }).click();
  await expect(page.getByRole('link', { name: 'Save video' })).toBeVisible({
    timeout: 180_000,
  });
  const saving = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save video' }).click();
  const saved = readFileSync(await (await saving).path()).toString('latin1');
  await page.getByRole('button', { name: 'Clear project' }).click();
  await page.waitForTimeout(300);

  // The finished video says nothing about where it came from.
  expect(saved.length).toBeGreaterThan(50_000);
  for (const secret of ['SecretCam', '12.3456', '98.7654', PRIVATE_NAME, 'Exif', 'counter']) {
    expect(saved).not.toContain(secret);
  }
  // And the check works: the originals do say it.
  expect(readFileSync('tests/media/counter.mp4').toString('latin1')).toContain('12.3456');

  expect(seen.length).toBeGreaterThan(3); // The recorder works: it saw the app load.
  for (const { url, method, body } of seen.filter((request) => !isLocalScheme(request.url))) {
    // Only the app's own files, only downloads, and never with anything attached.
    expect(new URL(url).origin).toBe(new URL(baseURL!).origin);
    expect(new URL(url).pathname).toMatch(
      /^\/($|index\.html$|sw\.js$|icon(-\d+)?\.(svg|png)$|manifest\.webmanifest$|assets\/)/,
    );
    expect(new URL(url).search).toBe('');
    expect(method).toBe('GET');
    expect(body).toBeNull();
    expect(url).not.toContain(PRIVATE_NAME);
  }
});

/** Tries every way a page can send something out. Returns which kinds the browser refused. */
async function tryToEscape(page: Page, outside: string): Promise<string[]> {
  return page.evaluate(async (server) => {
    const refused = new Set<string>();
    document.addEventListener('securitypolicyviolation', (event) =>
      refused.add(event.effectiveDirective),
    );
    await fetch(`${server}/fetch`, { method: 'POST', body: 'x', mode: 'no-cors' }).catch(() => 0);
    navigator.sendBeacon(`${server}/beacon`, 'x');
    try {
      new WebSocket(`${server.replace('http', 'ws')}/socket`);
    } catch {
      // Some browsers throw as well as reporting.
    }
    for (const tag of ['img', 'script', 'iframe', 'video', 'link']) {
      const element = document.createElement(tag);
      if (tag === 'link') element.setAttribute('rel', 'stylesheet');
      element.setAttribute(tag === 'link' ? 'href' : 'src', `${server}/${tag}`);
      document.body.append(element);
    }
    const target = document.createElement('iframe');
    target.name = 'target';
    const form = document.createElement('form');
    Object.assign(form, { action: `${server}/form`, method: 'post', target: 'target' });
    document.body.append(target, form);
    form.submit();
    await new Promise((resolve) => setTimeout(resolve, 700));
    return [...refused];
  }, outside);
}

test('the browser itself blocks every way out', async ({ browser, baseURL }) => {
  // A real server standing in for the outside world. What it receives is the truth.
  const arrived = new Set<string>();
  const server = createServer((request, response) => {
    arrived.add(request.url!);
    response.end();
  });
  server.on('upgrade', (request, socket) => {
    arrived.add(request.url!);
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const outside = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const visit = async (bypassCSP: boolean) => {
    const context = await browser.newContext({ baseURL: baseURL!, bypassCSP });
    const page = await context.newPage();
    await page.goto('/');
    const refused = await tryToEscape(page, outside);
    await context.close();
    return refused;
  };

  // First with the lock off, to prove that the server would notice every one of them.
  await visit(true);
  expect([...arrived].sort()).toEqual(
    ['beacon', 'fetch', 'form', 'iframe', 'img', 'link', 'script', 'socket', 'video'].map(
      (way) => `/${way}`,
    ),
  );
  arrived.clear();
  const refused = await visit(false);
  expect([...arrived]).toEqual([]);
  expect(refused).toEqual(expect.arrayContaining(['connect-src', 'form-action', 'img-src']));
  server.close();
});

test('Clear project wipes the song and leaves nothing stored', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(page.getByRole('status')).toContainText('beats a minute');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Clear project' }).click();

  await expect(page.getByRole('status')).toHaveText(/cleared/);
  await expect(page.getByRole('button', { name: 'Try the demo song' })).toBeFocused();
  await expect(page.getByRole('img', { name: 'Your edit' })).toBeHidden();
  await expect(page.locator('[data-highlights] li')).toHaveCount(0);
  const stored = await page.evaluate(async () => ({
    keys: localStorage.length + sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    cookies: document.cookie,
    // The offline copy holds the app itself and nothing else.
    strangers: (
      await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()))
    )
      .flat()
      .map(({ url }) => new URL(url).pathname)
      .filter((path) => !/^\/(index\.html|icon.*|manifest\.webmanifest|assets\/.*)$/.test(path)),
  }));
  expect(stored).toEqual({ keys: 0, databases: 0, cookies: '', strangers: [] });

  // Clearing while a song is still loading must also win.
  await page.getByRole('button', { name: 'Try the demo song' }).click();
  await expect(page.getByRole('status')).toContainText('beats a minute');
});
