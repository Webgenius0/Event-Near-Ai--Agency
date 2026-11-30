import type { components } from '@/types/openapi.generated';

/**
 * Feature flags (spine §5.3): an unfinished or TBD feature is hidden, never shown as a dead button.
 * Server flags come from GET /app-config → features.*; `false` hides the entry point.
 * Client flags gate screens that are not built yet in Phase 1 (each feature task flips its own flag).
 */
export type ServerFeatureFlags = components['schemas']['FeatureFlags'];

export const clientFeatures = {
  /** Mock dev menu (latency, error rate, large table set, reset). Never in production. */
  mockDevMenu: process.env.NEXT_PUBLIC_APP_ENV !== 'production',
  /** Pseudo-locale (en-XA) to find hard-coded strings and clipping. Never in production. */
  pseudoLocale: process.env.NEXT_PUBLIC_APP_ENV !== 'production',
} as const;

/** Safe defaults until /app-config has loaded: everything optional is off. */
export const defaultServerFeatures: ServerFeatureFlags = {
  saved_cards: false,
  offline_visit_actions: false,
  agency_mark_completed: false,
  refund_requests: false,
  subscriptions: false,
  commission: false,
  dark_mode: false,
};

export function isServerFeatureOn(flags: ServerFeatureFlags | undefined, key: keyof ServerFeatureFlags): boolean {
  return (flags ?? defaultServerFeatures)[key] === true;
}
