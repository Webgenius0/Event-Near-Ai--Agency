/**
 * In-memory mock database built from the contract fixtures (TASK-003, copied by sync-contracts.sh).
 * State lives per tab and resets on reload (spine §4). `resetDb()` restores the fixtures.
 */
import agenciesJson from './fixtures/agencies.json';
import auditLogsJson from './fixtures/audit-logs.json';
import bookingsJson from './fixtures/bookings.json';
import bookingsLargeJson from './fixtures/bookings-large.json';
import companionsJson from './fixtures/companions.json';
import configJson from './fixtures/config.json';
import demoAccountsJson from './fixtures/demo-accounts.json';
import documentsJson from './fixtures/documents.json';
import familiesJson from './fixtures/families.json';
import invitationsJson from './fixtures/invitations.json';
import manifestJson from './fixtures/manifest.json';
import messagingJson from './fixtures/messaging.json';
import notificationsJson from './fixtures/notifications.json';
import paymentsJson from './fixtures/payments.json';
import reviewsJson from './fixtures/reviews.json';
import servicesJson from './fixtures/services.json';
import supportJson from './fixtures/support.json';
import usersJson from './fixtures/users.json';
import type { Schema } from '@/lib/api/types';

export interface DemoAccount {
  user_id: string;
  email: string;
  password: string;
  role: Schema<'UserRole'>;
  scenario: string;
  two_factor_code: string | null;
}

/** Calendar block a companion set (fixtures `availability_blocks`, mock-only shape). */
export interface AvailabilityBlock {
  id: string;
  type: 'available' | 'blocked';
  starts_at: string;
  ends_at: string;
  note: string | null;
}

export interface MockDb {
  users: Schema<'User'>[];
  accounts: DemoAccount[];
  agencies: Schema<'Agency'>[];
  bookings: Schema<'Booking'>[];
  bookingsLarge: Schema<'Booking'>[];
  appConfig: Schema<'AppConfig'>;
  services: Schema<'Service'>[];
  stripeAccounts: Record<string, Schema<'StripeAccount'>>;
  /** Platform view of every companion (Super Admin), with all agency associations. */
  companions: Schema<'AdminCompanion'>[];
  /** agency id → that agency's relationships (the only rows an agency session may read, ISO-A). */
  agencyCompanions: Record<string, Schema<'AgencyCompanion'>[]>;
  availabilityBlocks: Record<string, AvailabilityBlock[]>;
  documents: Schema<'CompanionDocument'>[];
  invitations: Schema<'Invitation'>[];
  /** Emailed invitation tokens → invitation (fixtures `invitation_links`, mock-only; the server keeps them hashed). */
  invitationLinks: { token: string; invitation_id: string }[];
  families: Schema<'AdminFamily'>[];
  /** agency id → families who booked that agency (ISO-A). */
  agencyFamilies: Record<string, Schema<'AgencyFamily'>[]>;
  /** agency id → families it invited (ADR-018, proposed contract; mock only in Phase 1). */
  familyInvitations: Record<string, Schema<'FamilyInvitation'>[]>;
  conversations: Schema<'Conversation'>[];
  /** conversation id → messages, oldest first (fixtures `messages`). */
  messages: Record<string, Schema<'Message'>[]>;
  /** conversation id → user id → last read instant (fixtures `read_markers`). */
  readMarkers: Record<string, Record<string, string>>;
  auditLogs: Schema<'AuditLog'>[];
  /** booking id → status changes, oldest first (fixtures `status_history`). */
  statusHistory: Record<string, Schema<'BookingStatusChange'>[]>;
  // Payments, reports, settings, notifications (TASK-020).
  /** Payments with their release, refunds and disputes (fixtures `payments.json`). */
  payments: Schema<'Payment'>[];
  /** agency id → service settings (G-81). */
  agencySettings: Record<string, Schema<'AgencySettings'>>;
  reviews: Schema<'Review'>[];
  /** user id → notifications. */
  notifications: Record<string, Schema<'Notification'>[]>;
  /** user id → notification preferences (G-82; fixtures `notification_preferences`). */
  notificationPreferences: Record<string, Schema<'NotificationPreferences'>>;
  // Super Admin monitoring, support, settings (TASK-022).
  /** Reported booking issues (fixtures `booking_issues`); each one is mirrored in its booking's `issues`. */
  bookingIssues: Schema<'BookingIssue'>[];
  supportTickets: Schema<'SupportTicket'>[];
  /** Source of truth for `GET /app-config` (see `appConfigFromSettings`). */
  platformSettings: PlatformSettings;
}

/** Stored settings: every field present (the contract's `required` list). */
export type PlatformSettings = Required<Schema<'PlatformSettings'>>;

/**
 * Platform settings → the public app config both clients read (chat image limits, support contacts,
 * draft TTL, feature flags). Q-009 / Q-010 flags stay off whatever the settings say (spine §7).
 */
export function appConfigFromSettings(settings: PlatformSettings, base: Schema<'AppConfig'>): Schema<'AppConfig'> {
  return {
    ...base,
    chat_image: { ...base.chat_image, max_mb: settings.chat_image_max_mb, max_px: settings.chat_image_max_px, max_count: settings.chat_image_max_count },
    support: { email: settings.support_email, phone: settings.support_phone },
    booking_draft_ttl_hours: settings.booking_draft_ttl_hours,
    document_upload: { ...base.document_upload, max_mb: settings.document_upload_max_mb },
    features: { ...settings.features, offline_visit_actions: false, agency_mark_completed: false },
  };
}

const DAY_MS = 86_400_000;
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const ANCHOR_NOW = manifestJson.anchor_now;

/** Whole days between the fixture anchor and `now` (keeps visit times on the hour). */
export function shiftDaysFor(now: Date): number {
  return Math.floor((now.getTime() - Date.parse(ANCHOR_NOW)) / DAY_MS);
}

/** Deep clone that moves every instant and calendar date by `days` (fixtures/README.md rule 4). */
export function shiftTimes<T>(value: T, days: number): T {
  if (days === 0) return structuredClone(value);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, child] of Object.entries(v)) out[k] = walk(child);
      return out;
    }
    if (typeof v === 'string') {
      if (INSTANT_RE.test(v)) return new Date(Date.parse(v) + days * DAY_MS).toISOString().replace('.000Z', 'Z');
      if (DATE_RE.test(v)) return new Date(Date.parse(`${v}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
    }
    return v;
  };
  return walk(value) as T;
}

let mockNow: () => Date = () => new Date();
let timeShift = true;

/** Tests pin "now" to the fixture anchor so data is deterministic. */
export function configureMockClock(options: { now?: () => Date; shift?: boolean }): void {
  if (options.now) mockNow = options.now;
  if (options.shift !== undefined) timeShift = options.shift;
  db = build();
}

export function now(): Date {
  return timeShift ? mockNow() : new Date(ANCHOR_NOW);
}

function build(): MockDb {
  const days = timeShift ? shiftDaysFor(mockNow()) : 0;
  const platformSettings = structuredClone(configJson.platform_settings as unknown as PlatformSettings);
  return {
    users: shiftTimes(usersJson.users as Schema<'User'>[], days),
    accounts: structuredClone(demoAccountsJson.accounts as DemoAccount[]),
    agencies: shiftTimes(agenciesJson.agencies as unknown as Schema<'Agency'>[], days),
    bookings: shiftTimes(bookingsJson.bookings as unknown as Schema<'Booking'>[], days),
    bookingsLarge: shiftTimes(bookingsLargeJson.bookings as unknown as Schema<'Booking'>[], days),
    appConfig: appConfigFromSettings(platformSettings, structuredClone(configJson.app_config as Schema<'AppConfig'>)),
    services: shiftTimes(servicesJson.services as unknown as Schema<'Service'>[], days),
    stripeAccounts: shiftTimes(agenciesJson.stripe_accounts as unknown as Record<string, Schema<'StripeAccount'>>, days),
    companions: shiftTimes(companionsJson.companions as unknown as Schema<'AdminCompanion'>[], days),
    agencyCompanions: shiftTimes(companionsJson.agency_companions as unknown as Record<string, Schema<'AgencyCompanion'>[]>, days),
    availabilityBlocks: shiftTimes(companionsJson.availability_blocks as unknown as Record<string, AvailabilityBlock[]>, days),
    documents: shiftTimes(documentsJson.documents as unknown as Schema<'CompanionDocument'>[], days),
    invitations: shiftTimes(invitationsJson.invitations as unknown as Schema<'Invitation'>[], days),
    invitationLinks: invitationsJson.invitation_links.map(({ token, invitation_id }) => ({ token, invitation_id })),
    families: shiftTimes(familiesJson.families as unknown as Schema<'AdminFamily'>[], days),
    agencyFamilies: shiftTimes(familiesJson.agency_families as unknown as Record<string, Schema<'AgencyFamily'>[]>, days),
    familyInvitations: shiftTimes(familiesJson.family_invitations as unknown as Record<string, Schema<'FamilyInvitation'>[]>, days),
    conversations: shiftTimes(messagingJson.conversations as unknown as Schema<'Conversation'>[], days),
    messages: shiftTimes(messagingJson.messages as unknown as Record<string, Schema<'Message'>[]>, days),
    readMarkers: shiftTimes(messagingJson.read_markers as unknown as Record<string, Record<string, string>>, days),
    auditLogs: shiftTimes(auditLogsJson.audit_logs as unknown as Schema<'AuditLog'>[], days),
    statusHistory: shiftTimes(bookingsJson.status_history as unknown as Record<string, Schema<'BookingStatusChange'>[]>, days),
    payments: shiftTimes(paymentsJson.payments as unknown as Schema<'Payment'>[], days),
    agencySettings: structuredClone(agenciesJson.agency_settings as unknown as Record<string, Schema<'AgencySettings'>>),
    reviews: shiftTimes(reviewsJson.reviews as unknown as Schema<'Review'>[], days),
    notifications: shiftTimes(notificationsJson.notifications as unknown as Record<string, Schema<'Notification'>[]>, days),
    notificationPreferences: structuredClone(notificationsJson.notification_preferences as unknown as Record<string, Schema<'NotificationPreferences'>>),
    bookingIssues: shiftTimes(bookingsJson.booking_issues as unknown as Schema<'BookingIssue'>[], days),
    supportTickets: shiftTimes(supportJson.support_tickets as unknown as Schema<'SupportTicket'>[], days),
    platformSettings,
  };
}

let db: MockDb = build();

export function getDb(): MockDb {
  return db;
}

export function resetDb(): void {
  db = build();
}

/** Next free numeric id across a list of records (mock-created rows). */
export function nextId(rows: readonly { id: string }[]): string {
  return String(rows.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0) + 1);
}

export function nowIso(): string {
  return now().toISOString().replace(/\.\d{3}Z$/, 'Z');
}
