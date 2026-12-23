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
      .then((saved) => saved ?? fetch(request)),
  );
});
