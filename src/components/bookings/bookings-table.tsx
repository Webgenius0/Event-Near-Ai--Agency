'use client';

import * as React from 'react';
import { CalendarCheck } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { DataTable, downloadBlob, toListQuery, useTableState } from '@/components/data-table';
import type { Column, TableResult } from '@/components/data-table';
import { focusRing } from '@/components/ui/focus';
import { StatusChip } from '@/components/ui/status-chip';
import { useBookings } from '@/lib/api/hooks';
import { bookingsRepository } from '@/lib/api/repositories/bookings.repository';
import type { BookingSurface } from '@/lib/api/repositories/bookings.repository';
import type { Booking } from '@/lib/api/types';
import { formatDateTimeET, formatMoney } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BOOKING_STATUS_VALUES, PAYMENT_STATUS_VALUES } from '@/types/api.generated';

/** Bookings list on the shared DataTable (agency: ISO-A scoped by the API; admin: platform-wide). */
export function BookingsTable({ surface, bookingHref }: { surface: BookingSurface; bookingHref?: (bookingId: string) => string }) {
  const t = useTranslations('bookings');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const table = useTableState({ sort: '-starts_at' });
  const query = React.useMemo(() => toListQuery(table.state), [table.state]);
  const bookings = useBookings(surface, query);

  const columns = React.useMemo<Column<Booking>[]>(
    () => [
      {
        id: 'reference',
        header: t('reference'),
        cell: (b) =>
          bookingHref ? (
            <Link href={bookingHref(b.id)} className={cn('whitespace-nowrap rounded-sm font-medium text-brand underline-offset-4 hover:underline', focusRing)}>
              {b.reference}
            </Link>
          ) : (
            <span className="font-medium">{b.reference}</span>
          ),
      },
      { id: 'visit', header: t('visit'), sortField: 'starts_at', cell: (b) => <span className="whitespace-nowrap">{formatDateTimeET(b.starts_at, locale)}</span> },
      ...(surface === 'admin' ? [{ id: 'agency', header: t('agency'), cell: (b: Booking) => b.agency.name }] : []),
      { id: 'service', header: t('service'), cell: (b) => b.service.name },
      {
        id: 'people',
        header: t('personVisited'),
        cell: (b) => (
          <span className="flex flex-col">
            <span>{b.recipient.full_name}</span>
            <span className="text-sm text-secondary">{b.family.full_name}</span>
          </span>
        ),
      },
      { id: 'companion', header: t('companion'), cell: (b) => b.companion?.display_name ?? <span className="text-secondary">{t('notAssigned')}</span> },
      { id: 'status', header: t('bookingStatus'), cell: (b) => <StatusChip enumName="BookingStatus" value={b.status} /> },
      { id: 'payment', header: t('paymentStatus'), cell: (b) => <StatusChip enumName="PaymentStatus" value={b.payment_status} /> },
      { id: 'price', header: t('price'), className: 'text-right', cell: (b) => formatMoney(b.price.amount_cents, b.price.currency) },
    ],
    [t, locale, surface, bookingHref],
  );

  const filters = React.useMemo(
    () => [
      { id: 'status', label: t('bookingStatus'), options: BOOKING_STATUS_VALUES.map((v) => ({ value: v, label: status(`BookingStatus.${v}`) })) },
      { id: 'payment_status', label: t('paymentStatus'), options: PAYMENT_STATUS_VALUES.map((v) => ({ value: v, label: status(`PaymentStatus.${v}`) })) },
    ],
    [t, status],
  );

  const result: TableResult<Booking> = {
    rows: bookings.data?.data,
    meta: bookings.data?.meta,
    isPending: bookings.isPending,
    isFetching: bookings.isFetching,
    isError: bookings.isError,
    error: bookings.error,
    refetch: () => void bookings.refetch(),
  };

  return (
    <DataTable
      caption={t('tableCaption')}
      columns={columns}
      rowKey={(b) => b.id}
      table={table}
      result={result}
      searchPlaceholder={t('searchPlaceholder')}
      filters={filters}
      dateRange
      onExport={async () => {
        const { blob, filename } = await bookingsRepository.exportCsv(surface, query);
        downloadBlob(blob, filename);
      }}
      empty={{ icon: CalendarCheck, title: t('emptyTitle'), body: t('emptyBody') }}
    />
  );
}
