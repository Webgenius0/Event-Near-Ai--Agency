'use client';

import * as React from 'react';
import { ArrowLeft, History } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { InitialsAvatar, useBreadcrumb } from '@/components/dashboard';
import { Card } from '@/components/ui/card';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyCompanionPath, agencyFamilyPath, routes } from '@/config/routes';
import type { Booking } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { formatDateTimeET, formatDuration, formatMoney, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyBooking, useBookingHistory } from '../hooks';
import { OverdueBadge, WaitingBadge } from './booking-badges';
import { BookingActionBar } from './booking-actions';
import { isOverdueFinish } from './timing';

/**
 * G-38–G-46 booking details per status: booking and payment status side by side (README §11, ADR-018),
 * the visit, the family and person visited, issues, the status history, and only the actions in
 * `allowed_actions`. Another agency's booking → Not found (ISO-A).
 */
export function BookingDetails({ bookingId }: { bookingId: string }) {
  const t = useTranslations('agency.booking');
  const common = useTranslations('common');
  const router = useRouter();
  const booking = useAgencyBooking(bookingId);

  useBreadcrumb(
    booking.data
      ? [
          { label: t('breadcrumbBookings'), href: routes.agencyBookings },
          { label: booking.data.reference },
        ]
      : null,
  );

  if (booking.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-base">
        <p className="sr-only" role="status">
          {common('loading')}
        </p>
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-11 w-80" />
        <div className="grid gap-base md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }
  if (booking.isError) {
    return isNotFound(booking.error) ? (
      <NotFoundState backLabel={t('backToBookings')} onBack={() => router.push(routes.agencyBookings)} />
    ) : (
      <ErrorState error={booking.error} onRetry={() => void booking.refetch()} />
    );
  }
  const b = booking.data;

  return (
    <section className="flex flex-col gap-xl" aria-labelledby="booking-title">
      <Link href={routes.agencyBookings} className={cn('inline-flex min-h-11 items-center gap-xs self-start rounded-md text-brand hover:underline', focusRing)}>
        <ArrowLeft aria-hidden className="h-4 w-4" />
        {t('backToBookings')}
      </Link>
      <div className="flex flex-col gap-base">
        <div className="flex flex-col gap-xs">
          <h1 id="booking-title" className="text-2xl font-semibold">
            {t('title', { reference: b.reference })}
          </h1>
          <div className="flex flex-wrap items-center gap-sm text-secondary">
            <span>{b.service.name}</span>
            <WaitingBadge booking={b} />
            <OverdueBadge booking={b} />
          </div>
        </div>
        <BookingActionBar booking={b} />
      </div>
      <StatusCards booking={b} />
      <div className="grid gap-base lg:grid-cols-3">
        <div className="flex flex-col gap-base lg:col-span-2">
          <VisitCard booking={b} />
          {(b.issues?.length ?? 0) > 0 && <IssuesCard booking={b} />}
          <HistoryCard bookingId={b.id} />
        </div>
        <PeopleCard booking={b} />
      </div>
    </section>
  );
}

/** Booking · payment status side by side (ADR-018: the agency is paid directly — no platform release). */
export function StatusCards({ booking, compact = false }: { booking: Booking; compact?: boolean }) {
  const t = useTranslations('agency.booking');
  const items = [
    { label: t('bookingStatus'), chip: <StatusChip enumName="BookingStatus" value={booking.status} />, help: t(`statusHelp.${booking.status}`) },
    { label: t('paymentStatus'), chip: <StatusChip enumName="PaymentStatus" value={booking.payment_status} />, help: null },
  ];
  return (
    <dl className={cn('grid gap-base', compact ? 'grid-cols-1' : 'md:grid-cols-2')}>
      {items.map((item) => (
        <div key={item.label} className={cn('flex flex-col gap-xs rounded-2xl border bg-card shadow-xs', compact ? 'p-md' : 'p-base')}>
          <dt className="text-sm font-medium text-secondary">{item.label}</dt>
          <dd className="flex flex-col items-start gap-xs">
            {item.chip}
            {item.help && !compact && <span className="text-sm text-secondary">{item.help}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function VisitCard({ booking: b }: { booking: Booking }) {
  const t = useTranslations('agency.booking');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const overdue = isOverdueFinish(b, clientNow());
  return (
    <Card className="flex flex-col gap-base rounded-2xl shadow-xs">
      <h2 className="text-lg font-semibold">{t('visit')}</h2>
      <dl className="grid gap-md sm:grid-cols-2">
        <Detail label={t('when')} value={`${formatDateTimeET(b.starts_at, locale)} – ${formatTimeET(b.ends_at, locale)}`} />
        <Detail label={t('length')} value={formatDuration(b.duration_minutes, locale)} />
        <Detail label={t('service')} value={`${b.service.name} · ${status(`ServiceCategory.${b.service.category}`)}`} />
        <Detail label={t('price')} value={formatMoney(b.price.amount_cents, b.price.currency)} />
        <Detail label={t('preference')} value={status(`CompanionPreference.${b.companion_preference}`)} />
        <Detail
          label={t('companion')}
          value={
            b.companion ? (
              <Link href={agencyCompanionPath(b.companion.id)} className={cn('rounded-sm text-brand underline-offset-4 hover:underline', focusRing)}>
                {b.companion.display_name}
                {b.status === 'pending' || (b.status === 'confirmed' && b.companion_preference === 'specific_companion') ? ` · ${t('requestedByFamily')}` : ''}
              </Link>
            ) : (
              t('notAssigned')
            )
          }
        />
        <Detail label={t('instructions')} value={b.special_instructions || t('none')} className="sm:col-span-2" />
        {b.status_reason && <Detail label={b.status === 'declined' ? t('declineReason') : t('cancelReason')} value={b.status_reason} className="sm:col-span-2" />}
        {b.visit && (
          <>
            <Detail label={t('started')} value={b.visit.started_at ? formatDateTimeET(b.visit.started_at, locale) : t('notYet')} />
            <Detail label={t('finished')} value={b.visit.finished_at ? formatDateTimeET(b.visit.finished_at, locale) : t('notYet')} />
            {b.visit.notes && <Detail label={t('notes')} value={b.visit.notes} className="sm:col-span-2" />}
          </>
        )}
      </dl>
      {overdue && <p className="rounded-md bg-status-danger-bg p-md text-sm text-status-danger-fg">{t('overdueHelp', { time: formatTimeET(b.ends_at, locale) })}</p>}
      <p className="text-sm text-secondary">{t('etNote')}</p>
    </Card>
  );
}

function PeopleCard({ booking: b }: { booking: Booking }) {
  const t = useTranslations('agency.booking');
  const status = useTranslations('status');
  const a = b.address;
  return (
    <Card className="flex flex-col gap-base self-start rounded-2xl shadow-xs">
      <h2 className="text-lg font-semibold">{t('people')}</h2>
      <dl className="flex flex-col gap-md">
        <Detail
          label={t('family')}
          value={
            <div className="flex items-center gap-sm">
              <InitialsAvatar name={b.family.full_name} size="sm" />
              <span className="flex flex-col">
                <Link href={agencyFamilyPath(b.family.id)} className={cn('self-start rounded-sm text-brand underline-offset-4 hover:underline', focusRing)}>
                  {b.family.full_name}
                </Link>
                {b.family.email && <span className="text-sm text-secondary">{b.family.email}</span>}
                {b.family.phone && <span className="text-sm text-secondary">{b.family.phone}</span>}
              </span>
            </div>
          }
        />
        <Detail
          label={t('personVisited')}
          value={
            <div className="flex items-center gap-sm">
              <InitialsAvatar name={b.recipient.full_name} size="sm" />
              <span className="flex flex-col">
                <span className="font-medium">{b.recipient.full_name}</span>
                <span className="text-sm text-secondary">{status(`Relationship.${b.recipient.relationship}`)}</span>
              </span>
            </div>
          }
        />
        <Detail
          label={t('address')}
          value={
            <span className="flex flex-col">
              <span>{[a.line1, a.line2].filter(Boolean).join(', ')}</span>
              <span>{`${a.city}, ${a.state} ${a.zip_code}`}</span>
              {a.access_notes && <span className="text-sm text-secondary">{t('accessNotes', { notes: a.access_notes })}</span>}
            </span>
          }
        />
      </dl>
    </Card>
  );
}

function IssuesCard({ booking }: { booking: Booking }) {
  const t = useTranslations('agency.booking');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  return (
    <Card className="flex flex-col gap-base rounded-2xl shadow-xs">
      <h2 className="text-lg font-semibold">{t('issues')}</h2>
      <p className="text-sm text-secondary">{t('issuesNote')}</p>
      <ul className="flex flex-col gap-sm">
        {booking.issues!.map((issue) => (
          <li key={issue.id} className="flex flex-col gap-xs rounded-md border p-md">
            <span className="flex flex-wrap items-center gap-sm">
              <span className="font-medium">{status(`BookingIssueCategory.${issue.category}`)}</span>
              <StatusChip enumName="BookingIssueStatus" value={issue.status} />
            </span>
            <p>{issue.description}</p>
            <span className="text-sm text-secondary">{t('reportedBy', { name: issue.reported_by.display_name, date: formatDateTimeET(issue.created_at, locale) })}</span>
            {issue.resolution_note && <span className="text-sm">{t('resolution', { note: issue.resolution_note })}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function HistoryCard({ bookingId }: { bookingId: string }) {
  const t = useTranslations('agency.booking');
  const common = useTranslations('common');
  const locale = useLocale() as AppLocale;
  const history = useBookingHistory(bookingId);
  return (
    <Card className="flex flex-col gap-base rounded-2xl shadow-xs">
      <h2 className="text-lg font-semibold">{t('history')}</h2>
      {history.isPending ? (
        <div aria-busy className="flex flex-col gap-sm">
          <p className="sr-only" role="status">
            {common('loading')}
          </p>
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : history.isError ? (
        <ErrorState error={history.error} onRetry={() => void history.refetch()} className="py-base" />
      ) : history.data.length === 0 ? (
        <EmptyState icon={History} title={t('historyEmptyTitle')} body={t('historyEmptyBody')} className="py-base" />
      ) : (
        <ol className="flex flex-col gap-md border-l-2 pl-base">
          {history.data.map((h) => (
            <li key={h.id} className="flex flex-col gap-2xs">
              <span className="flex flex-wrap items-center gap-sm">
                <StatusChip enumName="BookingStatus" value={h.to} />
                {h.from === h.to && <span className="text-sm font-medium">{t('rescheduledEntry')}</span>}
                <span className="text-sm text-secondary">{formatDateTimeET(h.at, locale)}</span>
              </span>
              <span className="text-sm text-secondary">{t('by', { name: h.actor.display_name })}</span>
              {h.reason && <span className="text-sm">{h.reason}</span>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Detail({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2xs', className)}>
      <dt className="text-sm text-secondary">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
