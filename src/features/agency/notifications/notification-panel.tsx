'use client';

import * as React from 'react';
import { BellOff, CalendarDays, CircleCheck, CreditCard, FileText, MessageSquare } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { notificationsRepository } from '@/lib/api/repositories/notifications.repository';
import type { AppNotification } from '@/lib/api/types';
import { formatDateET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyMutation, useNotifications } from '../hooks';
import { notificationTarget } from './notifications-page';

/** How many of the newest notifications the panel shows (G-83). */
export const PANEL_SIZE = 5;

type Tone = 'success' | 'info' | 'brand';
const TONE: Record<Tone, string> = {
  success: 'bg-status-success-bg text-status-success-fg',
  info: 'bg-status-info-bg text-status-info-fg',
  brand: 'bg-brand-subtle text-icon-brand',
};

/** Icon tile per notification kind (G-83: new request ✓ green, expiring 📅 blue, document 📄 / message 💬 rose). */
export function notificationIcon(type: AppNotification['type']): {
  icon: LucideIcon;
  tone: Tone;
} {
  if (type === 'message_received') return { icon: MessageSquare, tone: 'brand' };
  if (type.startsWith('document') || type === 'invitation_received') return { icon: FileText, tone: 'brand' };
  if (type.startsWith('payment') || type === 'refund_issued' || type === 'dispute_opened' || type === 'stripe_action_required') return { icon: CreditCard, tone: 'brand' };
  if (type === 'booking_requested' || type === 'booking_confirmed' || type === 'companion_assigned' || type === 'visit_completed') return { icon: CircleCheck, tone: 'success' };
  return { icon: CalendarDays, tone: 'info' };
}

/** `18 min ago` · `2 h ago` · `Yesterday` · then the ET date. */
export function timeAgo(
  iso: string,
  locale: AppLocale,
  t: (key: 'justNow' | 'minutesAgo' | 'hoursAgo' | 'yesterday', values?: { count: number }) => string,
  now = Date.now(),
): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return t('justNow');
  if (minutes < 60) return t('minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('hoursAgo', { count: hours });
  if (hours < 48) return t('yesterday');
  return formatDateET(iso, locale);
}

/**
 * G-83 notification panel: drops down from the top-bar bell — newest five, unread ones tinted, "Mark all as read".
 * A row opens what it is about (and marks it read). Esc or a click outside closes it.
 */
export function NotificationPanel({ id, onClose }: { id: string; onClose: (restoreFocus: boolean) => void }) {
  const t = useTranslations('agency.notifications');
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const list = useNotifications({ page: 1, perPage: PANEL_SIZE });
  const markAll = useAgencyMutation(
    () => notificationsRepository.markAllRead(),
    () => t('markedAll'),
  );
  const markOne = useAgencyMutation((notificationId: string) => notificationsRepository.markRead(notificationId));
  const unread = list.data?.unreadCount ?? 0;

  function open(n: AppNotification) {
    if (n.read_at === null) markOne.mutate(n.id);
    const href = notificationTarget(n);
    onClose(false);
    if (href) router.push(href);
  }

  return (
    <div
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      className="absolute right-0 top-full z-40 mt-sm flex w-[min(25rem,calc(100vw-2rem))] flex-col gap-sm rounded-2xl border bg-card p-base shadow-elevation-2-popover"
    >
      <div className="flex items-center justify-between gap-base">
        <h2 id={`${id}-title`} className="text-heading-h4-16 font-semibold text-primary">
          {t('title')}
        </h2>
        {unread > 0 && (
          <button
            type="button"
            onClick={() => markAll.mutate(undefined)}
            disabled={markAll.isPending}
            className={cn('inline-flex min-h-11 items-center rounded-md px-xs font-semibold text-brand hover:underline disabled:opacity-60', focusRing)}
          >
            <span className="text-body-s-13">{t('markAll')}</span>
          </button>
        )}
      </div>
      {list.isPending ? (
        <div aria-busy className="flex flex-col gap-sm">
          <p className="sr-only" role="status">
            {t('loading')}
          </p>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <div className="flex flex-col items-center gap-xs px-base py-xl text-center">
          <BellOff aria-hidden className="h-6 w-6 text-icon-default" />
          <p className="text-body-m-14 font-medium text-primary">{t('emptyTitle')}</p>
          <p className="text-body-s-13 text-secondary">{t('emptyBody')}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-xs">
          {list.data.data.map((n) => {
            const { icon: Icon, tone } = notificationIcon(n.type);
            const isUnread = n.read_at === null;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => open(n)}
                  className={cn(
                    'flex w-full items-start gap-md rounded-xl p-md text-left transition-colors',
                    isUnread ? 'bg-brand-subtle hover:bg-brand-subtle/80' : 'hover:bg-muted',
                    focusRing,
                  )}
                >
                  <span aria-hidden className={cn('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full', TONE[tone])}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="flex min-w-0 flex-col gap-2xs">
                    <span className="break-words text-body-m-14 font-semibold text-primary">
                      {isUnread && <span className="sr-only">{t('unread')}: </span>}
                      {n.title}
                    </span>
                    <span className="break-words text-body-s-13 text-secondary">{n.body}</span>
                    <span className="text-caption-12 text-secondary">{timeAgo(n.created_at, locale, t)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
