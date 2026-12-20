import { apiClient } from '../client';
import type {
  AgencyCompanion,
  AssignmentConflict,
  BookingStatusChange,
  Service,
  ServiceInput,
  AgencyFamily,
  AgencyOverview,
  AgencySchedule,
  AvailabilityRange,
  Booking,
  CompanionDocument,
  Conversation,
  FamilyInvitation,
  Invitation,
  ListQuery,
  StripeAccount,
  Agency,
  AgencyProfileUpdate,
  AgencyReportType,
  AgencySettings,
  AgencySettingsUpdate,
  FinancialSummary,
  Payment,
  Refund,
  Report,
  StripeOnboardingLink,
} from '../types';

/** Agency Dashboard surface (`/agency/*`, ISO-A: the server scopes everything to the session agency). */
const id = (value: string) => encodeURIComponent(value);

export type StripeAccountDetails = StripeAccount & {
  stripe_account_id?: string | null;
  publishable_key?: string | null;
  has_secret_key?: boolean;
};

export interface SaveStripeAccountInput {
  stripe_account_id?: string | null;
  publishable_key?: string | null;
  secret_key?: string | null;
}

export const agencyRepository = {
  overview: (range?: { from: string; to: string }) =>
    apiClient.get<AgencyOverview>('/agency/overview', range ? { query: { 'filter[from]': range.from, 'filter[to]': range.to } } : {}),
  stripeAccount: () => apiClient.get<StripeAccountDetails>('/agency/stripe-account'),
  saveStripeAccount: (body: SaveStripeAccountInput) => apiClient.put<StripeAccountDetails>('/agency/stripe-account', body),
  disconnectStripeAccount: () => apiClient.delete<StripeAccountDetails>('/agency/stripe-account'),

  companions: (query: ListQuery, signal?: AbortSignal) => apiClient.page<AgencyCompanion>('/agency/companions', query, signal),
  companion: (companionId: string) => apiClient.get<AgencyCompanion>(`/agency/companions/${id(companionId)}`),
  deleteCompanion: (companionId: string) => apiClient.delete<void>(`/agency/companions/${id(companionId)}`),
  activateCompanion: (companionId: string) => apiClient.post<AgencyCompanion>(`/agency/companions/${id(companionId)}/activate`),
  suspendCompanion: (companionId: string, reason: string | null) =>
    apiClient.post<AgencyCompanion>(`/agency/companions/${id(companionId)}/suspend`, { reason }),
  /** G-13 Service eligibility "Edit": which of this agency's services the companion can be booked for. */
  setCompanionServices: (companionId: string, serviceIds: string[]) =>
    apiClient.put<AgencyCompanion>(`/agency/companions/${id(companionId)}/services`, { service_ids: serviceIds }),
  availability: (companionId: string, from: string, to: string) =>
    apiClient.get<AvailabilityRange[]>(`/agency/companions/${id(companionId)}/availability`, { query: { from, to } }),
  documents: (companionId: string, query: ListQuery, signal?: AbortSignal) =>
    apiClient.page<CompanionDocument>(`/agency/companions/${id(companionId)}/documents`, query, signal),
  requestDocument: (companionId: string, body: { type: string; type_label: string; required: boolean; note?: string }) =>
    apiClient.post<CompanionDocument>(`/agency/companions/${id(companionId)}/documents`, body),
  companionBookings: (companionId: string, query: ListQuery, signal?: AbortSignal) =>
    apiClient.page<Booking>(`/agency/companions/${id(companionId)}/bookings`, query, signal),
  approveDocument: (documentId: string) => apiClient.post<CompanionDocument>(`/agency/documents/${id(documentId)}/approve`),
  rejectDocument: (documentId: string, reason: string) => apiClient.post<CompanionDocument>(`/agency/documents/${id(documentId)}/reject`, { reason }),

  invitations: (query: ListQuery, signal?: AbortSignal) => apiClient.page<Invitation>('/agency/invitations', query, signal),
  invite: (body: { email: string; full_name?: string; message?: string }) => apiClient.post<Invitation>('/agency/invitations', body),
  resendInvitation: (invitationId: string) => apiClient.post<Invitation>(`/agency/invitations/${id(invitationId)}/resend`),
  revokeInvitation: (invitationId: string) => apiClient.post<Invitation>(`/agency/invitations/${id(invitationId)}/revoke`),
  // ADR-018 (proposed, Phase 1 mock): families join by invitation; no email is sent until Phase 2.
  familyInvitations: (query: ListQuery, signal?: AbortSignal) => apiClient.page<FamilyInvitation>('/agency/family-invitations', query, signal),
  inviteFamily: (body: { full_name: string; email: string; message?: string }) => apiClient.post<FamilyInvitation>('/agency/family-invitations', body),
  resendFamilyInvitation: (invitationId: string) => apiClient.post<FamilyInvitation>(`/agency/family-invitations/${id(invitationId)}/resend`),
  revokeFamilyInvitation: (invitationId: string) => apiClient.post<FamilyInvitation>(`/agency/family-invitations/${id(invitationId)}/revoke`),

  families: (query: ListQuery, signal?: AbortSignal) => apiClient.page<AgencyFamily>('/agency/families', query, signal),
  family: (familyId: string) => apiClient.get<AgencyFamily>(`/agency/families/${id(familyId)}`),
  familyBookings: (familyId: string, query: ListQuery, signal?: AbortSignal) =>
    apiClient.page<Booking>(`/agency/families/${id(familyId)}/bookings`, query, signal),
  familyConversations: (familyId: string, query: ListQuery, signal?: AbortSignal) =>
    apiClient.page<Conversation>('/conversations', { ...query, filter: { ...query.filter, family_id: familyId } }, signal),

  // Services (G-27–G-34)
  services: (query: ListQuery, signal?: AbortSignal) => apiClient.page<Service>('/agency/services', query, signal),
  service: (serviceId: string) => apiClient.get<Service>(`/agency/services/${id(serviceId)}`),
  createService: (body: ServiceInput) => apiClient.post<Service>('/agency/services', body),
  updateService: (serviceId: string, body: ServiceInput) => apiClient.patch<Service>(`/agency/services/${id(serviceId)}`, body),
  setServiceCompanions: (serviceId: string, companionIds: string[]) =>
    apiClient.put<Service>(`/agency/services/${id(serviceId)}/companions`, { companion_ids: companionIds }),

  // Scheduling (G-50–G-56): bounded range (≤ 42 days), not paginated.
  schedule: (range: { from: string; to: string; companionId?: string | null }, signal?: AbortSignal) =>
    apiClient.get<AgencySchedule>('/agency/schedule', { query: { from: range.from, to: range.to, 'filter[companion_id]': range.companionId ?? undefined }, signal }),

  // Booking actions (G-35–G-49). Every action is 🔑: one Idempotency-Key per attempt (see useIdempotencyKey).
  booking: (bookingId: string) => apiClient.get<Booking>(`/agency/bookings/${id(bookingId)}`),
  bookingHistory: (bookingId: string) => apiClient.get<BookingStatusChange[]>(`/agency/bookings/${id(bookingId)}/status-history`),
  bookingConflicts: (bookingId: string, params: { companionId?: string; startsAt?: string; durationMinutes?: number }, signal?: AbortSignal) =>
    apiClient.get<AssignmentConflict[]>(`/agency/bookings/${id(bookingId)}/conflicts`, {
      query: { companion_id: params.companionId, starts_at: params.startsAt, duration_minutes: params.durationMinutes },
      signal,
    }),
  confirmBooking: (bookingId: string, idempotencyKey: string) => apiClient.post<Booking>(`/agency/bookings/${id(bookingId)}/confirm`, undefined, { idempotencyKey }),
  declineBooking: (bookingId: string, reason: string, idempotencyKey: string) =>
    apiClient.post<Booking>(`/agency/bookings/${id(bookingId)}/decline`, { reason }, { idempotencyKey }),
  cancelBooking: (bookingId: string, reason: string, idempotencyKey: string) =>
    apiClient.post<Booking>(`/agency/bookings/${id(bookingId)}/cancel`, { reason }, { idempotencyKey }),
  refundBooking: (bookingId: string, body: { amount_cents: number; note: string | null }, idempotencyKey: string) =>
    apiClient.post<Booking>(`/agency/bookings/${id(bookingId)}/refund`, body, { idempotencyKey }),
  assignCompanion: (bookingId: string, body: { companion_id: string; acknowledge_conflicts: boolean }, idempotencyKey: string) =>
    apiClient.post<Booking>(`/agency/bookings/${id(bookingId)}/assign`, body, { idempotencyKey }),
  rescheduleBooking: (bookingId: string, body: { starts_at: string; reason: string | null; acknowledge_conflicts: boolean }, idempotencyKey: string) =>
    apiClient.post<Booking>(`/agency/bookings/${id(bookingId)}/reschedule`, body, { idempotencyKey }),

  // ─── Payments, payouts, reports, profile & settings (TASK-020, G-62–G-82) ───
  payments: (query: ListQuery, signal?: AbortSignal) => apiClient.page<Payment>('/agency/payments', query, signal),
  payment: (paymentId: string) => apiClient.get<Payment>(`/agency/payments/${id(paymentId)}`),
  refunds: (query: ListQuery, signal?: AbortSignal) => apiClient.page<Refund>('/agency/refunds', query, signal),
  financialSummary: (range: { from?: string; to?: string }) =>
    apiClient.get<FinancialSummary>('/agency/financial-summary', { query: { 'filter[from]': range.from, 'filter[to]': range.to } }),
  stripeOnboardingLink: () => apiClient.post<StripeOnboardingLink>('/agency/stripe-account/onboarding-link'),
  report: (type: AgencyReportType, range: { from?: string; to?: string }) =>
    apiClient.get<Report>(`/agency/reports/${id(type)}`, { query: { 'filter[from]': range.from, 'filter[to]': range.to } }),
  reportCsv: (type: AgencyReportType, range: { from?: string; to?: string }) =>
    apiClient.file(`/agency/reports/${id(type)}`, { 'filter[from]': range.from, 'filter[to]': range.to }),
  exportCsv: (resource: 'payments' | 'refunds' | 'companions' | 'families', query: ListQuery) => apiClient.file(`/agency/exports/${resource}`, { ...query, page: undefined, perPage: undefined }),
  profile: () => apiClient.get<Agency>('/agency/profile'),
  updateProfile: (body: AgencyProfileUpdate) => apiClient.patch<Agency>('/agency/profile', body),
  uploadLogo: (image: File) => {
    const form = new FormData();
    form.append('image', image, image.name);
    return apiClient.post<Agency>('/agency/logo', form);
  },
  settings: () => apiClient.get<AgencySettings>('/agency/settings'),
  updateSettings: (body: AgencySettingsUpdate) => apiClient.patch<AgencySettings>('/agency/settings', body),
};
