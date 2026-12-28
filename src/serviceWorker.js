/**
 * Keeps a copy of the app itself, so it opens without a connection. It only ever touches the app's
 * own files: people's songs, clips and videos never pass through here. The build fills in the
 * version and the list of files.
 */
const CACHE = 'pulsecut-__VERSION__';
const FILES = ['__FILES__'];
const EXTRAS = ['./icon.svg', './icon-192.png', './icon-512.png', './manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([...FILES, ...EXTRAS])));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('pulsecut-') && name !== CACHE)
            .map((name) => caches.delete(name)),
        ),
      ),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Anything that is not one of our own files is left alone, for the page's own lock to judge.
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const wanted = request.mode === 'navigate' ? './index.html' : request;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(wanted, { ignoreVary: true }))
      .then((saved) => (saved ? inPieces(request, saved) : fetch(request))),
  );
});

/** Browsers ask for videos a piece at a time, and Safari refuses to play one that arrives whole. */
async function inPieces(request, saved) {
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (!range) return saved;
  const whole = await saved.blob();
  const start = Number(range[1]);
  const end = Math.min(range[2] ? Number(range[2]) : Infinity, whole.size - 1);
  if (start > end) {
    return new Response(null, {
      status: 416,
      headers: { 'content-range': `bytes */${whole.size}` },
    });
  }
  return new Response(whole.slice(start, end + 1), {
    status: 206,
    headers: {
      'accept-ranges': 'bytes',
      'content-length': String(end - start + 1),
      'content-range': `bytes ${start}-${end}/${whole.size}`,
      'content-type': saved.headers.get('content-type') ?? whole.type,
    },
  });
}
