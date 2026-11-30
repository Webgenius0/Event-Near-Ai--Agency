'use client';

import * as React from 'react';
import { Calendar, MessagesSquare, Search } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { PersonAvatar, UnderlineTabs } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { agencyConversationPath } from '@/config/routes';
import type { Conversation } from '@/lib/api/types';
import { formatDayET, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useConversations } from './hooks';

const PAGE_SIZE = 20;
type FilterTab = 'all' | 'families' | 'companions';

/** The family of a booking chat (the agency's counterpart). */
export function familyOf(c: Conversation) {
  return c.participants.find((p) => p.role === 'family');
}

export function companionOf(c: Conversation) {
  return c.participants.find((p) => p.role === 'companion');
}

/**
 * G-57 / G-61 conversation list: search input, All / Families / Companions tabs,
 * and clean Messenger-style rows with avatar, time, unread badge, preview, and booking meta.
 */
export function ConversationList({
  activeId,
  className,
  onLoaded,
}: {
  activeId?: string;
  className?: string;
  onLoaded?: (items: Conversation[]) => void;
}) {
  const t = useTranslations('agency.messages');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const [searchInput, setSearchInput] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [tab, setTab] = React.useState<FilterTab>('all');
  const [page, setPage] = React.useState(1);

  const conversations = useConversations({
    page,
    perPage: PAGE_SIZE,
    filter: { search: search || undefined },
  });

  React.useEffect(() => {
    const id = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [searchInput]);

  const rawItems = React.useMemo(() => conversations.data?.data ?? [], [conversations.data?.data]);

  React.useEffect(() => {
    if (conversations.isSuccess) onLoaded?.(rawItems);
  }, [conversations.isSuccess, rawItems, onLoaded]);

  const items = React.useMemo(() => {
    if (tab === 'companions') return rawItems.filter((c) => Boolean(companionOf(c)));
    if (tab === 'families') return rawItems.filter((c) => Boolean(familyOf(c)));
    return rawItems;
  }, [rawItems, tab]);

  const filtered = search !== '';

  return (
    <section aria-label={t('listTitle')} className={cn('flex min-w-0 flex-col border-r bg-card', className)}>
      <div className="flex flex-col gap-md px-base pt-base">
        <label className="relative flex items-center">
          <span className="sr-only">{t('searchLabel')}</span>
          <Search aria-hidden className="pointer-events-none absolute left-md h-4 w-4 text-secondary" />
          <input
            type="search"
            aria-label={t('searchLabel')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className={cn(
              'min-h-11 w-full rounded-xl border bg-card pl-2xl pr-md text-body-s-13 text-primary placeholder:text-secondary',
              focusRing,
            )}
          />
        </label>

        <UnderlineTabs
          label={t('filterTabsLabel')}
          value={tab}
          onChange={(next) => setTab(next as FilterTab)}
          items={[
            { id: 'all', label: t('tabAll') },
            { id: 'families', label: t('tabFamilies') },
            { id: 'companions', label: t('tabCompanions') },
          ]}
        />
      </div>

      {/* Tab panel for UnderlineTabs' aria-controls (BUG-164). */}
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex-1 overflow-y-auto">
        {conversations.isPending ? (
          <div aria-busy className="flex flex-col gap-sm p-base">
            <p className="sr-only" role="status">
              {t('loadingList')}
            </p>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : conversations.isError ? (
          <div className="p-base">
            <ErrorState error={conversations.error} onRetry={() => void conversations.refetch()} />
          </div>
        ) : items.length === 0 ? (
          filtered ? (
            <div className="p-base">
              <EmptyState
                icon={Search}
                title={t('noMatchTitle')}
                body={t('noMatchBody')}
                action={{
                  label: t('clearFilters'),
                  onClick: () => {
                    setSearchInput('');
                    setSearch('');
                    setTab('all');
                    setPage(1);
                  },
                }}
              />
            </div>
          ) : rawItems.length === 0 ? (
            <div className="p-lg text-center text-body-s-13 text-secondary lg:hidden">
              <EmptyState icon={MessagesSquare} title={t('emptyTitle')} body={t('emptyBody')} />
            </div>
          ) : (
            <p className="p-lg text-center text-body-s-13 text-secondary">{t('noMatchTitle')}</p>
          )
        ) : (
          <>
            {/* Fade only while old results stand in for a new page / filter; a background refresh (e.g. after a thread is read) keeps full contrast (BUG-164). */}
            <ul aria-busy={conversations.isPlaceholderData || undefined} className={cn('divide-y', conversations.isPlaceholderData && 'opacity-60')}>
              {items.map((c) => {
                const family = familyOf(c);
                const companion = companionOf(c);
                const active = c.id === activeId;
                const last = c.last_message;
                const displayName =
                  tab === 'companions' && companion
                    ? `${companion.display_name} (${t('role.companion').toLowerCase()})`
                    : family?.display_name ?? c.booking_reference;

                return (
                  <li key={c.id}>
                    <Link
                      href={agencyConversationPath(c.id)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-start gap-md px-base py-md transition-colors hover:bg-subtle',
                        active && 'bg-brand-subtle/60',
                        focusRing,
                      )}
                    >
                      <PersonAvatar
                        name={tab === 'companions' && companion ? companion.display_name : family?.display_name ?? c.booking_reference}
                        url={null}
                        className="mt-2xs h-10 w-10 shrink-0"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-2xs">
                        <div className="flex items-center justify-between gap-sm">
                          <span className={cn('truncate text-body-m-14 text-primary', c.unread_count > 0 ? 'font-semibold' : 'font-medium')}>
                            {displayName}
                          </span>
                          <div className="flex shrink-0 items-center gap-xs">
                            <span className={cn('text-caption-12', c.unread_count > 0 ? 'font-medium text-brand' : 'text-secondary')}>
                              {formatTimeET(c.updated_at, locale)}
                            </span>
                            {c.unread_count > 0 && (
                              <span
                                className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-action-primary px-1.5 text-caption-12 font-semibold text-on-brand"
                                aria-label={t('unreadCount', { count: c.unread_count })}
                              >
                                {c.unread_count}
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="truncate text-body-s-13 text-secondary">
                          {last ? last.body ?? t('photoOnly', { count: last.attachments.length }) : t('noMessagesYet')}
                        </p>

                        <div className="flex items-center gap-xs text-caption-12 text-secondary">
                          <Calendar aria-hidden className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            #{c.booking_reference} · {formatDayET(c.updated_at, locale)} ·{' '}
                            {companion ? t('withCompanion', { name: companion.display_name }) : status(`BookingStatus.${c.booking_status}`)}
                          </span>
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>

            {conversations.data.meta.last_page > 1 && (
              <div className="flex items-center justify-between gap-sm border-t p-base">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  {t('previousPage')}
                </Button>
                <span className="text-caption-12 text-secondary">{t('pageOf', { page, lastPage: conversations.data.meta.last_page })}</span>
                <Button variant="secondary" size="sm" disabled={page >= conversations.data.meta.last_page} onClick={() => setPage(page + 1)}>
                  {t('nextPage')}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
