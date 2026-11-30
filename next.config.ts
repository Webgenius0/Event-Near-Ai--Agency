import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Phase 1 runs on MSW; Phase 2 points NEXT_PUBLIC_API_BASE_URL at Laravel (same-origin /api/v1 by default).
  images: { remotePatterns: [] },
  // The container build (infrastructure/docker/frontend.Dockerfile) runs the standalone server; local
  // `npm run start` keeps the normal output.
  ...(process.env.NEXT_OUTPUT_STANDALONE === 'true' ? { output: 'standalone' as const } : {}),
};

export default withNextIntl(nextConfig);
