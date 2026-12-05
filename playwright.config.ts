import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests of the main web flows against `next dev` on the MSW mock layer (spine §6).
 * `npm run test:e2e` starts the dev server itself (or reuses one already on port 3100).
 *
 * `e2e-api` (TASK-093): the login + confirm → assign smokes against the real Laravel API. Set API_PROXY_TARGET
 * (e.g. http://localhost:8000, freshly seeded) and run `npx playwright test --project=e2e-api`; a second dev server
 * runs on port 3101 with DATA_SOURCE=api and proxies /api/v1 + /sanctum to it (port 3101 must be in the API's
 * SANCTUM_STATEFUL_DOMAINS). Without API_PROXY_TARGET the api tests are skipped and no second server starts.
 */
const PORT = 3100;
const API_PORT = 3101;
const apiTarget = process.env.API_PROXY_TARGET;

export default defineConfig({
  testDir: './e2e',
  // Design snapshots run with `npm run test:design` (playwright.design.config.ts).
  testIgnore: ['**/design/**', '**/api/**'],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', locale: 'en-US', timezoneId: 'America/New_York' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'e2e-api',
      testDir: './e2e/api',
      testIgnore: [],
      use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://localhost:${API_PORT}`,
      },
    },
  ],
  webServer: [
    {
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
    ...(apiTarget
      ? [
          {
            command: `npx next dev --port ${API_PORT}`,
            url: `http://localhost:${API_PORT}/login`,
            reuseExistingServer: true,
            timeout: 180_000,
            // Own build dir so it can run next to the mock server from the same folder.
            env: {
              NEXT_PUBLIC_DATA_SOURCE: 'api',
              NEXT_PUBLIC_APP_ENV: 'development',
              API_PROXY_TARGET: apiTarget,
              NEXT_DIST_DIR: '.next-api',
            },
          },
        ]
      : []),
  ],
});
