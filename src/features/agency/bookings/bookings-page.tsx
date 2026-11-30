'use client';

import * as React from 'react';
import { CalendarCheck, Eye } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { PageHeader, UnderlineTabs, useBreadcrumb } from '@/components/dashboard';
import { DataTable, downloadBlob, tableResult, toListQuery, useTableState } from '@/components/data-table';
import type { Column, SelectFilter } from '@/components/data-table';
import { Button, buttonClasses } from '@/components/ui/button';
import { Drawer } from '@/components/ui/drawer';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyBookingPath, agencyBookingsViewPath } from '@/config/routes';
import type { AgencyBookingsView } from '@/config/routes';
import { useBookings } from '@/lib/api/hooks';
import { bookingsRepository } from '@/lib/api/repositories/bookings.repository';
import type { Booking, ListQuery } from '@/lib/api/types';
import { formatDateTimeET, formatDuration, formatMoney, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BOOKING_STATUS_VALUES, PAYMENT_STATUS_VALUES } from '@/types/api.generated';
import { useAgencyBooking, useAgencyCompanions, useAgencyServices } from '../hooks';
import { BookingActionBar } from './booking-actions';
import { OverdueBadge, WaitingBadge } from './booking-badges';
import { StatusCards } from './booking-details';

const VIEWS: readonly AgencyBookingsView[] = ['all', 'requests', 'unassigned', 'cancelled'];
/** Fixed server filters per view. New requests and unassigned visits: soonest visit first. */
const VIEW_QUERY: Record<AgencyBookingsView, { filter: Record<string, string>; sort: string }> = {
  all: { filter: {}, sort: '-starts_at' },
  requests: { filter: { status: 'pending' }, sort: 'starts_at' },
  unassigned: { filter: { unassigned: 'true' }, sort: 'starts_at' },
  cancelled: { filter: { status: 'cancelled' }, sort: '-starts_at' },
};
/** Bounded per agency — one page of 100 fills the filter menus. */
const MENU_QUERY = { page: 1, perPage: 100 } as const;

const isView = (v: string | null): v is AgencyBookingsView => v !== null && (VIEWS as readonly string[]).includes(v);

/** G-35 all bookings · G-36 new requests (waiting time, NFR-23) · G-37 cancelled · confirmed visits without a companion · G-47 quick view. */
export function AgencyBookingsPage() {
  const t = useTranslations('agency.bookings');
  useBreadcrumb([{ label: t('title') }]);
  const router = useRouter();
  const params = useSearchParams();
  const fromUrl = params.get('view');
  // Top-bar global search (G-06) opens this list with ?q=.
  const query = params.get('q') ?? '';
  const [view, setView] = React.useState<AgencyBookingsView>(isView(fromUrl) ? fromUrl : 'all');
  const [quickView, setQuickView] = React.useState<string | null>(null);
  const requests = useBookings('agency', { page: 1, perPage: 1, filter: VIEW_QUERY.requests.filter });
  const unassigned = useBookings('agency', { page: 1, perPage: 1, filter: VIEW_QUERY.unassigned.filter });
  const cancelled = useBookings('agency', { page: 1, perPage: 1, filter: VIEW_QUERY.cancelled.filter });

  return (
    <section className="flex flex-col gap-xl" aria-labelledby="bookings-title">
      <PageHeader titleId="bookings-title" title={t('title')} subtitle={t('intro')} />
      <UnderlineTabs
        label={t('views')}
        value={view}
        onChange={(id) => {
          setView(id as AgencyBookingsView);
          router.replace(agencyBookingsViewPath(id as AgencyBookingsView));
        }}
        items={[
          { id: 'all', label: t('viewAll') },
          { id: 'requests', label: t('viewRequests'), count: requests.data?.meta.total },
          { id: 'unassigned', label: t('viewUnassigned'), count: unassigned.data?.meta.total },
          { id: 'cancelled', label: t('viewCancelled'), count: cancelled.data?.meta.total },
        ]}
      />
      <div id={`panel-${view}`} role="tabpanel" aria-labelledby={`tab-${view}`}>
        <BookingsView key={`${view}:${query}`} view={view} search={query} onQuickView={setQuickView} />
      </div>
      <QuickView bookingId={quickView} onClose={() => setQuickView(null)} />
    </section>
  );
}

function BookingsView({ view, search = '', onQuickView }: { view: AgencyBookingsView; search?: string; onQuickView: (id: string) => void }) {
  const t = useTranslations('agency.bookings');
  const b = useTranslations('bookings');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const fixed = VIEW_QUERY[view];
  const table = useTableState({ sort: fixed.sort, search });
  const query = React.useMemo<ListQuery>(() => {
    const q = toListQuery(table.state);
    return { ...q, filter: { ...q.filter, ...fixed.filter } };
  }, [table.state, fixed]);
  const bookings = useBookings('agency', query);
  const services = useAgencyServices(MENU_QUERY);
  const companions = useAgencyCompanions(MENU_QUERY);

  const columns = React.useMemo<Column<Booking>[]>(() => {
    const reference: Column<Booking> = {
      id: 'reference',
      header: b('reference'),
      cell: (row) => (
        <Link href={agencyBookingPath(row.id)} className={cn('rounded-sm font-medium text-brand underline-offset-4 hover:underline', focusRing)}>
          {row.reference}
        </Link>
      ),
    };
    const visit: Column<Booking> = {
      id: 'visit',
      header: b('visit'),
      sortField: 'starts_at',
      cell: (row) => (
        <span className="flex flex-col items-start gap-2xs">
          <span className="whitespace-nowrap">{formatDateTimeET(row.starts_at, locale)}</span>
          <span className="text-sm text-secondary">{formatDuration(row.duration_minutes, locale)}</span>
          <OverdueBadge booking={row} />
        </span>
      ),
    };
    const people: Column<Booking> = {
      id: 'people',
      header: b('personVisited'),
      cell: (row) => (
        <span className="flex flex-col">
          <span>{row.recipient.full_name}</span>
          <span className="text-sm text-secondary">{row.family.full_name}</span>
        </span>
      ),
    };
    const companion: Column<Booking> = {
      id: 'companion',
      header: b('companion'),
      cell: (row) =>
        row.companion ? (
          <span className="flex flex-col">
            <span>{row.companion.display_name}</span>
            {row.status === 'pending' && <span className="text-sm text-secondary">{t('requested')}</span>}
          </span>
        ) : (
          <span className="text-secondary">{row.status === 'pending' ? status('CompanionPreference.agency_choice') : b('notAssigned')}</span>
        ),
    };
    const price: Column<Booking> = { id: 'price', header: b('price'), className: 'text-right', cell: (row) => formatMoney(row.price.amount_cents, row.price.currency) };
    const open: Column<Booking> = {
      id: 'open',
      header: t('actions'),
      cell: (row) => (
        <Button size="sm" variant="ghost" aria-label={t('quickViewFor', { reference: row.reference })} onClick={() => onQuickView(row.id)}>
          <Eye aria-hidden className="h-4 w-4" />
          {t('quickView')}
        </Button>
      ),
    };
    if (view === 'requests') {
      const waiting: Column<Booking> = { id: 'waiting', header: t('waitingColumn'), cell: (row) => <WaitingBadge booking={row} /> };
      return [reference, waiting, visit, { id: 'service', header: b('service'), cell: (row) => row.service.name }, people, companion, price, open];
    }
    // G-90 tablet (1024 – 1279 px): Booking · When · Person visited · Status + action; the rest returns at ≥ 1280 px.
    const desktopOnly = (col: Column<Booking>): Column<Booking> => ({ ...col, className: cn(col.className, 'hidden xl:table-cell') });
    return [
      reference,
      visit,
      desktopOnly({ id: 'service', header: b('service'), cell: (row) => row.service.name }),
      people,
      desktopOnly(companion),
      { id: 'status', header: b('bookingStatus'), cell: (row) => <StatusChip enumName="BookingStatus" value={row.status} /> },
      desktopOnly({ id: 'payment', header: b('paymentStatus'), cell: (row) => <StatusChip enumName="PaymentStatus" value={row.payment_status} /> }),
      desktopOnly(price),
      open,
    ];
  }, [b, t, status, locale, view, onQuickView]);

  const filters = React.useMemo<SelectFilter[]>(() => {
    const out: SelectFilter[] = [];
    if (view === 'all') {
      out.push({ id: 'status', label: b('bookingStatus'), options: BOOKING_STATUS_VALUES.map((v) => ({ value: v, label: status(`BookingStatus.${v}`) })) });
      out.push({ id: 'payment_status', label: b('paymentStatus'), options: PAYMENT_STATUS_VALUES.map((v) => ({ value: v, label: status(`PaymentStatus.${v}`) })) });
    }
    if (services.data?.data.length) out.push({ id: 'service_id', label: b('service'), options: services.data.data.map((s) => ({ value: s.id, label: s.name })) });
    if (view !== 'requests' && companions.data?.data.length) {
      out.push({ id: 'companion_id', label: b('companion'), options: companions.data.data.filter((r) => r.status !== 'invited').map((r) => ({ value: r.companion.id, label: r.companion.full_name })) });
    }
    return out;
  }, [view, b, status, services.data, companions.data]);

  const empty =
    view === 'requests'
      ? { icon: CalendarCheck, title: t('requestsEmptyTitle'), body: t('requestsEmptyBody') }
      : view === 'unassigned'
        ? { icon: CalendarCheck, title: t('unassignedEmptyTitle'), body: t('unassignedEmptyBody') }
        : view === 'cancelled'
          ? { icon: CalendarCheck, title: t('cancelledEmptyTitle'), body: t('cancelledEmptyBody') }
          : { icon: CalendarCheck, title: b('emptyTitle'), body: b('emptyBody') };

  return (
    <DataTable
      caption={
        view === 'requests'
          ? t('requestsCaption')
          : view === 'unassigned'
            ? t('unassignedCaption')
            : view === 'cancelled'
              ? t('cancelledCaption')
              : b('tableCaption')
      }
      columns={columns}
      tableMinWidth={view === 'requests' ? undefined : 'min-w-[40rem] xl:min-w-[56rem]'}
      rowKey={(row) => row.id}
      table={table}
      result={tableResult(bookings)}
      searchPlaceholder={b('searchPlaceholder')}
      filters={filters}
      dateRange
      onExport={async () => {
        const { blob, filename } = await bookingsRepository.exportCsv('agency', query);
        downloadBlob(blob, filename);
      }}
      empty={empty}
    />
  );
}

/** G-48 quick view: the booking at a glance with its actions, without leaving the list (also used by the calendar). */
export function QuickView({ bookingId, onClose }: { bookingId: string | null; onClose: () => void }) {
  const t = useTranslations('agency.bookings');
  return (
    <Drawer
      open={bookingId !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t('quickViewTitle')}
      footer={
        bookingId ? (
          <Link href={agencyBookingPath(bookingId)} className={buttonClasses({ variant: 'secondary' })}>
            {t('openDetails')}
          </Link>
        ) : null
      }
    >
      {bookingId && <QuickViewBody bookingId={bookingId} onClose={onClose} />}
    </Drawer>
  );
}

function QuickViewBody({ bookingId, onClose }: { bookingId: string; onClose: () => void }) {
  const t = useTranslations('agency.bookings');
  const bt = useTranslations('agency.booking');
  const common = useTranslations('common');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const booking = useAgencyBooking(bookingId);
  if (booking.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-sm">
        <p className="sr-only" role="status">
          {common('loading')}
        </p>
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }
  if (booking.isError) {
    return isNotFound(booking.error) ? <NotFoundState backLabel={t('backToList')} onBack={onClose} /> : <ErrorState error={booking.error} onRetry={() => void booking.refetch()} />;
  }
  const b = booking.data;
  return (
    <div className="flex flex-col gap-base">
      <div className="flex flex-col gap-xs">
        <p className="text-lg font-semibold">{b.reference}</p>
        <span className="flex flex-wrap gap-sm">
          <WaitingBadge booking={b} />
          <OverdueBadge booking={b} />
        </span>
      </div>
      <StatusCards booking={b} compact />
      <dl className="flex flex-col gap-md">
        <QuickDetail label={bt('when')} value={`${formatDateTimeET(b.starts_at, locale)} – ${formatTimeET(b.ends_at, locale)}`} />
        <QuickDetail label={bt('service')} value={b.service.name} />
        <QuickDetail label={bt('personVisited')} value={`${b.recipient.full_name} · ${status(`Relationship.${b.recipient.relationship}`)}`} />
        <QuickDetail label={bt('family')} value={b.family.full_name} />
        <QuickDetail label={bt('companion')} value={b.companion ? b.companion.display_name : bt('notAssigned')} />
        <QuickDetail label={bt('address')} value={`${[b.address.line1, b.address.line2].filter(Boolean).join(', ')} · ${b.address.zip_code}`} />
        <QuickDetail label={bt('price')} value={formatMoney(b.price.amount_cents, b.price.currency)} />
      </dl>
      <BookingActionBar booking={b} size="sm" />
    </div>
  );
}

function QuickDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-2xs">
      <dt className="text-sm text-secondary">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
