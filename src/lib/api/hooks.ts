'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSessionStore } from '@/stores/session.store';
import { queryKeys } from './query-keys';
import { bookingsRepository } from './repositories/bookings.repository';
import type { BookingSurface } from './repositories/bookings.repository';
import { configRepository } from './repositories/config.repository';
import { session } from './session';
import type { ListQuery } from './types';

/** Current user (GET /me). Enabled only inside the signed-in portals. */
export function useMe(enabled = true) {
  return useQuery({ queryKey: queryKeys.me, queryFn: () => session.me(), enabled, staleTime: 5 * 60_000 });
}

/** GET /app-config: feature flags, demo_mode, support contacts. */
export function useAppConfig() {
  return useQuery({ queryKey: queryKeys.appConfig, queryFn: () => configRepository.get(), staleTime: Infinity });
}

/** Server-paginated bookings; keeps the previous page visible while the next one loads. */
export function useBookings(surface: BookingSurface, query: ListQuery) {
  const user = useSessionStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.bookings(user, surface, query),
    queryFn: ({ signal }) => bookingsRepository.list(surface, query, signal),
    enabled: user !== null,
    placeholderData: keepPreviousData,
  });
}
