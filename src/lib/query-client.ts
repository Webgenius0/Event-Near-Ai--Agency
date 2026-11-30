import { QueryClient } from '@tanstack/react-query';
import { isApiError } from './api/errors';

/** One QueryClient per browser tab. Logout calls `queryClient.clear()` (spine §5.4). */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Do not retry contract errors (401/403/404/409/422); retry transport and 5xx once.
        retry: (failureCount, error) => {
          if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
          return failureCount < 1;
        },
      },
      mutations: { retry: false },
    },
  });
}

let browserClient: QueryClient | null = null;

export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return createQueryClient();
  browserClient ??= createQueryClient();
  return browserClient;
}

/** Tests only. */
export function resetQueryClientForTests(): void {
  browserClient = null;
}
