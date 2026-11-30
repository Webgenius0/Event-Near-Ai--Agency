'use client';

import * as React from 'react';
import { env } from '@/config/env';

/**
 * DATA_SOURCE=mock: start MSW before any request is made. DATA_SOURCE=api: render immediately.
 * The rest of the app never knows which one is active (spine §4).
 */
export function MockProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = React.useState(env.dataSource !== 'mock');
  React.useEffect(() => {
    if (env.dataSource !== 'mock') return;
    let cancelled = false;
    import('@/mocks/browser')
      .then(({ startMockWorker }) => startMockWorker())
      .then(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, []);
  if (!ready) return null;
  return <>{children}</>;
}
