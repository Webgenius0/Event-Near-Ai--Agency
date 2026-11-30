/**
 * Build-time environment (NEXT_PUBLIC_* only — no secrets in the client, spine §5.4).
 * Switching DATA_SOURCE needs no UI change: repositories always call the HTTP client, and in mock
 * mode MSW answers the same /api/v1 requests from the fixtures.
 */
export type DataSource = 'mock' | 'api';
export type AppEnv = 'development' | 'staging' | 'production';

function readDataSource(value: string | undefined): DataSource {
  return value === 'api' ? 'api' : 'mock';
}

function readAppEnv(value: string | undefined): AppEnv {
  return value === 'production' || value === 'staging' ? value : 'development';
}

export const env = {
  dataSource: readDataSource(process.env.NEXT_PUBLIC_DATA_SOURCE),
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL ?? '/api/v1').replace(/\/$/, ''),
  appEnv: readAppEnv(process.env.NEXT_PUBLIC_APP_ENV),
  mockTimeShift: process.env.NEXT_PUBLIC_MOCK_TIME_SHIFT !== 'false',
} as const;

/** Non-production builds show the demo badge, the dev menu and the pseudo-locale. */
export const isNonProduction = env.appEnv !== 'production';
