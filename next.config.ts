import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Phase 1 runs on MSW; Phase 2 points NEXT_PUBLIC_API_BASE_URL at Laravel (same-origin /api/v1 by default).
  images: { remotePatterns: [] },
  // Two dev servers (mock + api e2e) can run side by side from this folder without sharing a build dir.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // DATA_SOURCE=api in dev: proxy the API through Next so the Sanctum session + XSRF cookies stay
  // first-party and no CORS is needed (TASK-093). The browser Origin is passed through unchanged, so the
  // Next port must be in the API's SANCTUM_STATEFUL_DOMAINS.
  async rewrites() {
    if (process.env.NEXT_PUBLIC_DATA_SOURCE !== 'api') return [];
    const target = (process.env.API_PROXY_TARGET || 'http://localhost:8000').replace(/\/$/, '');
    return [
      { source: '/api/v1/:path*', destination: `${target}/api/v1/:path*` },
      { source: '/sanctum/:path*', destination: `${target}/sanctum/:path*` },
    ];
  },
  // The container build (infrastructure/docker/frontend.Dockerfile) runs the standalone server; local
  // `npm run start` keeps the normal output.
  ...(process.env.NEXT_OUTPUT_STANDALONE === 'true' ? { output: 'standalone' as const } : {}),
};

export default withNextIntl(nextConfig);
