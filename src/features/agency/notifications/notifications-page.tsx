'use client';

import * as React from 'react';
import { BellOff, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { agencyBookingPath, agencyConversationPath, agencyCompanionPath, agencyPaymentPath, routes } from '@/config/routes';
import { notificationsRepository } from '@/lib/api/repositories/notifications.repository';
import type { AppNotification } from '@/lib/api/types';
import { formatDateTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyMutation, useNotifications } from '../hooks';

const PAGE_SIZE = 20;

/** Where a notification leads (its `data` ids). No link when there is nothing to open. Also used by the G-06 Recent activity. */
export function notificationTarget(n: AppNotification): string | null {
  const d = n.data;
  if (d.payment_id && n.type.startsWith('payment')) return agencyPaymentPath(d.payment_id);
  if (d.conversation_id) return agencyConversationPath(d.conversation_id);
  if (d.booking_id) return agencyBookingPath(d.booking_id);
  if (d.payment_id) return agencyPaymentPath(d.payment_id);
  if (n.type === 'stripe_action_required') return routes.agencyPayments;
  const companion = (d as { companion_id?: string }).companion_id;
  if (companion) return agencyCompanionPath(companion);
  return null;
}

/** G-83 notification panel: newest first, unread filter, mark one / all as read. */
export function NotificationsPage() {
  const t = useTranslations('agency.notifications');
  const locale = useLocale() as AppLocale;
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [pages, setPages] = React.useState(1);
  const list = useNotifications({ page: 1, perPage: PAGE_SIZE * pages, filter: unreadOnly ? { unread: true } : {} });
  const markAll = useAgencyMutation(() => notificationsRepository.markAllRead(), () => t('markedAll'));
  const markOne = useAgencyMutation((id: string) => notificationsRepository.markRead(id));

  const unreadCount = list.data?.unreadCount ?? 0;
  return (
    <section className="flex flex-col gap-xl" aria-labelledby="notifications-title">
      <div className="flex flex-wrap items-center justify-between gap-base">
        <div className="flex flex-col gap-xs">
          <h1 id="notifications-title" className="text-2xl font-semibold">
            {t('title')}
          </h1>
          <p className="text-secondary">{t('intro')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-sm">
          <label className={cn('inline-flex min-h-11 cursor-pointer items-center gap-sm rounded-md px-sm', focusRing)}>
            <input type="checkbox" className="h-5 w-5 accent-action-primary" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
            {t('unreadOnly')}
          </label>
          {unreadCount > 0 && (
            <Button variant="secondary" onClick={() => markAll.mutate(undefined)} isLoading={markAll.isPending}>
              {!markAll.isPending && <CheckCheck aria-hidden className="h-4 w-4" />}
              {t('markAll')}
            </Button>
          )}
        </div>
      </div>

      {list.isPending ? (
        <div aria-busy className="flex flex-col gap-sm">
          <p className="sr-only" role="status">
            {t('loading')}
          </p>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <EmptyState icon={BellOff} title={unreadOnly ? t('emptyUnreadTitle') : t('emptyTitle')} body={t('emptyBody')} />
      ) : (
        <>
          <ul className="flex flex-col gap-sm">
            {list.data.data.map((n) => {
              const href = notificationTarget(n);
              const unread = n.read_at === null;
              return (
                <li key={n.id} className={cn('flex flex-wrap items-start gap-md rounded-lg border bg-card p-base', unread && 'border-action-primary bg-brand-subtle')}>
                  <div className="flex min-w-0 flex-1 flex-col gap-2xs">
                    <p className="font-semibold">
                      {unread && <span className="sr-only">{t('unread')}: </span>}
                      {n.title}
                    </p>
                    <p className="text-secondary">{n.body}</p>
                    <p className="text-sm text-secondary">{formatDateTimeET(n.created_at, locale)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-sm">
                    {href && (
                      <Link
                        href={href}
                        onClick={() => unread && markOne.mutate(n.id)}
                        className={cn('inline-flex min-h-11 items-center rounded-md px-md font-medium text-brand hover:underline', focusRing)}
                      >
                        {t('open')}
                      </Link>
                    )}
                    {unread && (
                      <Button variant="ghost" size="sm" onClick={() => markOne.mutate(n.id)}>
                        {t('markRead')}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {list.data.meta.total > list.data.data.length && (
            <Button variant="secondary" className="self-center" onClick={() => setPages((p) => p + 1)} isLoading={list.isFetching}>
              {t('loadMore')}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
