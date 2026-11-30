'use client';

import * as React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import { newIdempotencyKey } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { queryKeys, scope } from '@/lib/api/query-keys';
import { useSingleFlightMutation } from '@/lib/api/single-flight';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { notificationsRepository } from '@/lib/api/repositories/notifications.repository';
import { meRepository } from '@/lib/api/repositories/me.repository';
import type { AgencyReportType, ListQuery } from '@/lib/api/types';
import { useSessionStore } from '@/stores/session.store';

/** Agency surface queries. Keys start with userId + agencyId (spine §5.4); the server applies ISO-A. */
function useAgencyKey() {
  const user = useSessionStore((s) => s.user);
  return { user, enabled: user !== null, key: (...rest: unknown[]) => queryKeys.agency(user, ...rest) };
}

export function useAgencyOverview() {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('overview'), queryFn: () => agencyRepository.overview(), enabled });
}

export function useStripeAccount() {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('stripe-account'), queryFn: () => agencyRepository.stripeAccount(), enabled });
}

export function useAgencyCompanions(query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('companions', query), queryFn: ({ signal }) => agencyRepository.companions(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useAgencyCompanion(companionId: string) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('companion', companionId), queryFn: () => agencyRepository.companion(companionId), enabled });
}

export function useCompanionDocuments(companionId: string, query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('companion', companionId, 'documents', query), queryFn: ({ signal }) => agencyRepository.documents(companionId, query, signal), enabled });
}

export function useCompanionAvailability(companionId: string, from: string, to: string) {
  const { enabled, key } = useAgencyKey();
  return useQuery({
    queryKey: key('companion', companionId, 'availability', from, to),
    queryFn: () => agencyRepository.availability(companionId, from, to),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useInvitations(query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('invitations', query), queryFn: ({ signal }) => agencyRepository.invitations(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useFamilyInvitations(query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('family-invitations', query), queryFn: ({ signal }) => agencyRepository.familyInvitations(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useAgencyFamilies(query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('families', query), queryFn: ({ signal }) => agencyRepository.families(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useAgencyFamily(familyId: string) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('family', familyId), queryFn: () => agencyRepository.family(familyId), enabled });
}

export function useFamilyConversations(familyId: string, query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({
    queryKey: key('family', familyId, 'conversations', query),
    queryFn: ({ signal }) => agencyRepository.familyConversations(familyId, query, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAgencyServices(query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('services', query), queryFn: ({ signal }) => agencyRepository.services(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useAgencyService(serviceId: string) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('service', serviceId), queryFn: () => agencyRepository.service(serviceId), enabled });
}

export function useAgencyBooking(bookingId: string) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('booking', bookingId), queryFn: () => agencyRepository.booking(bookingId), enabled });
}

export function useBookingHistory(bookingId: string) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('booking', bookingId, 'history'), queryFn: () => agencyRepository.bookingHistory(bookingId), enabled });
}

/** Conflict check before assign / reschedule (G-49). Runs only once a companion (or new time) is chosen. */
export function useBookingConflicts(bookingId: string, params: { companionId?: string; startsAt?: string; durationMinutes?: number } | null) {
  const { enabled, key } = useAgencyKey();
  return useQuery({
    queryKey: key('booking', bookingId, 'conflicts', params),
    queryFn: ({ signal }) => agencyRepository.bookingConflicts(bookingId, params ?? {}, signal),
    enabled: enabled && params !== null,
    staleTime: 0,
  });
}

/**
 * One Idempotency-Key per attempt (spine §2). A retry after a network error or 5xx reuses the key, so
 * the server never applies the action twice; any answer from the server (2xx / 4xx) ends the attempt.
 */
export function useIdempotencyKey() {
  const ref = React.useRef<string | null>(null);
  return React.useMemo(
    () => ({
      current: () => (ref.current ??= newIdempotencyKey()),
      settle: (error?: unknown) => {
        const retryable = error instanceof ApiError && (error.code === 'NETWORK_ERROR' || error.status >= 500);
        if (!retryable) ref.current = null;
      },
    }),
    [],
  );
}

/**
 * Agency mutation: waits for the (mock) response — no optimistic UI for state changes (04-experience-spec §1) —
 * then refetches the agency surface and shows the success toast. Errors are left to the caller (shown inline).
 * Single-flight: a double click sends one request (NFR-12, BUG-004).
 */
export function useAgencyMutation<Args, Result>(mutationFn: (args: Args) => Promise<Result>, successMessage?: (result: Result) => string) {
  const client = useQueryClient();
  const { user } = useAgencyKey();
  return useSingleFlightMutation({
    mutationFn,
    onSuccess: async (result) => {
      // Everything of this user: agency screens and the booking lists (keys under `bookings`).
      await client.invalidateQueries({ queryKey: scope(user) });
      if (successMessage) toast(successMessage(result));
    },
  });
}

// ─── Scheduling (G-50–G-56) ──────────────────────────────────────────────────
export function useAgencySchedule(range: { from: string; to: string; companionId: string | null }) {
  const { enabled, key } = useAgencyKey();
  return useQuery({
    queryKey: key('schedule', range),
    queryFn: ({ signal }) => agencyRepository.schedule(range, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

// ─── Payments, payouts, reports, settings, notifications (TASK-020) ─────────
export function useAgencyPayments(query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('payments', query), queryFn: ({ signal }) => agencyRepository.payments(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useAgencyPayment(paymentId: string) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('payment', paymentId), queryFn: () => agencyRepository.payment(paymentId), enabled });
}

export function useAgencyRefunds(query: ListQuery) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('refunds', query), queryFn: ({ signal }) => agencyRepository.refunds(query, signal), enabled, placeholderData: keepPreviousData });
}

export function useFinancialSummary(range: { from?: string; to?: string }) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('financial-summary', range), queryFn: () => agencyRepository.financialSummary(range), enabled, placeholderData: keepPreviousData });
}

export function useAgencyReport(type: AgencyReportType, range: { from?: string; to?: string }, active = true) {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('report', type, range), queryFn: () => agencyRepository.report(type, range), enabled: enabled && active, placeholderData: keepPreviousData });
}

export function useAgencyProfile() {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('profile'), queryFn: () => agencyRepository.profile(), enabled });
}

export function useAgencySettings() {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('settings'), queryFn: () => agencyRepository.settings(), enabled });
}

/** G-82 notification toggles (the signed-in user's own preferences). */
export function useNotificationPreferences() {
  const { enabled, key } = useAgencyKey();
  return useQuery({ queryKey: key('notification-preferences'), queryFn: () => meRepository.notificationPreferences(), enabled });
}

/** Bell badge polls like the chat badge (no real-time channel in Phase 1). */
export const NOTIFICATION_POLL_MS = 30_000;

export function useNotifications(query: ListQuery, options: { poll?: boolean } = {}) {
  const { enabled, key } = useAgencyKey();
  return useQuery({
    queryKey: key('notifications', query),
    queryFn: ({ signal }) => notificationsRepository.list(query, signal),
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: options.poll ? NOTIFICATION_POLL_MS : false,
  });
}
