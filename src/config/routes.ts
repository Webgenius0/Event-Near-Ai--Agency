/**
 * Route map shared by middleware (edge) and the app. Keep this file dependency-free.
 * Agency Dashboard only. The Super Admin Dashboard is a separate app and deployment (ADR-015, development/admin-frontend).
 */
export type WebRole = 'agency_admin' | 'super_admin';

/** Non-secret role hint for the middleware guard (UX only — the API still answers 403). Never a token. */
export const ROLE_HINT_COOKIE = 'en_role';
export const LOCALE_COOKIE = 'NEXT_LOCALE';

export const routes = {
  login: '/login',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
  accessRestricted: '/access-restricted',
  /** Public fallback pages for app email links opened on a computer (BUG-005, NFR-21). Same paths as the app. */
  appInvitePrefix: '/auth/invite',
  appResetPassword: '/auth/reset-password',
  agencyHome: '/agency',
  agencyCompanions: '/agency/companions',
  agencyFamilies: '/agency/families',
  agencyBookings: '/agency/bookings',
  agencyServices: '/agency/services',
  agencyNewService: '/agency/services/new',
  agencyServiceCategories: '/agency/services/categories',
  agencySchedule: '/agency/schedule',
  agencyMessages: '/agency/messages',
  agencyPayments: '/agency/payments',
  agencyReports: '/agency/reports',
  agencySettings: '/agency/settings',
  agencyNotifications: '/agency/notifications',
} as const;

/** Protected prefixes of this app. super_admin has none here: it uses the separate Super Admin app (ADR-015). */
export const PORTAL_PREFIX: Partial<Record<WebRole, string>> = {
  agency_admin: '/agency',
};

export function isWebRole(role: unknown): role is WebRole {
  return role === 'agency_admin' || role === 'super_admin';
}

/** A super_admin signed in on the agency host lands on G-05 Access restricted (their app is the Super Admin host). */
export function homePathForRole(role: WebRole): string {
  return role === 'agency_admin' ? routes.agencyHome : routes.accessRestricted;
}

/** Which role a protected path needs, or null for public paths. */
export function requiredRoleForPath(pathname: string): WebRole | null {
  for (const [role, prefix] of Object.entries(PORTAL_PREFIX) as [WebRole, string][]) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return role;
  }
  return null;
}

/** Only same-origin portal paths are accepted as ?next= targets (no open redirect). */
export function safeNextPath(next: string | null | undefined, role: WebRole): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return homePathForRole(role);
  return requiredRoleForPath(next) === role ? next : homePathForRole(role);
}

export const appInvitePath = (token: string) => `${routes.appInvitePrefix}/${encodeURIComponent(token)}`;
export const appResetPasswordPath = (token: string, email: string) =>
  `${routes.appResetPassword}?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
export const agencyCompanionPath =(companionId: string) => `${routes.agencyCompanions}/${encodeURIComponent(companionId)}`;
export const agencyFamilyPath = (familyId: string) => `${routes.agencyFamilies}/${encodeURIComponent(familyId)}`;
export const agencyServicePath = (serviceId: string) => `${routes.agencyServices}/${encodeURIComponent(serviceId)}`;
export const agencyServiceEditPath = (serviceId: string) => `${agencyServicePath(serviceId)}/edit`;
export const agencyServiceEligibilityPath = (serviceId: string) => `${agencyServicePath(serviceId)}/eligibility`;
export const agencyBookingPath = (bookingId: string) => `${routes.agencyBookings}/${encodeURIComponent(bookingId)}`;
export const agencyPaymentPath = (paymentId: string) => `${routes.agencyPayments}/${encodeURIComponent(paymentId)}`;
export const agencyConversationPath = (conversationId: string) => `${routes.agencyMessages}/${encodeURIComponent(conversationId)}`;
/** Bookings list views (G-35 all · G-36 new requests · confirmed visits without a companion · G-37 cancelled). */
export type AgencyBookingsView = 'all' | 'requests' | 'unassigned' | 'cancelled';
export const agencyBookingsViewPath = (view: AgencyBookingsView) => (view === 'all' ? routes.agencyBookings : `${routes.agencyBookings}?view=${view}`);

