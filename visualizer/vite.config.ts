import { defineConfig } from 'vite';
import { lockdown } from '../vite.config.ts';

/** Afterglow is its own app. It borrows PulseCut's ears, and keeps the same privacy lock. */
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  worker: { format: 'es' },
  plugins: [lockdown],
  build: {
    outDir: '../dist-visualizer',
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
  },
});
