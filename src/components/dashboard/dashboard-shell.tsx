'use client';

import * as React from 'react';
import { Heart, LogOut, Menu, Search, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { Breadcrumb, BreadcrumbProvider } from './breadcrumb';
import type { Crumb } from './breadcrumb';
import { InitialsAvatar } from './initials-avatar';
import { LanguageSwitch } from './language-switch';
import { UserMenu } from './user-menu';
import type { UserMenuProps } from './user-menu';

export interface DashboardNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  /** e.g. the unread-conversations count; already labelled for screen readers. */
  badge?: React.ReactNode;
}

export interface DashboardShellProps {
  /** Under the wordmark, shown in capitals: "Agency Dashboard". */
  portalLabel: string;
  /** Agency chip under the logo (G-06 "HC Hudson Care Companions"); null while loading. */
  contextName?: string | null;
  homeHref: string;
  nav: DashboardNavItem[];
  breadcrumbFallback: Crumb[];
  /** Global search: submits the trimmed query. */
  onSearch: (query: string) => void;
  /** Extra top-bar buttons left of the user menu (the bell). */
  topbarActions?: React.ReactNode;
  /** null while the user is loading. */
  user: Omit<UserMenuProps, 'onLogout' | 'loggingOut'> | null;
  onLogout: () => void;
  loggingOut?: boolean;
  /** Small notes at the bottom of the sidebar (demo badge). */
  sidebarFooter?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Figma dashboard frame (Agency G-06 / G-08; Super Admin reuses it in Phase 1D):
 * ≥ 1280 px full 256 px sidebar · 1024 – 1279 px icon rail (G-89) · < 1024 px top-bar menu + drawer (G-92).
 */
export function DashboardShell(props: DashboardShellProps) {
  const { portalLabel, contextName, homeHref, nav, breadcrumbFallback, onSearch, topbarActions, user, onLogout, loggingOut = false, sidebarFooter, children } = props;
  const t = useTranslations('dashboard');
  const common = useTranslations('common');
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const menuButtonRef = React.useRef<HTMLButtonElement>(null);
  const drawerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => setDrawerOpen(false), [pathname]);
  React.useEffect(() => {
    if (!drawerOpen) return;
    drawerRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const sidebar = (mode: 'full' | 'rail') => (
    <SidebarContent
      mode={mode}
      portalLabel={portalLabel}
      contextName={contextName}
      homeHref={homeHref}
      nav={nav}
      onLogout={onLogout}
      loggingOut={loggingOut}
      footer={sidebarFooter}
      onNavigate={() => setDrawerOpen(false)}
      logoutLabel={common('logout')}
      navLabel={common('mainNav')}
      homeLabel={common('appName')}
    />
  );

  return (
    <BreadcrumbProvider>
      <div className="min-h-screen bg-app-web">
        <a href="#main" className={cn('sr-only focus:not-sr-only focus:absolute focus:left-base focus:top-base focus:z-50 focus:rounded-md focus:bg-card focus:px-base focus:py-sm', focusRing)}>
          {common('skipToContent')}
        </a>

        {/* Desktop sidebar and tablet rail. */}
        <aside className="fixed inset-y-0 left-0 z-20 hidden w-[72px] border-r bg-card lg:block xl:w-64">
          <div className="h-full xl:hidden">{sidebar('rail')}</div>
          <div className="hidden h-full xl:block">{sidebar('full')}</div>
        </aside>

        {/* Mobile / small-tablet drawer (G-92). */}
        {drawerOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button type="button" aria-label={common('closeMenu')} tabIndex={-1} className="absolute inset-0 bg-neutral-900/40" onClick={() => setDrawerOpen(false)} />
            <div ref={drawerRef} id="dashboard-drawer" role="dialog" aria-modal="true" aria-label={common('mainNav')} className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-card shadow-elevation-3-modal">
              {sidebar('full')}
            </div>
          </div>
        )}

        <div className="flex min-h-screen flex-col lg:pl-[72px] xl:pl-64">
          <header className="sticky top-0 z-10 flex min-h-16 flex-wrap items-center gap-x-base gap-y-xs border-b bg-card px-base py-sm lg:gap-x-lg lg:px-xl">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label={drawerOpen ? common('closeMenu') : common('openMenu')}
              aria-expanded={drawerOpen}
              aria-controls="dashboard-drawer"
              onClick={() => setDrawerOpen((o) => !o)}
              className={cn('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-primary hover:bg-subtle lg:hidden', focusRing)}
            >
              {drawerOpen ? <X aria-hidden className="h-5 w-5" /> : <Menu aria-hidden className="h-5 w-5" />}
            </button>
            <div className="min-w-0 flex-1 basis-32">
              <Breadcrumb fallback={breadcrumbFallback} />
            </div>
            <SearchBox label={t('searchLabel')} placeholder={t('searchPlaceholder')} onSearch={onSearch} />
            <LanguageSwitch className="hidden md:inline-flex" />
            {topbarActions}
            {user ? <UserMenu {...user} onLogout={onLogout} loggingOut={loggingOut} /> : <Skeleton className="h-9 w-40" />}
          </header>
          <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-base md:p-xl xl:p-2xl">
            {children}
          </main>
        </div>
      </div>
    </BreadcrumbProvider>
  );
}

function SearchBox({ label, placeholder, onSearch }: { label: string; placeholder: string; onSearch: (q: string) => void }) {
  const [value, setValue] = React.useState('');
  const id = React.useId();
  return (
    <form
      role="search"
      className="relative hidden w-full max-w-56 lg:block xl:max-w-80"
      onSubmit={(e) => {
        e.preventDefault();
        const q = value.trim();
        if (q) onSearch(q);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search aria-hidden className="pointer-events-none absolute left-md top-1/2 h-4 w-4 -translate-y-1/2 text-icon-default" />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        className={cn('h-11 w-full rounded-md border bg-card pl-[38px] pr-md text-sm text-primary placeholder:text-tertiary', focusRing)}
      />
    </form>
  );
}

interface SidebarContentProps {
  mode: 'full' | 'rail';
  portalLabel: string;
  contextName?: string | null;
  homeHref: string;
  nav: DashboardNavItem[];
  onLogout: () => void;
  loggingOut: boolean;
  footer?: React.ReactNode;
  onNavigate: () => void;
  logoutLabel: string;
  navLabel: string;
  homeLabel: string;
}

function SidebarContent({ mode, portalLabel, contextName, homeHref, nav, onLogout, loggingOut, footer, onNavigate, logoutLabel, navLabel, homeLabel }: SidebarContentProps) {
  const rail = mode === 'rail';
  return (
    <div className={cn('flex h-full flex-col overflow-y-auto overscroll-contain py-lg', rail ? 'items-center px-sm' : 'px-base')}>
      <Link href={homeHref} onClick={onNavigate} aria-label={rail ? homeLabel : undefined} className={cn('flex flex-col rounded-md', rail ? 'items-center p-sm' : 'px-sm', focusRing)}>
        <span className="flex items-center gap-sm">
          <Heart aria-hidden className="h-5 w-5 text-icon-brand" strokeWidth={2.25} />
          {!rail && <span className="font-serif text-2xl leading-none text-brand">{homeLabel}</span>}
        </span>
        {/* Figma uses a lighter grey; text-secondary keeps 4.5:1 contrast (WCAG 1.4.3). */}
        {!rail && <span className="mt-xs text-label-s-12 uppercase tracking-wide text-secondary">{portalLabel}</span>}
      </Link>

      {!rail &&
        (contextName === undefined ? null : contextName === null ? (
          <Skeleton className="mt-lg h-9 w-full" />
        ) : (
          <div className="mt-lg flex min-h-9 items-center gap-sm rounded-md bg-subtle px-md">
            <InitialsAvatar name={contextName} tone="info" size="sm" />
            <span className="truncate text-label-s-12 font-semibold text-primary">{contextName}</span>
          </div>
        ))}

      <nav aria-label={navLabel} className={cn('mt-xs w-full', rail && 'mt-lg')}>
        <ul className="flex flex-col gap-xs">
          {nav.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={item.active ? 'page' : undefined}
                title={rail ? item.label : undefined}
                className={cn(
                  'relative flex min-h-11 items-center rounded-md font-medium transition-colors',
                  rail ? 'justify-center' : 'gap-md px-md text-body-m-14',
                  item.active ? 'bg-brand-subtle text-brand' : 'text-secondary hover:bg-subtle hover:text-primary',
                  focusRing,
                )}
              >
                <item.icon aria-hidden className={cn('h-5 w-5 shrink-0', item.active ? 'text-icon-brand' : 'text-icon-default')} />
                <span className={rail ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{item.label}</span>
                {item.badge && <span className={rail ? 'absolute right-xs top-xs' : ''}>{item.badge}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-auto flex w-full flex-col gap-sm pt-lg">
        {!rail && footer}
        <button
          type="button"
          onClick={onLogout}
          disabled={loggingOut}
          aria-label={rail ? logoutLabel : undefined}
          title={rail ? logoutLabel : undefined}
          className={cn('flex min-h-11 items-center rounded-md text-body-m-14 text-secondary hover:bg-subtle hover:text-primary disabled:opacity-60', rail ? 'justify-center' : 'gap-md px-md', focusRing)}
        >
          <LogOut aria-hidden className="h-5 w-5 shrink-0 text-icon-default" />
          {!rail && logoutLabel}
        </button>
      </div>
    </div>
  );
}
