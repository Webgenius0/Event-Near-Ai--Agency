import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests of the main web flows against `next dev` on the MSW mock layer (spine §6).
 * `npm run test:e2e` starts the dev server itself (or reuses one already on port 3100).
 */
const PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  // Design snapshots run with `npm run test:design` (playwright.design.config.ts).
  testIgnore: ['**/design/**'],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', locale: 'en-US', timezoneId: 'America/New_York' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx next dev --port ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_DATA_SOURCE: 'mock',
      NEXT_PUBLIC_APP_ENV: 'development',
      // Test-only store URLs so the app-link fallback (BUG-005) shows its store links; real ones are TBD.
      NEXT_PUBLIC_APP_STORE_URL: 'https://apps.apple.com/',
      NEXT_PUBLIC_PLAY_STORE_URL: 'https://play.google.com/store/apps',
    },
  },
});
