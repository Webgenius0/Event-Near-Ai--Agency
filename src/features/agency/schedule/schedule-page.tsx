'use client';

import * as React from 'react';
import { CalendarX2, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertBanner,
  InitialsAvatar,
  PageHeader,
  PersonAvatar,
  SectionCard,
  useBreadcrumb,
} from '@/components/dashboard';
import { Button, buttonClasses } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { routes } from '@/config/routes';
import type { AgencyCompanion, AvailabilityRange, Booking } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { etDateOf, etDateToUtcIso, formatDayET, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { QuickView } from '../bookings/bookings-page';
import { useAgencyCompanions, useAgencySchedule, useAgencyServices } from '../hooks';
import { AssignDrawer } from './assign-drawer';
import {
  CALENDAR_VIEWS,
  assignLanes,
  clipToDay,
  groupByDay,
  isCalendarDate,
  rangeFor,
  shiftDate,
  timelineHours,
  visibleDays,
} from './calendar-math';
import type { CalendarView } from './calendar-math';

const MONTH_CELL_LIMIT = 3;

const statusBlockTone: Record<string, string> = {
  pending: 'bg-status-warning-bg text-status-warning-fg border-l-status-warning-fg',
  confirmed: 'bg-status-info-bg text-status-info-fg border-l-status-info-fg',
  assigned: 'bg-brand-subtle text-brand border-l-brand',
  in_progress: 'bg-status-success-bg text-status-success-fg border-l-status-success-fg',
  completed: 'bg-status-success-bg text-status-success-fg border-l-status-success-fg',
};

const availabilityBlockClass: Record<Exclude<AvailabilityRange['state'], 'booked'>, string> = {
  available: 'bg-status-success-bg text-status-success-fg border-l-status-success-fg',
  unavailable: 'bg-status-neutral-bg text-status-neutral-fg border-l-neutral-400',
};

/** ET "today" from the client clock (tests pin it to the fixture anchor). */
const todayET = () => etDateOf(new Date(clientNow()));

/** Short display name like "R. Patel" or "Wei Chen" -> "W. Chen". */
function shortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return fullName;
  return `${parts[0]![0]}. ${parts.slice(1).join(' ')}`;
}

/** Wall-clock label of `minutes` after 00:00 ET on `day`. */
function minutesLabel(minutes: number, day: string, locale: AppLocale): string {
  return formatTimeET(new Date(Date.parse(etDateToUtcIso(day)) + minutes * 60_000).toISOString(), locale);
}

/** Ranges of companions on one ET day, excluding the agency's own booked visits. */
function availabilityOnDay(ranges: AvailabilityRange[], day: string) {
  return ranges
    .filter((r) => r.state !== 'booked')
    .map((r) => ({ range: r, span: clipToDay(r.starts_at, r.ends_at, day) }))
    .filter((x): x is { range: AvailabilityRange; span: { start: number; end: number } } => x.span !== null);
}

interface ScheduleConflict {
  companionName: string;
  dayLabel: string;
  firstTime: string;
  secondTime: string;
}

/** Finds overlapping visits for the same companion in the loaded booking list (G-56 banner). */
function detectConflicts(bookings: Booking[], locale: AppLocale): ScheduleConflict[] {
  const byCompanion = new Map<string, Booking[]>();
  for (const b of bookings) {
    if (!b.companion) continue;
    byCompanion.set(b.companion.id, [...(byCompanion.get(b.companion.id) ?? []), b]);
  }
  const out: ScheduleConflict[] = [];
  for (const list of byCompanion.values()) {
    const sorted = [...list].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const a = sorted[i]!;
      const b = sorted[i + 1]!;
      if (Date.parse(b.starts_at) < Date.parse(a.ends_at)) {
        out.push({
          companionName: a.companion!.display_name,
          dayLabel: formatDayET(a.starts_at, locale),
          firstTime: formatTimeET(a.starts_at, locale),
          secondTime: formatTimeET(b.starts_at, locale),
        });
      }
    }
  }
  return out;
}

/**
 * G-50–G-56 Calendar, schedule & availability in New York time (ET).
 * Supports Month (G-50), Week (G-51), Day (G-52), Companion schedule (G-53),
 * Assign from calendar drawer (G-55), and Schedule conflict warning (G-56).
 */
export function SchedulePage() {
  const t = useTranslations('agency.schedule');
  const nav = useTranslations('nav');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  const [view, setView] = React.useState<CalendarView>(() => {
    const v = search.get('view');
    return CALENDAR_VIEWS.includes(v as CalendarView) ? (v as CalendarView) : 'week';
  });
  const [date, setDate] = React.useState(() => (isCalendarDate(search.get('date')) ? search.get('date')! : todayET()));
  const [companionId, setCompanionId] = React.useState<string | null>(() => search.get('companion') || null);
  const [serviceId, setServiceId] = React.useState<string>('');
  const [statusFilter, setStatusFilter] = React.useState<string>('');
  const [quickView, setQuickView] = React.useState<string | null>(null);
  const [assigning, setAssigning] = React.useState<Booking | null>(null);
  const [conflictModalOpen, setConflictModalOpen] = React.useState(false);

  const update = React.useCallback(
    (next: { view?: CalendarView; date?: string; companionId?: string | null }) => {
      const v = next.view ?? view;
      const d = next.date ?? date;
      const c = next.companionId !== undefined ? next.companionId : companionId;
      setView(v);
      setDate(d);
      setCompanionId(c);
      const params = new URLSearchParams({ view: v, date: d });
      if (c) params.set('companion', c);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [view, date, companionId, router, pathname],
  );

  const range = rangeFor(view, date);
  const schedule = useAgencySchedule({ ...range, companionId: view === 'day' ? null : companionId });
  const companions = useAgencyCompanions({ page: 1, perPage: 100, filter: { status: 'active' } });
  const services = useAgencyServices({ page: 1, perPage: 100 });
  const activeCompanions = companions.data?.data ?? [];
  const activeServices = services.data?.data ?? [];
  const days = visibleDays(view, date);

  const selectedCompanion = companionId ? activeCompanions.find((c) => c.companion.id === companionId) : null;
  const isCompanionMode = Boolean(selectedCompanion && view === 'week');

  // Breadcrumbs matching G-50 – G-56
  const lastCrumb = conflictModalOpen
    ? t('breadcrumb.conflict')
    : assigning
      ? t('breadcrumb.assign')
      : isCompanionMode && selectedCompanion
        ? selectedCompanion.companion.full_name
        : t(`breadcrumb.${view}`);

  useBreadcrumb([
    { label: nav('schedule'), href: routes.agencySchedule },
    { label: lastCrumb },
  ]);

  const rawBookings = React.useMemo(() => schedule.data?.bookings ?? [], [schedule.data?.bookings]);
  const bookings = React.useMemo(
    () =>
      rawBookings.filter((b) => {
        if (serviceId && b.service.id !== serviceId) return false;
        if (statusFilter && b.status !== statusFilter) return false;
        return true;
      }),
    [rawBookings, serviceId, statusFilter],
  );
  const availability = schedule.data?.availability ?? [];
  const conflicts = React.useMemo(() => detectConflicts(bookings, locale), [bookings, locale]);

  const monthHeading = new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-Hans-CN' : 'en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: 'long',
  }).format(new Date(etDateToUtcIso(`${date.slice(0, 7)}-15`)));

  const weekDays = view === 'week' ? days : visibleDays('week', date);
  const weekHeading = t('weekTitle', {
    from: formatDayET(etDateToUtcIso(weekDays[0]!), locale),
    to: formatDayET(etDateToUtcIso(weekDays[6]!), locale),
  });

  const dayHeading = new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-Hans-CN' : 'en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(etDateToUtcIso(date)));

  const totalHours = Math.round(bookings.reduce((sum, b) => sum + b.duration_minutes, 0) / 60);

  const pageTitle = isCompanionMode && selectedCompanion
    ? t('companionScheduleTitle', { name: selectedCompanion.companion.full_name })
    : t('title');

  const pageSubtitle = isCompanionMode
    ? t('companionScheduleSubtitle', { range: weekHeading, count: bookings.length, hours: totalHours })
    : view === 'month'
      ? `${monthHeading} · ${t('nyTimeLabel')}`
      : view === 'week'
        ? weekHeading
        : dayHeading;

  const selectClass = cn(
    'min-h-11 max-w-full rounded-xl border bg-card px-md text-body-s-13 font-medium text-primary shadow-xs',
    focusRing,
  );

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title={pageTitle}
        subtitle={pageSubtitle}
        actions={
          isCompanionMode && selectedCompanion ? (
            <Link href={`${routes.agencyCompanions}/${selectedCompanion.companion.id}`} className={buttonClasses({ variant: 'secondary' })}>
              {t('viewProfile')}
            </Link>
          ) : (
            <div role="group" aria-label={t('viewLabel')} className="flex flex-wrap items-center gap-sm">
              {(['day', 'week', 'month'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => update({ view: v })}
                  className={cn(
                    'min-h-11 rounded-xl px-lg text-body-m-14 font-medium transition-colors',
                    v === view
                      ? 'bg-action-primary text-on-brand'
                      : 'border border-action-primary/40 bg-card text-brand hover:bg-brand-subtle',
                    focusRing,
                  )}
                >
                  {t(`view.${v}`)}
                </button>
              ))}
            </div>
          )
        }
      />

      {/* Filter bar (G-50, G-51, G-53) + compact date navigation */}
      <div className="flex flex-wrap items-center gap-md">
        <select
          aria-label={t('companionFilter')}
          className={selectClass}
          value={companionId ?? ''}
          onChange={(e) => update({ companionId: e.target.value || null })}
        >
          <option value="">{t('allCompanions')}</option>
          {activeCompanions.map((r) => (
            <option key={r.companion.id} value={r.companion.id}>
              {r.companion.full_name}
            </option>
          ))}
        </select>

        {!isCompanionMode && (
          <>
            <select
              aria-label={t('serviceFilter')}
              className={selectClass}
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
            >
              <option value="">{t('allServices')}</option>
              {activeServices.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label={t('statusFilter')}
              className={selectClass}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">{t('allStatuses')}</option>
              {(['pending', 'confirmed', 'assigned', 'in_progress', 'completed'] as const).map((s) => (
                <option key={s} value={s}>
                  {status(`BookingStatus.${s}`)}
                </option>
              ))}
            </select>
          </>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-sm">
          <Link href={`${routes.agencySchedule}/availability`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            {t('teamAvailabilityLink')}
          </Link>
          <div className="flex items-center gap-xs">
            <Button variant="secondary" size="icon" aria-label={t(`previous.${view}`)} onClick={() => update({ date: shiftDate(view, date, -1) })}>
              <ChevronLeft aria-hidden className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => update({ date: todayET() })}>
              {t('today')}
            </Button>
            <Button variant="secondary" size="icon" aria-label={t(`next.${view}`)} onClick={() => update({ date: shiftDate(view, date, 1) })}>
              <ChevronRight aria-hidden className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* G-56 Schedule conflict banner when overlapping visits exist */}
      {conflicts.length > 0 && (
        <AlertBanner
          title={t('conflictBannerTitle', { count: conflicts.length })}
          body={t('conflictBannerBody', {
            name: conflicts[0]!.companionName,
            day: conflicts[0]!.dayLabel,
            first: conflicts[0]!.firstTime,
            second: conflicts[0]!.secondTime,
          })}
        />
      )}

      {schedule.isPending ? (
        <div aria-busy className="flex flex-col gap-sm">
          <p className="sr-only" role="status">
            {t('loading')}
          </p>
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      ) : schedule.isError ? (
        <ErrorState error={schedule.error} onRetry={() => void schedule.refetch()} />
      ) : (
        <div aria-busy={schedule.isFetching || undefined} className={cn('flex flex-col gap-base', schedule.isFetching && 'opacity-60')}>
          {bookings.length === 0 && (view !== 'day' || availability.length === 0) ? (
            <EmptyState
              icon={CalendarX2}
              title={t(`empty.${view}Title`)}
              body={companionId ? t('emptyCompanionBody') : t('emptyBody')}
              action={{ label: t('today'), onClick: () => update({ date: todayET() }) }}
            />
          ) : view === 'month' ? (
            <MonthView
              days={days}
              month={date.slice(0, 7)}
              bookings={bookings}
              onOpen={setQuickView}
              onDay={(d) => update({ view: 'day', date: d })}
            />
          ) : view === 'week' ? (
            <WeekTimeGrid
              days={days}
              bookings={bookings}
              availability={availability}
              companions={activeCompanions}
              onOpen={setQuickView}
              onDay={(d) => update({ view: 'day', date: d })}
            />
          ) : (
            <DayTimelineView
              day={date}
              bookings={bookings}
              companions={activeCompanions}
              onOpen={setQuickView}
              onAssign={setAssigning}
            />
          )}
        </div>
      )}

      <QuickView bookingId={quickView} onClose={() => setQuickView(null)} />
      {assigning && (
        <AssignDrawer
          booking={assigning}
          initialCompanionId={companionId}
          onClose={() => {
            setAssigning(null);
            setConflictModalOpen(false);
          }}
          onConflictModalChange={setConflictModalOpen}
        />
      )}
    </div>
  );
}

/** G-50 Month calendar card with uppercase weekday header and left-accent visit pills. */
function MonthView({
  days,
  month,
  bookings,
  onOpen,
  onDay,
}: {
  days: string[];
  month: string;
  bookings: Booking[];
  onOpen: (id: string) => void;
  onDay: (day: string) => void;
}) {
  const t = useTranslations('agency.schedule');
  const locale = useLocale() as AppLocale;
  const byDay = groupByDay(bookings, (b) => b.starts_at);
  const today = todayET();
  const weekdays = days.slice(0, 7).map((d) =>
    new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-Hans-CN' : 'en-US', {
      timeZone: 'UTC',
      weekday: 'short',
    })
      .format(new Date(`${d}T12:00:00Z`))
      .toUpperCase(),
  );
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));

  return (
    <div className="overflow-x-auto rounded-2xl border bg-card shadow-elevation-1-card">
      <table className="w-full min-w-[46rem] table-fixed border-collapse">
        <caption className="sr-only">{t('monthCaption')}</caption>
        <thead>
          <tr className="bg-subtle/40">
            {weekdays.map((w) => (
              <th key={w} scope="col" className="border-b px-md py-sm text-left text-caption-12 font-medium text-secondary">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const items = byDay.get(day) ?? [];
                const outside = day.slice(0, 7) !== month;
                const isToday = day === today;
                return (
                  <td key={day} className={cn('h-28 border-b border-r p-sm align-top last:border-r-0', outside && 'bg-subtle/20')}>
                    <div className="flex h-full flex-col gap-xs">
                      <button
                        type="button"
                        onClick={() => onDay(day)}
                        aria-label={t('openDay', { day: formatDayET(etDateToUtcIso(day), locale), count: items.length })}
                        className={cn(
                          'self-start rounded-md px-2xs text-body-s-13 font-medium hover:underline',
                          isToday ? 'font-bold text-brand' : outside ? 'text-tertiary' : 'text-secondary',
                          focusRing,
                        )}
                      >
                        {Number(day.slice(8))}
                      </button>
                      {items.slice(0, MONTH_CELL_LIMIT).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => onOpen(b.id)}
                          className={cn(
                            'w-full truncate rounded-md border-l-[3px] px-xs py-2xs text-left text-caption-12 font-medium transition-transform active:scale-[0.98]',
                            statusBlockTone[b.status] ?? 'bg-brand-subtle text-brand border-l-brand',
                            focusRing,
                          )}
                        >
                          {formatTimeET(b.starts_at, locale).replace(/ (AM|PM)$/, '')} {shortName(b.recipient.full_name)}
                        </button>
                      ))}
                      {items.length > MONTH_CELL_LIMIT && (
                        <button
                          type="button"
                          onClick={() => onDay(day)}
                          className={cn('text-left text-caption-12 font-medium text-brand hover:underline', focusRing)}
                        >
                          {t('more', { count: items.length - MONTH_CELL_LIMIT })}
                        </button>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** G-51 & G-53 Week time-grid (8:00 AM–4:00 PM ET) with 7 day columns and positioned visit/unavailable blocks. */
function WeekTimeGrid({
  days,
  bookings,
  availability,
  companions,
  onOpen,
  onDay,
}: {
  days: string[];
  bookings: Booking[];
  availability: AvailabilityRange[];
  companions: AgencyCompanion[];
  onOpen: (id: string) => void;
  onDay: (day: string) => void;
}) {
  const t = useTranslations('agency.schedule');
  const locale = useLocale() as AppLocale;
  const byDay = groupByDay(bookings, (b) => b.starts_at);
  const today = todayET();

  const allSpans = bookings
    .map((b) => ({ day: etDateOf(new Date(b.starts_at)), span: clipToDay(b.starts_at, b.ends_at, etDateOf(new Date(b.starts_at))) }))
    .filter((x): x is { day: string; span: { start: number; end: number } } => x.span !== null)
    .map((x) => x.span);
  const hours = timelineHours(allSpans, { from: 8, to: 16 });
  const hourRows = Array.from({ length: hours.to - hours.from }, (_, i) => hours.from + i);
  const rowHeight = 56; // px per hour
  const companionMap = new Map(companions.map((c) => [c.companion.id, c.companion.full_name]));

  return (
    <div className="overflow-x-auto rounded-2xl border bg-card shadow-elevation-1-card">
      <div className="min-w-[52rem]">
        {/* Day headers */}
        <div className="grid grid-cols-[5.5rem_repeat(7,minmax(0,1fr))] border-b bg-subtle/40">
          <div className="p-sm" />
          {days.map((day) => {
            const isToday = day === today;
            const label = new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-Hans-CN' : 'en-US', {
              timeZone: 'America/New_York',
              weekday: 'short',
              day: 'numeric',
            }).format(new Date(etDateToUtcIso(day)));
            return (
              <div key={day} className="border-l px-sm py-md">
                <button
                  type="button"
                  onClick={() => onDay(day)}
                  className={cn(
                    'text-body-s-13 font-medium hover:underline',
                    isToday ? 'font-semibold text-brand' : 'text-secondary',
                    focusRing,
                  )}
                >
                  {label}
                </button>
              </div>
            );
          })}
        </div>

        {/* Hourly grid */}
        <div className="grid grid-cols-[5.5rem_repeat(7,minmax(0,1fr))]">
          {/* Time labels */}
          <div className="flex flex-col">
            {hourRows.map((h) => (
              <div key={h} style={{ height: `${rowHeight}px` }} className="border-b px-md py-xs text-caption-12 text-secondary last:border-b-0">
                {minutesLabel(h * 60, days[0]!, locale)}
              </div>
            ))}
          </div>

          {/* 7 day columns */}
          {days.map((day) => {
            const dayBookings = byDay.get(day) ?? [];
            const dayUnavailable = availabilityOnDay(availability, day).filter((x) => x.range.state === 'unavailable');
            const totalMinutes = (hours.to - hours.from) * 60;
            const totalHeight = hourRows.length * rowHeight;
            const bookingSpans = dayBookings.map((b) => clipToDay(b.starts_at, b.ends_at, day) ?? { start: hours.from * 60, end: hours.from * 60 + 60 });
            const { lanes: colIndex, count: laneCount } = assignLanes(bookingSpans);

            return (
              <div
                key={day}
                role="region"
                aria-label={formatDayET(etDateToUtcIso(day), locale)}
                style={{ height: `${totalHeight}px` }}
                className="relative border-l"
              >
                {/* Hour grid lines */}
                {hourRows.map((h) => (
                  <div key={h} style={{ height: `${rowHeight}px` }} className="border-b last:border-b-0" />
                ))}

                {/* Unavailable blocks (ISO-A: never leak private reason or other agency name) */}
                {dayUnavailable.slice(0, 1).map(({ range, span }) => {
                  const top = ((Math.max(span.start, hours.from * 60) - hours.from * 60) / totalMinutes) * totalHeight;
                  const height = Math.max(((Math.min(span.end, hours.to * 60) - Math.max(span.start, hours.from * 60)) / totalMinutes) * totalHeight, 44);
                  const cname = companionMap.get(range.companion_id);
                  return (
                    <div
                      key={`${range.companion_id}-${span.start}`}
                      style={{ top: `${top + 2}px`, height: `${height - 4}px` }}
                      className={cn(
                        'absolute inset-x-1 overflow-hidden rounded-lg border-l-[3px] px-sm py-xs text-caption-12',
                        availabilityBlockClass.unavailable,
                      )}
                    >
                      <p className="font-semibold">{t('availability.unavailable')}</p>
                      {cname && <p className="truncate">{cname}</p>}
                    </div>
                  );
                })}

                {/* Visit blocks */}
                {dayBookings.map((b, idx) => {
                  const span = clipToDay(b.starts_at, b.ends_at, day);
                  if (!span) return null;
                  const top = ((Math.max(span.start, hours.from * 60) - hours.from * 60) / totalMinutes) * totalHeight;
                  const height = Math.max(((Math.min(span.end, hours.to * 60) - Math.max(span.start, hours.from * 60)) / totalMinutes) * totalHeight, 48);
                  const laneWidth = 100 / laneCount;
                  const leftPct = colIndex[idx]! * laneWidth;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onOpen(b.id)}
                      style={{
                        top: `${top + 2}px`,
                        height: `${height - 4}px`,
                        left: `calc(${leftPct}% + 3px)`,
                        width: `calc(${laneWidth}% - 6px)`,
                      }}
                      className={cn(
                        'absolute flex flex-col items-start overflow-hidden rounded-lg border-l-[3px] px-sm py-xs text-left transition-transform active:scale-[0.98]',
                        statusBlockTone[b.status] ?? 'bg-brand-subtle text-brand border-l-brand',
                        focusRing,
                      )}
                    >
                      <span className="w-full truncate text-caption-12 font-semibold">
                        {formatTimeET(b.starts_at, locale).replace(/ (AM|PM)$/, '')}–{formatTimeET(b.ends_at, locale)}
                      </span>
                      <span className="w-full truncate text-caption-12">
                        {t('visitSummary', { person: shortName(b.recipient.full_name), service: b.service.name })}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** G-52 Day view: hourly timeline on the left + "Unassigned today" & "Companions working" cards on the right. */
function DayTimelineView({
  day,
  bookings,
  companions,
  onOpen,
  onAssign,
}: {
  day: string;
  bookings: Booking[];
  companions: AgencyCompanion[];
  onOpen: (id: string) => void;
  onAssign: (booking: Booking) => void;
}) {
  const t = useTranslations('agency.schedule');
  const locale = useLocale() as AppLocale;
  const todays = bookings.filter((b) => clipToDay(b.starts_at, b.ends_at, day) !== null);
  const unassigned = todays.filter((b) => b.companion === null);

  const spans = todays.map((b) => clipToDay(b.starts_at, b.ends_at, day)!);
  const hours = timelineHours(spans, { from: 8, to: 17 });
  const hourRows = Array.from({ length: hours.to - hours.from }, (_, i) => hours.from + i);
  const { lanes: colIndex, count: laneCount } = assignLanes(spans);

  // Companions working today (with avatar from activeCompanions)
  const avatarMap = new Map(companions.map((c) => [c.companion.id, c.companion.avatar_url]));
  const workingMap = new Map<string, { id: string; name: string; avatar: string | null; start: string; end: string }>();
  for (const b of todays) {
    if (!b.companion) continue;
    const existing = workingMap.get(b.companion.id);
    if (!existing) {
      workingMap.set(b.companion.id, {
        id: b.companion.id,
        name: b.companion.display_name,
        avatar: avatarMap.get(b.companion.id) ?? null,
        start: b.starts_at,
        end: b.ends_at,
      });
    } else {
      if (Date.parse(b.starts_at) < Date.parse(existing.start)) existing.start = b.starts_at;
      if (Date.parse(b.ends_at) > Date.parse(existing.end)) existing.end = b.ends_at;
    }
  }
  const workingList = [...workingMap.values()];
  const rowHeight = 68;
  const totalHeight = hourRows.length * rowHeight;
  const totalMinutes = (hours.to - hours.from) * 60;

  return (
    <div className="grid grid-cols-1 items-start gap-lg lg:grid-cols-[1fr_20rem]">
      {/* Left: Hourly timeline card */}
      <SectionCard className="p-0 overflow-hidden">
        <div className="relative flex" style={{ height: `${totalHeight}px` }}>
          <div className="w-24 shrink-0 border-r">
            {hourRows.map((h) => (
              <div key={h} style={{ height: `${rowHeight}px` }} className="border-b px-base py-sm text-caption-12 text-secondary last:border-b-0">
                {minutesLabel(h * 60, day, locale)}
              </div>
            ))}
          </div>
          <div className="relative flex-1">
            {hourRows.map((h) => (
              <div key={h} style={{ height: `${rowHeight}px` }} className="border-b last:border-b-0" />
            ))}
            {todays.map((b, idx) => {
              const span = spans[idx]!;
              const top = ((Math.max(span.start, hours.from * 60) - hours.from * 60) / totalMinutes) * totalHeight;
              const laneWidth = 100 / laneCount;
              const leftPct = colIndex[idx]! * laneWidth;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onOpen(b.id)}
                  style={{
                    top: `${top + 4}px`,
                    left: `calc(${leftPct}% + 12px)`,
                    width: `calc(${Math.min(laneWidth, 55)}% - 16px)`,
                  }}
                  className={cn(
                    'absolute flex min-h-14 flex-col items-start rounded-lg border-l-[3px] px-md py-sm text-left shadow-xs transition-transform active:scale-[0.98]',
                    statusBlockTone[b.status] ?? 'bg-brand-subtle text-brand border-l-brand',
                    focusRing,
                  )}
                >
                  <span className="text-caption-12 font-semibold">
                    {formatTimeET(b.starts_at, locale).replace(/ (AM|PM)$/, '')} – {formatTimeET(b.ends_at, locale)}
                  </span>
                  <span className="w-full truncate text-caption-12">
                    {shortName(b.recipient.full_name)} · {b.service.name} ·{' '}
                    {b.companion ? b.companion.display_name : b.status === 'pending' ? t('requestTag') : t('unassignedTag')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </SectionCard>

      {/* Right sidebar: Unassigned today & Companions working */}
      <div className="flex flex-col gap-lg">
        <SectionCard title={t('unassignedTodayTitle')}>
          {unassigned.length === 0 ? (
            <p className="text-body-s-13 text-secondary">{t('allAssignedToday')}</p>
          ) : (
            <ul className="divide-y">
              {unassigned.map((b) => (
                <li key={b.id} className="py-sm first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onAssign(b)}
                    className={cn('flex w-full items-center gap-sm rounded-lg p-xs text-left hover:bg-subtle', focusRing)}
                  >
                    <InitialsAvatar name={b.recipient.full_name} size="sm" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-body-s-13 font-semibold text-primary">
                        {shortName(b.recipient.full_name)} · {formatTimeET(b.starts_at, locale)}
                      </span>
                      <span className="truncate text-caption-12 text-secondary">{b.service.name}</span>
                    </div>
                    <StatusChip enumName="BookingStatus" value={b.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t('companionsWorkingTitle')}>
          {workingList.length === 0 ? (
            <p className="text-body-s-13 text-secondary">{t('noCompanionsWorking')}</p>
          ) : (
            <ul className="divide-y">
              {workingList.map((c) => (
                <li key={c.id} className="flex items-center gap-sm py-sm first:pt-0 last:pb-0">
                  <PersonAvatar name={c.name} url={c.avatar} className="h-9 w-9" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body-s-13 font-semibold text-primary">{c.name}</span>
                    <span className="text-caption-12 text-secondary">
                      {formatTimeET(c.start, locale)} – {formatTimeET(c.end, locale)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
