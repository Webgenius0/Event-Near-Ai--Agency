import type { components } from '@/types/openapi.generated';

/** Contract schema shortcut: `Schema<'Booking'>`. Request/response types come from openapi.yaml (openapi-typescript). */
export type Schema<Name extends keyof components['schemas']> = components['schemas'][Name];

export type User = Schema<'User'>;
export type AuthSession = Schema<'AuthSession'>;
export type TwoFactorChallenge = Schema<'TwoFactorChallenge'>;
export type Booking = Schema<'Booking'>;
export type AppConfig = Schema<'AppConfig'>;
export type AgencyOverview = Schema<'AgencyOverview'>;
export type StripeAccount = Schema<'StripeAccount'>;
export type AgencyCompanion = Schema<'AgencyCompanion'>;
export type CompanionDocument = Schema<'CompanionDocument'>;
export type Invitation = Schema<'Invitation'>;
/** ADR-018 (proposed): a family joins through its agency's invitation. */
export type FamilyInvitation = Schema<'FamilyInvitation'>;
export type AgencyFamily = Schema<'AgencyFamily'>;
export type AvailabilityRange = Schema<'AvailabilityRange'>;
export type Conversation = Schema<'Conversation'>;
export type ConversationParticipant = Schema<'ConversationParticipant'>;
export type Message = Schema<'Message'>;
export type ImageAttachment = Schema<'ImageAttachment'>;
export type TypingState = Schema<'TypingState'>;
export type AgencySchedule = Schema<'AgencySchedule'>;
export type Service = Schema<'Service'>;
export type ServiceInput = Schema<'ServiceInput'>;
export type ServiceCategory = Schema<'ServiceCategory'>;
export type WeeklyTimeRange = Schema<'WeeklyTimeRange'>;
export type AssignmentConflict = Schema<'AssignmentConflict'>;
export type BookingStatusChange = Schema<'BookingStatusChange'>;
export type BookingAction = Schema<'BookingAction'>;
export type Agency = Schema<'Agency'>;
export type AdminDashboard = Schema<'AdminDashboard'>;
export type AgencyPerformance = Schema<'AgencyPerformance'>;
export type AdminFamily = Schema<'AdminFamily'>;
export type AdminCompanion = Schema<'AdminCompanion'>;
export type AuditLog = Schema<'AuditLog'>;
export type PaginationMeta = Schema<'PaginationMeta'>;
export type ApiErrorBody = Schema<'Error'>;
export type Payment = Schema<'Payment'>;
export type Refund = Schema<'Refund'>;
export type FinancialSummary = Schema<'FinancialSummary'>;
export type StripeOnboardingLink = Schema<'StripeOnboardingLink'>;
export type Report = Schema<'Report'>;
export type AgencyReportType = Schema<'AgencyReportType'>;
export type AgencySettings = Schema<'AgencySettings'>;
export type AgencySettingsUpdate = Schema<'AgencySettingsUpdate'>;
export type AgencyProfileUpdate = Schema<'AgencyProfileUpdate'>;
export type AppNotification = Schema<'Notification'>;
export type ErrorCode = Schema<'ErrorCode'>;
export type BookingIssue = Schema<'BookingIssue'>;
export type BookingIssueUpdate = Schema<'BookingIssueUpdate'>;
export type Dispute = Schema<'Dispute'>;
export type PaymentRelease = Schema<'PaymentRelease'>;
export type SupportTicket = Schema<'SupportTicket'>;
export type SupportTicketUpdate = Schema<'SupportTicketUpdate'>;
export type Review = Schema<'Review'>;
export type ReviewModeration = Schema<'ReviewModeration'>;
/** Stored platform settings: every field present (the contract's `required` list). */
export type PlatformSettings = Required<Schema<'PlatformSettings'>>;
export type PlatformSettingsUpdate = Schema<'PlatformSettingsUpdate'>;
export type AdminExportResource = 'payments' | 'refunds' | 'disputes' | 'reviews' | 'audit_logs';

/** `{ data, meta? }` success envelope (spine §2). */
export interface Envelope<T> {
  data: T;
  meta?: PaginationMeta;
}

export interface Page<T> {
  data: T[];
  meta: PaginationMeta;
}

/** List query (`?page=&per_page=&sort=&filter[...]=`). Clients never filter large lists locally. */
export interface ListQuery {
  page?: number;
  perPage?: number;
  sort?: string;
  filter?: Record<string, string | readonly string[] | boolean | undefined>;
}
