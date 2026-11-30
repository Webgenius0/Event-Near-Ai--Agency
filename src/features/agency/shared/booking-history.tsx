'use client';

import * as React from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarCheck } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { PersonAvatar } from '@/components/dashboard';
import { RowMenu } from '@/components/dashboard/row-menu';
import { DataTable, tableResult, toListQuery, useTableState } from '@/components/data-table';
import type { Column } from '@/components/data-table';
import { focusRing } from '@/components/ui/focus';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyBookingPath } from '@/config/routes';
import type { Booking, ListQuery, Page } from '@/lib/api/types';
import { formatDateET, formatDayET, formatDuration, formatMoney, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BOOKING_STATUS_VALUES } from '@/types/api.generated';

/**
 * This agency's bookings with one companion (G-19) or one family (G-24), in the dashboard table: booking, family /
 * recipient, service, date & time, companion, status, estimated amount, View. Server-paginated; the API only returns
 * the session agency's bookings (ISO-A).
 */
export function BookingHistory({
  queryKey,
  fetchPage,
  emptyBody,
}: {
  /** Agency-scoped key prefix (from `queryKeys.agency`). */
  queryKey: readonly unknown[];
  fetchPage: (query: ListQuery, signal?: AbortSignal) => Promise<Page<Booking>>;
  /** Kept for call sites; both histories now show the same columns (G-19 = G-24). */
  show?: 'companion' | 'family';
  emptyBody: string;
}) {
  const t = useTranslations('bookings');
  const h = useTranslations('agency.history');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const table = useTableState({ sort: '-starts_at' });
  const query = React.useMemo(() => toListQuery(table.state), [table.state]);
  const rows = useQuery({ queryKey: [...queryKey, query], queryFn: ({ signal }) => fetchPage(query, signal), placeholderData: keepPreviousData });

  const columns = React.useMemo<Column<Booking>[]>(
    () => [
      {
        id: 'reference',
        header: h('booking'),
        cell: (b) => (
          <span className="flex flex-col">
            <span className="font-medium text-primary">{h('ref', { reference: b.reference })}</span>
            <span className="text-caption-12 text-secondary">{h('created', { date: formatDateET(b.created_at, locale) })}</span>
          </span>
        ),
      },
      {
        id: 'family',
        header: h('familyRecipient'),
        cell: (b) => (
          <span className="flex items-center gap-sm">
            <PersonAvatar name={b.family.full_name} url={b.family.avatar_url} className="h-8 w-8" />
            <span className="flex min-w-0 flex-col">
              <span className="font-medium text-primary">{b.family.full_name}</span>
              <span className="text-caption-12 text-secondary">{h('forRecipient', { name: b.recipient.full_name, relationship: status(`Relationship.${b.recipient.relationship}`) })}</span>
            </span>
          </span>
        ),
      },
      {
        id: 'service',
        header: t('service'),
        cell: (b) => (
          <span className="flex flex-col">
            <span>{b.service.name}</span>
            <span className="text-caption-12 text-secondary">{formatDuration(b.duration_minutes, locale)}</span>
          </span>
        ),
      },
      {
        id: 'when',
        header: h('dateTime'),
        sortField: 'starts_at',
        cell: (b) => (
          <span className="flex flex-col whitespace-nowrap">
            <span>{formatDayET(b.starts_at, locale)}</span>
            <span className="text-caption-12 text-secondary">
              {formatTimeET(b.starts_at, locale)} – {formatTimeET(b.ends_at, locale)}
            </span>
          </span>
        ),
      },
      {
        id: 'companion',
        header: t('companion'),
        cell: (b) =>
          b.companion ? (
            <span className="flex flex-col">
              <span>{b.companion.display_name}</span>
              {b.assigned_at && <span className="text-caption-12 text-secondary">{h('assignedOn', { date: formatDateET(b.assigned_at, locale) })}</span>}
            </span>
          ) : (
            <span className="text-secondary">{t('notAssigned')}</span>
          ),
      },
      { id: 'status', header: t('bookingStatus'), cell: (b) => <StatusChip enumName="BookingStatus" value={b.status} withIcon /> },
      { id: 'price', header: h('estAmount'), className: 'text-right', cell: (b) => <span className="whitespace-nowrap">{formatMoney(b.price.amount_cents, b.price.currency)}</span> },
      {
        id: 'actions',
        header: h('actions'),
        className: 'w-24 text-right',
        cell: (b) => (
          <span className="flex items-center justify-end gap-xs">
            <Link href={agencyBookingPath(b.id)} aria-label={h('viewFor', { reference: b.reference })} className={cn('rounded-sm px-xs font-medium text-brand hover:underline', focusRing)}>
              {h('view')}
            </Link>
            <RowMenu label={h('moreFor', { reference: b.reference })} items={[{ label: h('openBooking'), href: agencyBookingPath(b.id) }]} />
          </span>
        ),
      },
    ],
    [t, h, status, locale],
  );
  const filters = React.useMemo(
    () => [{ id: 'status', label: t('bookingStatus'), allLabel: h('allStatuses'), options: BOOKING_STATUS_VALUES.map((v) => ({ value: v, label: status(`BookingStatus.${v}`) })) }],
    [t, h, status],
  );

  return (
    <DataTable
      variant="dashboard"
      caption={h('caption')}
      columns={columns}
      rowKey={(b) => b.id}
      table={table}
      result={tableResult(rows)}
      filters={filters}
      searchable={false}
      summary={({ from, to, total }) => h('showing', { from, to, total })}
      empty={{ icon: CalendarCheck, title: h('emptyTitle'), body: emptyBody }}
      noMatch={{ title: h('noMatchTitle'), body: h('noMatchBody') }}
    />
  );
}
