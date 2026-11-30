import type { User } from './types';

/**
 * Every user-scoped key starts with the user id and agency id (spine §5.4), so one user's cache can
 * never answer another user's query, and `clear()` on logout drops everything.
 */
export function scope(user: Pick<User, 'id' | 'agency'> | null): readonly [string, string, string] {
  return ['u', user?.id ?? 'anonymous', user?.agency?.id ?? '-'] as const;
}

export const queryKeys = {
  me: ['me'] as const,
  appConfig: ['app-config'] as const,
  bookings: (user: Pick<User, 'id' | 'agency'> | null, surface: string, query: unknown) => [...scope(user), 'bookings', surface, query] as const,
  booking: (user: Pick<User, 'id' | 'agency'> | null, surface: string, id: string) => [...scope(user), 'booking', surface, id] as const,
  /** Prefix for everything of the agency surface (invalidated after agency mutations). */
  agency: (user: Pick<User, 'id' | 'agency'> | null, ...rest: unknown[]) => [...scope(user), 'agency', ...rest] as const,
  /** Prefix for everything of the admin surface. */
  admin: (user: Pick<User, 'id' | 'agency'> | null, ...rest: unknown[]) => [...scope(user), 'admin', ...rest] as const,
};
