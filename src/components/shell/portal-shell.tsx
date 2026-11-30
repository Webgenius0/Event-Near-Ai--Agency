'use client';

import * as React from 'react';
import { Banknote, BarChart3, BriefcaseBusiness, CalendarCheck, CalendarDays, Home, LogOut, Menu, MessagesSquare, Settings, UserRoundCheck, UsersRound, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { DemoBadge, IsolationNotice } from '@/components/ui/notices';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { Toaster } from '@/components/ui/toast';
import { isNonProduction } from '@/config/env';
import { routes } from '@/config/routes';
import type { WebRole } from '@/config/routes';
import { useAppConfig, useMe } from '@/lib/api/hooks';
import { session } from '@/lib/api/session';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/ui.store';
import { useUnreadConversationCount } from '@/features/agency/messages/hooks';
import { NotificationBell } from '@/features/agency/notifications/notification-bell';

interface NavItem {
  href: string;
  labelKey: 'overview' | 'dashboard' | 'agencies' | 'companions' | 'families' | 'bookings' | 'services' | 'schedule' | 'messages' | 'payments' | 'payouts' | 'reports' | 'settings' | 'support' | 'reviews' | 'audit';
  /** Shows the unread-conversations badge. */
  unreadBadge?: boolean;
  icon: LucideIcon;
  /** Home entries are active only on their exact path. */
  exact?: boolean;
}

/** Only built screens are listed — later tasks add their entries (no dead links). */
const NAV: Partial<Record<WebRole, NavItem[]>> = {
  agency_admin: [
    { href: routes.agencyHome, labelKey: 'overview', icon: Home, exact: true },
    { href: routes.agencyCompanions, labelKey: 'companions', icon: UserRoundCheck },
    { href: routes.agencyFamilies, labelKey: 'families', icon: UsersRound },
    { href: routes.agencyServices, labelKey: 'services', icon: BriefcaseBusiness },
    { href: routes.agencyBookings, labelKey: 'bookings', icon: CalendarCheck },
    { href: routes.agencySchedule, labelKey: 'schedule', icon: CalendarDays },
    { href: routes.agencyMessages, labelKey: 'messages', icon: MessagesSquare, unreadBadge: true },
    { href: routes.agencyPayments, labelKey: 'payments', icon: Banknote },
    { href: routes.agencyReports, labelKey: 'reports', icon: BarChart3 },
    { href: routes.agencySettings, labelKey: 'settings', icon: Settings },
  ],
};

/**
 * Pre-Figma agency shell (kept for legacy tests; the app uses AgencyShell). Super Admin is a separate app (ADR-015): header, navigation (drawer below 1024 px),
 * user menu with log out, demo badge, and the agency isolation notice.
 * Agency responsive frames: G-89 1280 px · G-90 1024 px · G-91 768 px · G-92 375 px (spine §5.2).
 * Middleware already guards by role; this re-checks against GET /me (the role hint is not trusted).
 */
export function PortalShell({ role, children }: { role: WebRole; children: React.ReactNode }) {
  const t = useTranslations('common');
  const nav = useTranslations('nav');
  const router = useRouter();
  const pathname = usePathname();
  const me = useMe();
  const config = useAppConfig();
  const { navOpen, setNavOpen, toggleNav } = useUiStore();
  const [loggingOut, setLoggingOut] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const headerRef = React.useRef<HTMLElement>(null);

  // The header wraps with long agency names and large text (BUG-006), so the drawer / sidebar is placed
  // below its real height (--portal-header-h) instead of a fixed 4rem.
  React.useLayoutEffect(() => {
    const root = rootRef.current;
    const header = headerRef.current;
    if (!root || !header) return;
    const apply = () => root.style.setProperty('--portal-header-h', `${header.getBoundingClientRect().height}px`);
    apply();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(apply);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => setNavOpen(false), [pathname, setNavOpen]);
  React.useEffect(() => {
    if (me.data && me.data.role !== role) router.replace(`${routes.accessRestricted}?from=${encodeURIComponent(pathname)}`);
  }, [me.data, role, router, pathname]);

  async function logout() {
    setLoggingOut(true);
    try {
      await session.logout();
    } finally {
      router.replace(routes.login);
      router.refresh();
    }
  }

  const showDemo = isNonProduction || config.data?.demo_mode === true;
  const portalName = role === 'agency_admin' ? (me.data?.agency?.name ?? t('agencyPortal')) : t('adminPortal');

  const navList = (
    <ul className="flex flex-col gap-xs">
      {(NAV[role] ?? []).map((item) => {
        const active = pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`));
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              // Also closes the drawer when only the query changes (same pathname → no effect run).
              onClick={() => setNavOpen(false)}
              aria-current={active ? 'page' : undefined}
              className={cn('flex min-h-11 items-center gap-md rounded-md px-md font-medium', focusRing, active ? 'bg-brand-subtle text-brand' : 'text-primary hover:bg-subtle')}
            >
              <item.icon aria-hidden className="h-5 w-5" />
              {nav(item.labelKey)}
              {item.unreadBadge && role === 'agency_admin' && <UnreadBadge />}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div ref={rootRef} className="min-h-screen bg-app-web">
      <a href="#main" className={cn('sr-only focus:not-sr-only focus:absolute focus:left-base focus:top-base focus:z-50 focus:rounded-md focus:bg-card focus:px-base focus:py-sm', focusRing)}>
        {t('skipToContent')}
      </a>
      <header ref={headerRef} className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center gap-md border-b bg-card px-base py-sm lg:px-xl">
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label={navOpen ? t('closeMenu') : t('openMenu')} aria-expanded={navOpen} aria-controls="portal-nav" onClick={toggleNav}>
          {navOpen ? <X aria-hidden className="h-5 w-5" /> : <Menu aria-hidden className="h-5 w-5" />}
        </Button>
        {/* Grows into the free space and truncates a long agency name instead of pushing the actions to a new row. */}
        <div className="flex min-w-0 flex-1 basis-40 flex-col">
          <span className="truncate text-lg font-semibold text-brand">{t('appName')}</span>
          {me.data ? <span className="truncate text-sm text-secondary">{portalName}</span> : <Skeleton className="h-4 w-40" />}
        </div>
        {showDemo && <DemoBadge className="hidden md:inline-flex" />}
        <div className="ml-auto flex items-center gap-sm">
          {me.data?.role === role && <NotificationBell href={routes.agencyNotifications} />}
          {me.data && <span className="hidden text-sm text-secondary md:inline">{t('signedInAs', { name: me.data.full_name })}</span>}
          <Button variant="ghost" size="sm" onClick={logout} isLoading={loggingOut}>
            {!loggingOut && <LogOut aria-hidden className="h-4 w-4" />}
            {t('logout')}
          </Button>
        </div>
      </header>
      <div className="flex">
        <nav id="portal-nav" aria-label={t('mainNav')} className={cn(
            'fixed bottom-0 left-0 top-[var(--portal-header-h,4rem)] z-10 w-64 max-w-full overflow-y-auto overscroll-contain border-r bg-card p-base',
            'lg:sticky lg:bottom-auto lg:block lg:w-[min(16rem,30vw)] lg:h-[calc(100dvh_-_var(--portal-header-h,4rem))] lg:shrink-0',
            navOpen ? 'block' : 'hidden',
          )}>
          {navList}
        </nav>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-base md:p-xl">
          {showDemo && <DemoBadge className="mb-base md:hidden" />}
          {role === 'agency_admin' && <IsolationNotice className="mb-base" />}
          {me.isError ? <ErrorState error={me.error} onRetry={() => void me.refetch()} /> : me.data?.role === role ? children : <ShellSkeleton />}
        </main>
      </div>
      <Toaster />
    </div>
  );
}

/** Conversations with unread messages (agency). Hidden at zero. */
function UnreadBadge() {
  const nav = useTranslations('nav');
  const unread = useUnreadConversationCount();
  if (!unread.data) return null;
  return (
    <span className="ml-auto rounded-full bg-action-primary px-sm text-sm font-semibold text-on-brand" aria-label={nav('unread', { count: unread.data })}>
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
