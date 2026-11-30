'use client';

import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { clientFeatures } from '@/config/features';
import { env } from '@/config/env';
import { installUnauthenticatedRedirect } from '@/lib/api/session';
import { getQueryClient } from '@/lib/query-client';
import { MockProvider } from './mock-provider';

// Lazy: the dev menu pulls in the fixtures, which must never ship in DATA_SOURCE=api bundles.
const MockDevMenu = React.lazy(() => import('@/components/dev/mock-dev-menu').then((m) => ({ default: m.MockDevMenu })));

export function AppProviders({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const queryClient = getQueryClient();
  React.useEffect(() => installUnauthenticatedRedirect((url) => router.replace(url)), [router]);
  return (
    <QueryClientProvider client={queryClient}>
      <MockProvider>
        {children}
        {env.dataSource === 'mock' && clientFeatures.mockDevMenu && (
          <React.Suspense fallback={null}>
            <MockDevMenu />
          </React.Suspense>
        )}
      </MockProvider>
    </QueryClientProvider>
  );
}
