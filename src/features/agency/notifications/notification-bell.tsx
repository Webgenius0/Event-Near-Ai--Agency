'use client';

import * as React from 'react';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/focus';
import { routes } from '@/config/routes';
import { cn } from '@/lib/utils';
import { useNotifications } from '../hooks';
import { NotificationPanel } from './notification-panel';

/**
 * Header bell with the unread count (G-83 agency, S-49 Super Admin). Polls every 30 s.
 * `panel`: opens the G-83 drop-down panel (agency); otherwise it links to the notifications page (Super Admin).
 * `outlined`: the dashboard top bar's bordered button (G-06; 44 px touch target, spine §5.3).
 */
export function NotificationBell({ href = routes.agencyNotifications, outlined = false, panel = false }: { href?: string; outlined?: boolean; panel?: boolean }) {
  const nav = useTranslations('nav');
  const unread = useNotifications({ page: 1, perPage: 1 }, { poll: true }).data?.unreadCount ?? 0;
  const [open, setOpen] = React.useState(false);
  const wrapper = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const panelId = React.useId();
  // WCAG 2.5.3 Label in Name: the name starts with the badge text exactly as shown ("4", "99+").
  const shown = unread > 99 ? '99+' : String(unread);
  const className = cn(
    'relative inline-flex items-center justify-center rounded-md text-primary hover:bg-subtle active:scale-[0.98]',
    outlined ? 'h-11 w-11 border bg-card text-secondary' : 'h-11 w-11',
    focusRing,
  );
  const content = (
    <>
      <Bell aria-hidden className="h-5 w-5" />
      {unread > 0 && (
        <span aria-hidden className="absolute right-1 top-1 min-w-5 rounded-full bg-action-primary px-xs text-center text-xs font-semibold text-on-brand">
          {shown}
        </span>
      )}
    </>
  );

  const close = React.useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) button.current?.focus();
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (wrapper.current && !wrapper.current.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  if (!panel) {
    return (
      <Link href={href} aria-label={nav('notificationsUnread', { count: shown })} className={className}>
        {content}
      </Link>
    );
  }

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={nav('notificationsUnread', { count: shown })}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className={className}
      >
        {content}
      </button>
      {open && <NotificationPanel id={panelId} onClose={close} />}
    </div>
  );
}
