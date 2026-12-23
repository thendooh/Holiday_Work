import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative URLs, so the static build can be hosted from any folder.
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
});
