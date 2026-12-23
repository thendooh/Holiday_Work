import { defineConfig, devices } from '@playwright/test';

const PORT = 4179;

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    // The app is tested as people get it: the production build.
    {
      command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
      port: PORT,
      reuseExistingServer: false,
    },
    // Pixel tests reach individual source files, which only the development server has.
    {
      command: `npm run dev -- --port ${PORT + 1} --strictPort --bypass-lock`,
      port: PORT + 1,
      reuseExistingServer: false,
    },
  ],
});
