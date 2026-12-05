'use client';

import * as React from 'react';
import { BriefcaseBusiness, Calendar, ChartColumn, Clock, Heart, LayoutGrid, MessageSquare, ReceiptText, Sun, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DashboardShell } from '@/components/dashboard';
import type { Crumb, DashboardNavItem } from '@/components/dashboard';
import { DemoBadge, IsolationNotice } from '@/components/ui/notices';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { Toaster } from '@/components/ui/toast';
import { isNonProduction } from '@/config/env';
import { routes } from '@/config/routes';
import { useAppConfig, useMe } from '@/lib/api/hooks';
import { session } from '@/lib/api/session';
import { useUnreadConversationCount } from '@/features/agency/messages/hooks';
import { NotificationBell } from '@/features/agency/notifications/notification-bell';
import { ForcePasswordChange } from './force-password-change';

interface AgencyNavEntry {
  href: string;
  labelKey: 'overview' | 'bookings' | 'schedule' | 'companions' | 'families' | 'services' | 'messages' | 'paymentsRefunds' | 'reports' | 'agencySettings';
  icon: LucideIcon;
  /** Other paths that light up this entry. */
  alsoActive?: string[];
  exact?: boolean;
  unreadBadge?: boolean;
}

/** Sidebar order and icons from G-06 / G-08 (Lucide, the Figma icon set). */
export const AGENCY_NAV: AgencyNavEntry[] = [
  { href: routes.agencyHome, labelKey: 'overview', icon: LayoutGrid, exact: true },
  { href: routes.agencyBookings, labelKey: 'bookings', icon: Calendar },
  { href: routes.agencySchedule, labelKey: 'schedule', icon: Clock },
  { href: routes.agencyCompanions, labelKey: 'companions', icon: Users },
  { href: routes.agencyFamilies, labelKey: 'families', icon: Heart },
  { href: routes.agencyServices, labelKey: 'services', icon: BriefcaseBusiness },
  { href: routes.agencyMessages, labelKey: 'messages', icon: MessageSquare, unreadBadge: true },
  { href: routes.agencyPayments, labelKey: 'paymentsRefunds', icon: ReceiptText },
  { href: routes.agencyReports, labelKey: 'reports', icon: ChartColumn },
  { href: routes.agencySettings, labelKey: 'agencySettings', icon: Sun },
];

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function activeNavEntry(pathname: string): AgencyNavEntry | undefined {
  return AGENCY_NAV.find((e) => (e.exact ? pathname === e.href : under(pathname, e.href) || e.alsoActive?.some((p) => under(pathname, p))));
}

/**
 * Agency Dashboard frame (Phase 1C): DashboardShell + agency nav, unread badge, notification bell, user menu.
 * Middleware guards by role; this re-checks against GET /me (the role hint is not trusted).
 */
export function AgencyShell({ children }: { children: React.ReactNode }) {
  const nav = useTranslations('nav');
  const common = useTranslations('common');
  const dash = useTranslations('dashboard');
  const router = useRouter();
  const pathname = usePathname();
  const me = useMe();
  const config = useAppConfig();
  const [loggingOut, setLoggingOut] = React.useState(false);
  const isAgency = me.data?.role === 'agency_admin';
  const mustChangePassword = me.data?.must_change_password === true;

  React.useEffect(() => {
    if (me.data && me.data.role !== 'agency_admin') router.replace(`${routes.accessRestricted}?from=${encodeURIComponent(pathname)}`);
  }, [me.data, router, pathname]);

  async function logout() {
    setLoggingOut(true);
    try {
      await session.logout();
    } finally {
      router.replace(routes.login);
      router.refresh();
    }
  }

  const active = activeNavEntry(pathname);
  const items: DashboardNavItem[] = AGENCY_NAV.map((e) => ({
    href: e.href,
    label: nav(e.labelKey),
    icon: e.icon,
    active: e === active,
    badge: e.unreadBadge && isAgency && !mustChangePassword ? <UnreadBadge /> : undefined,
  }));

  const agencyName = me.data?.agency?.name ?? null;
  const breadcrumbFallback: Crumb[] = !active
    ? [{ label: common('agencyPortal') }]
    : active.exact
      ? [{ label: agencyName ?? common('agencyPortal') }, { label: nav(active.labelKey) }]
      : pathname === active.href
        ? [{ label: nav(active.labelKey), href: active.href }, { label: nav(active.labelKey) }]
        : [{ label: nav(active.labelKey), href: active.href }];

  const showDemo = isNonProduction || config.data?.demo_mode === true;

  return (
    <>
      <DashboardShell
        portalLabel={common('agencyPortal')}
        contextName={me.data ? agencyName : null}
        homeHref={routes.agencyHome}
        nav={items}
        breadcrumbFallback={breadcrumbFallback}
        onSearch={(q) => router.push(`${routes.agencyBookings}?q=${encodeURIComponent(q)}`)}
        topbarActions={isAgency && !mustChangePassword ? <NotificationBell href={routes.agencyNotifications} outlined panel /> : null}
        user={me.data ? { name: me.data.full_name, roleLabel: dash('roleAgencyAdmin'), settingsHref: routes.agencySettings } : null}
        onLogout={() => void logout()}
        loggingOut={loggingOut}
        sidebarFooter={
          <div className="flex flex-col gap-sm px-sm">
            {/* REQ-F-002.7: agency screens say the data is this agency's only (Q-022: the frames don't show it). */}
            <IsolationNotice />
            {showDemo && <DemoBadge className="self-start" />}
          </div>
        }
      >
        {me.isError ? (
          <ErrorState error={me.error} onRetry={() => void me.refetch()} />
        ) : isAgency ? (
          mustChangePassword ? (
            <ForcePasswordChange onDone={() => router.replace(routes.agencySettings)} />
          ) : (
            children
          )
        ) : (
          <ShellSkeleton />
        )}
      </DashboardShell>
      <Toaster />
    </>
  );
}

/** Conversations with unread messages. Hidden at zero. */
function UnreadBadge() {
  const nav = useTranslations('nav');
  const unread = useUnreadConversationCount();
  if (!unread.data) return null;
  return (
    <span className="rounded-full bg-action-primary px-sm text-caption-12 font-semibold text-on-brand" aria-label={nav('unread', { count: unread.data })}>
      {unread.data}
    </span>
  );
}

function ShellSkeleton() {
  const t = useTranslations('common');
  return (
    <div aria-busy className="flex flex-col gap-base">
      <p className="sr-only" role="status">
        {t('loading')}
      </p>
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
