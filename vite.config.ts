import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * The browser itself enforces the privacy promise: whatever the code does, it may not contact
 * anyone. Do not loosen this. `tests/e2e/privacy.spec.ts` checks it on the production build.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "connect-src 'none'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Only for builds: the development server needs a connection to reload the page. */
export const lockdown: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
      injectTo: 'head-prepend',
    },
    { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
  ],
};

/** Adds the finished file names to the service worker, so the whole app opens without a connection. */
const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).map((name) => `./${name}`);
    const hash = createHash('sha256').update(files.join());
    for (const file of Object.values(bundle)) {
      hash.update(file.type === 'chunk' ? file.code : file.source);
    }
    const source = readFileSync('src/serviceWorker.js', 'utf8')
      .replace('__VERSION__', hash.digest('hex').slice(0, 12))
      .replace("['__FILES__']", JSON.stringify(files));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
};

export default defineConfig({
  // Relative URLs, so the static build can be hosted from any folder.
  base: './',
  worker: { format: 'es' },
  plugins: [lockdown, offline],
  // The preload polyfill calls fetch, which the policy forbids. Every browser we support has it built in.
  build: { target: 'es2022', modulePreload: { polyfill: false }, assetsInlineLimit: 0 },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
});
