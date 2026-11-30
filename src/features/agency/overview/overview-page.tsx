'use client';

import * as React from 'react';
import { AlertTriangle, Bell, Calendar, Check, ChevronRight, ClipboardCheck, CreditCard, FileCheck2, FileText, Mail, MessageSquare, Play, UserPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { BarChart, DonutChart, InitialsAvatar, PageHeader, SectionCard, StatCard } from '@/components/dashboard';
import type { BarDatum, DonutDatum } from '@/components/dashboard';
import { buttonClasses } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import type { ChipEnum } from '@/components/ui/status-chip';
import { agencyBookingPath, agencyBookingsViewPath, routes } from '@/config/routes';
import { useBookings, useMe } from '@/lib/api/hooks';
import type { AgencyOverview, AppNotification, Booking } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { APP_TIME_ZONE, addDays, etDateOf, etDateToUtcIso, formatDayET, formatElapsed, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { notificationTarget } from '../notifications/notifications-page';
import { useAgencyCompanions, useAgencyOverview, useAgencyProfile, useAgencyReport, useInvitations, useNotifications } from '../hooks';

const DAY_MS = 86_400_000;
const UPCOMING = ['pending', 'confirmed', 'assigned'];

/** ET calendar helpers on YYYY-MM-DD strings. */
function mondayOf(date: string): string {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
function nextMonthStart(date: string): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

/** "Good morning" before 12:00 ET, "Good afternoon" before 17:00, then "Good evening". */
function greetingKey(nowMs: number): 'greetingMorning' | 'greetingAfternoon' | 'greetingEvening' {
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: APP_TIME_ZONE }).format(nowMs));
  return hour < 12 ? 'greetingMorning' : hour < 17 ? 'greetingAfternoon' : 'greetingEvening';
}

/** G-06 Overview (KPIs, bookings per week, bookings by status, new requests, recent activity) · G-07 new agency. */
export function OverviewPage() {
  const overview = useAgencyOverview();
  if (overview.isPending) return <OverviewSkeleton />;
  if (overview.isError) return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;
  return overview.data.is_new_agency ? <NewAgency data={overview.data} /> : <Dashboard data={overview.data} />;
}

function OverviewSkeleton() {
  const t = useTranslations('common');
  return (
    <div aria-busy className="flex flex-col gap-xl">
      <p className="sr-only" role="status">
        {t('loading')}
      </p>
      <Skeleton className="h-9 w-72" />
      <div className="grid gap-lg sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-36 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

function useHeaderNames() {
  const me = useMe();
  const first = me.data?.full_name.trim().split(/\s+/)[0] ?? '';
  const agency = me.data?.agency?.name ?? '';
  return { first, agency };
}

function Dashboard({ data }: { data: AgencyOverview }) {
  const t = useTranslations('agency.overview');
  const locale = useLocale() as AppLocale;
  const { first, agency } = useHeaderNames();
  const nowMs = clientNow();
  const today = etDateOf(new Date(nowMs));
  const weeksFrom = addDays(mondayOf(today), -42);
  const from = weeksFrom < monthStart(today) ? weeksFrom : monthStart(today);
  const to = nextMonthStart(today) > addDays(today, 8) ? nextMonthStart(today) : addDays(today, 8);
  const report = useAgencyReport('bookings', { from: etDateToUtcIso(from), to: etDateToUtcIso(to) });
  const completedAll = useBookings('agency', { page: 1, perPage: 1, filter: { status: 'completed' } });
  const companions = useAgencyCompanions({ page: 1, perPage: 1 });
  const invitations = useInvitations({ page: 1, perPage: 100, filter: { status: 'pending' } });

  const rows = (report.data?.rows ?? []) as { starts_at: string; status: string }[];
  const dayOf = (iso: string) => etDateOf(new Date(iso));
  const inMonth = rows.filter((r) => dayOf(r.starts_at) >= monthStart(today) && dayOf(r.starts_at) < nextMonthStart(today));
  const upcoming7 = rows.filter((r) => UPCOMING.includes(r.status) && Date.parse(r.starts_at) >= nowMs && Date.parse(r.starts_at) < nowMs + 7 * DAY_MS).length;
  const completedMonth = inMonth.filter((r) => r.status === 'completed').length;
  const cancelledMonth = inMonth.filter((r) => r.status === 'cancelled').length;
  const tomorrowEnd = Date.parse(etDateToUtcIso(addDays(today, 2)));
  const expiringTomorrow = (invitations.data?.data ?? []).filter((i) => Date.parse(i.expires_at) >= Date.parse(etDateToUtcIso(addDays(today, 1))) && Date.parse(i.expires_at) < tomorrowEnd).length;
  const reportLoading = report.isPending;
  const dash = '—';

  const dateLine = new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-CN' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: APP_TIME_ZONE }).format(nowMs);

  return (
    <section className="flex flex-col gap-xl" aria-labelledby="overview-title">
      <PageHeader
        titleId="overview-title"
        title={t(greetingKey(nowMs), { name: first })}
        subtitle={t('subtitle', { date: dateLine, agency })}
        actions={
          <>
            <Link href={`${routes.agencyCompanions}?invite=1`} className={buttonClasses({ variant: 'secondary', className: 'border-brand text-brand' })}>
              <UserPlus aria-hidden className="h-4 w-4" />
              {t('inviteCompanion')}
            </Link>
            <Link href={agencyBookingsViewPath('requests')} className={buttonClasses()}>
              {t('viewNewRequests')}
            </Link>
          </>
        }
      />
      <div className="grid gap-lg sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Calendar} label={t('newRequests')} value={data.kpis.pending_requests} hint={t('newRequestsHint')} href={agencyBookingsViewPath('requests')} />
        <StatCard icon={Calendar} label={t('upcoming')} value={upcoming7} loading={reportLoading} hint={t('upcomingHint')} href={routes.agencyBookings} />
        <StatCard icon={Calendar} label={t('completed')} value={completedAll.data?.meta.total ?? dash} loading={completedAll.isPending} hint={reportLoading ? undefined : t('completedHint', { count: completedMonth })} trend={completedMonth > 0 ? 'up' : 'neutral'} />
        <StatCard icon={Calendar} label={t('cancelled')} value={cancelledMonth} loading={reportLoading} hint={t('thisMonth')} />
        <StatCard icon={Calendar} label={t('totalCompanions')} value={companions.data?.meta.total ?? dash} loading={companions.isPending} hint={t('activeHint', { count: data.kpis.active_companions })} href={routes.agencyCompanions} />
        <StatCard icon={Calendar} label={t('activeCompanions')} value={data.kpis.active_companions} href={routes.agencyCompanions} />
        <StatCard icon={Calendar} label={t('pendingInvitations')} value={invitations.data?.meta.total ?? dash} loading={invitations.isPending} hint={expiringTomorrow > 0 ? t('expiresTomorrow', { count: expiringTomorrow }) : undefined} />
        <StatCard icon={Calendar} label={t('totalFamilies')} value={data.kpis.families} href={routes.agencyFamilies} />
      </div>

      <div className="grid gap-lg lg:grid-cols-2">
        <SectionCard titleId="per-week-title" title={t('perWeekTitle')} subtitle={t('perWeekSubtitle', { agency })}>
          {report.isError ? <ErrorState error={report.error} onRetry={() => void report.refetch()} /> : reportLoading ? <Skeleton className="h-36 w-full" /> : <WeeklyBars rows={rows} today={today} />}
        </SectionCard>
        <SectionCard titleId="by-status-title" title={t('byStatusTitle')} subtitle={t('thisMonth')}>
          {report.isError ? <ErrorState error={report.error} onRetry={() => void report.refetch()} /> : reportLoading ? <Skeleton className="h-36 w-full" /> : <StatusDonut rows={inMonth} />}
        </SectionCard>
      </div>

      <div className="grid items-start gap-lg xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <NewRequests nowMs={nowMs} />
        <RecentActivity />
      </div>

      <Attention data={data} />
    </section>
  );
}

function WeeklyBars({ rows, today }: { rows: { starts_at: string }[]; today: string }) {
  const t = useTranslations('agency.overview');
  const locale = useLocale() as AppLocale;
  const current = mondayOf(today);
  const weeks = Array.from({ length: 7 }, (_, i) => addDays(current, (i - 6) * 7));
  const data: BarDatum[] = weeks.map((start) => {
    const end = addDays(start, 7);
    const value = rows.filter((r) => {
      const d = etDateOf(new Date(r.starts_at));
      return d >= start && d < end;
    }).length;
    return { label: t('weekOf', { date: formatDayET(etDateToUtcIso(start), locale) }), value, highlight: start === current };
  });
  return <BarChart data={data} label={t('perWeekLabel')} />;
}

/** Donut colours = the status chip foreground tokens (Confirmed blue, Assigned violet, Completed green, Pending amber, Cancelled grey). */
const DONUT: { status: string; stroke: string; dot: string }[] = [
  { status: 'confirmed', stroke: 'stroke-status-info-fg', dot: 'bg-status-info-fg' },
  { status: 'assigned', stroke: 'stroke-status-assigned-fg', dot: 'bg-status-assigned-fg' },
  { status: 'in_progress', stroke: 'stroke-status-brand-fg', dot: 'bg-status-brand-fg' },
  { status: 'completed', stroke: 'stroke-status-success-fg', dot: 'bg-status-success-fg' },
  { status: 'pending', stroke: 'stroke-status-warning-fg', dot: 'bg-status-warning-fg' },
  { status: 'cancelled', stroke: 'stroke-status-neutral-fg', dot: 'bg-status-neutral-fg' },
  { status: 'declined', stroke: 'stroke-neutral-400', dot: 'bg-neutral-400' },
  { status: 'expired', stroke: 'stroke-neutral-300', dot: 'bg-neutral-300' },
];

function StatusDonut({ rows }: { rows: { status: string }[] }) {
  const t = useTranslations('agency.overview');
  const status = useTranslations('status');
  const data: DonutDatum[] = DONUT.map((d) => ({
    key: d.status,
    label: status(`BookingStatus.${d.status}` as Parameters<typeof status>[0]),
    value: rows.filter((r) => r.status === d.status).length,
    strokeClass: d.stroke,
    dotClass: d.dot,
  }));
  return <DonutChart data={data} label={t('byStatusLabel')} emptyLabel={t('byStatusEmpty')} />;
}

function NewRequests({ nowMs }: { nowMs: number }) {
  const t = useTranslations('agency.overview');
  const rel = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const requests = useBookings('agency', { page: 1, perPage: 5, sort: 'starts_at', filter: { status: 'pending' } });
  const head = 'px-md py-sm text-left text-label-s-12 uppercase tracking-wide text-secondary';
  return (
    <SectionCard
      titleId="new-requests-title"
      title={t('requestsTitle')}
      action={
        <Link href={agencyBookingsViewPath('requests')} className={cn('rounded-sm text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
          {t('seeAll')}
        </Link>
      }
    >
      {requests.isPending ? (
        <Skeleton className="h-32 w-full" />
      ) : requests.isError ? (
        <ErrorState error={requests.error} onRetry={() => void requests.refetch()} />
      ) : requests.data.data.length === 0 ? (
        <p className="text-body-m-14 text-secondary">{t('requestsEmpty')}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full min-w-[34rem] border-collapse" aria-labelledby="new-requests-title">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className={head}>
                  {t('colBooking')}
                </th>
                <th scope="col" className={head}>
                  {t('colFamily')}
                </th>
                <th scope="col" className={head}>
                  {t('colWhen')}
                </th>
                <th scope="col" className={head}>
                  {t('colStatus')}
                </th>
              </tr>
            </thead>
            <tbody>
              {requests.data.data.map((b: Booking) => (
                <tr key={b.id} className="border-t align-top">
                  <td className="px-md py-md">
                    <Link href={agencyBookingPath(b.id)} className={cn('rounded-xs text-body-s-13 font-medium text-primary hover:underline', focusRing)}>
                      {t('bookingRef', { reference: b.reference })}
                    </Link>
                    <p className="text-caption-12 text-secondary">{t('received', { time: formatElapsed((nowMs - Date.parse(b.created_at)) / 60_000, locale) })}</p>
                  </td>
                  <td className="px-md py-md">
                    <div className="flex items-center gap-sm">
                      <InitialsAvatar name={b.family.full_name} />
                      <div className="min-w-0">
                        <p className="truncate text-body-s-13 font-medium text-primary">{b.family.full_name}</p>
                        <p className="truncate text-caption-12 text-secondary">{t('forRecipient', { name: b.recipient.full_name, relationship: rel(`Relationship.${b.recipient.relationship}` as Parameters<typeof rel>[0]) })}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-md py-md">
                    <p className="text-body-s-13 text-primary">{formatDayET(b.starts_at, locale)}</p>
                    <p className="text-caption-12 text-secondary">
                      {formatTimeET(b.starts_at, locale)} – {formatTimeET(b.ends_at, locale)}
                    </p>
                  </td>
                  <td className="px-md py-md">
                    <StatusChip enumName="BookingStatus" value={b.status} withIcon />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

/** Notification type → the chip that tells its state (G-06 Recent activity: In Progress, Under Review, Pending, Invited). */
const ACTIVITY_CHIP: Partial<Record<AppNotification['type'], { enumName: ChipEnum; value: string }>> = {
  booking_requested: { enumName: 'BookingStatus', value: 'pending' },
  booking_confirmed: { enumName: 'BookingStatus', value: 'confirmed' },
  companion_assigned: { enumName: 'BookingStatus', value: 'assigned' },
  visit_started: { enumName: 'BookingStatus', value: 'in_progress' },
  visit_completed: { enumName: 'BookingStatus', value: 'completed' },
  booking_cancelled: { enumName: 'BookingStatus', value: 'cancelled' },
  booking_declined: { enumName: 'BookingStatus', value: 'declined' },
  booking_expired: { enumName: 'BookingStatus', value: 'expired' },
  document_approved: { enumName: 'DocumentStatus', value: 'approved' },
  document_rejected: { enumName: 'DocumentStatus', value: 'rejected' },
  document_expiring: { enumName: 'DocumentStatus', value: 'expired' },
  invitation_received: { enumName: 'AgencyCompanionStatus', value: 'invited' },
};

/** Notifications carry no person, so each row shows a type icon (the frame shows the actor's photo / initials). */
function activityIcon(type: AppNotification['type']): LucideIcon {
  if (type.startsWith('visit_')) return Play;
  if (type.startsWith('booking_') || type === 'companion_assigned') return Calendar;
  if (type.startsWith('document_')) return FileText;
  if (type.startsWith('payment_') || type === 'refund_issued' || type === 'dispute_opened' || type === 'stripe_action_required') return CreditCard;
  if (type === 'invitation_received') return Mail;
  if (type === 'message_received') return MessageSquare;
  return Bell;
}

function RecentActivity() {
  const t = useTranslations('agency.overview');
  const locale = useLocale() as AppLocale;
  const list = useNotifications({ page: 1, perPage: 4 });
  return (
    <SectionCard titleId="activity-title" title={t('activityTitle')}>
      {list.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.data.length === 0 ? (
        <p className="text-body-m-14 text-secondary">{t('activityEmpty')}</p>
      ) : (
        <ul className="flex flex-col">
          {list.data.data.map((n) => {
            const chip = ACTIVITY_CHIP[n.type];
            const href = notificationTarget(n);
            const title = <span className="text-body-m-14 font-medium text-primary">{n.title}</span>;
            const Icon = activityIcon(n.type);
            return (
              <li key={n.id} className="flex items-start gap-md border-b py-md last:border-b-0">
                <span aria-hidden className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-icon-brand">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  {href ? (
                    <Link href={href} className={cn('rounded-xs hover:underline', focusRing)}>
                      {title}
                    </Link>
                  ) : (
                    title
                  )}
                  <p className="text-caption-12 text-secondary">
                    {formatDayET(n.created_at, locale)} · {formatTimeET(n.created_at, locale)}
                  </p>
                </div>
                {chip && <StatusChip enumName={chip.enumName} value={chip.value} withIcon className="shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

/** Kept from Phase 1 (REQ: documents, unassigned visits and issues need action) — not in the G-06 frame (Q-023). */
function Attention({ data }: { data: AgencyOverview }) {
  const t = useTranslations('agency.overview');
  const { attention } = data;
  const items = [
    { count: attention.documents_to_review, label: t('documentsToReview', { count: attention.documents_to_review }), href: routes.agencyCompanions, icon: FileCheck2 },
    { count: attention.unassigned_bookings, label: t('unassignedBookings', { count: attention.unassigned_bookings }), href: agencyBookingsViewPath('unassigned'), icon: ClipboardCheck },
    { count: attention.open_issues, label: t('openIssues', { count: attention.open_issues }), href: routes.agencyBookings, icon: AlertTriangle },
  ].filter((item) => item.count > 0);
  if (items.length === 0) return null;
  return (
    <SectionCard titleId="attention-title" title={t('attentionTitle')}>
      <ul className="flex flex-wrap gap-sm">
        {items.map((item) => (
          <li key={item.label}>
            <Link href={item.href} className={cn('flex min-h-11 items-center gap-sm rounded-md border bg-card px-md text-body-s-13 font-medium text-primary hover:bg-subtle', focusRing)}>
              <item.icon aria-hidden className="h-4 w-4 text-status-warning-fg" />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

/** G-07: new agency — zeros, then the five set-up steps (each row opens its screen). */
function NewAgency({ data }: { data: AgencyOverview }) {
  const t = useTranslations('agency.overview');
  const locale = useLocale() as AppLocale;
  const { first, agency } = useHeaderNames();
  const profile = useAgencyProfile();
  const invitations = useInvitations({ page: 1, perPage: 1 });
  const p = profile.data;
  const steps: { done: boolean; title: string; hint: string; href: string }[] = [
    {
      done: p?.status === 'active' && p.approved_at !== null,
      title: p?.status === 'active' ? t('stepApproved') : t('stepApprovalPending'),
      hint: p?.approved_at ? formatDayET(p.approved_at, locale) : t('stepApprovalHint'),
      href: routes.agencySettings,
    },
    { done: data.setup_checklist.profile_complete, title: t('stepProfile'), hint: t('stepProfileHint'), href: routes.agencySettings },
    { done: data.setup_checklist.has_active_service, title: t('stepServices'), hint: t('stepServicesHint'), href: routes.agencyNewService },
    { done: Boolean(p && p.service_area_zip_codes.length > 0 && p.operating_hours.length > 0), title: t('stepAreas'), hint: t('stepAreasHint'), href: routes.agencySettings },
    { done: data.setup_checklist.has_active_companion || (invitations.data?.meta.total ?? 0) > 0, title: t('stepCompanions'), hint: t('stepCompanionsHint'), href: `${routes.agencyCompanions}?invite=1` },
  ];
  return (
    <section className="flex flex-col gap-xl" aria-labelledby="overview-title">
      <PageHeader titleId="overview-title" title={t('welcomeName', { name: first })} subtitle={t('newAgencySubtitle', { agency })} />
      <div className="grid gap-lg sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Calendar} label={t('newRequests')} value={data.kpis.pending_requests} hint="—" />
        <StatCard icon={Calendar} label={t('upcoming')} value={data.kpis.upcoming_visits} hint="—" />
        <StatCard icon={Calendar} label={t('totalCompanions')} value={data.kpis.active_companions} hint="—" />
        <StatCard icon={Calendar} label={t('totalFamilies')} value={data.kpis.families} hint="—" />
      </div>
      <SectionCard titleId="get-started-title" title={t('getStartedTitle')}>
        {profile.isError ? (
          <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
        ) : (
          <ol className="flex flex-col rounded-md border" aria-labelledby="get-started-title">
            {steps.map((s) => (
              <li key={s.title} className="border-b last:border-b-0">
                <Link href={s.href} className={cn('flex min-h-14 items-center gap-md px-base py-sm hover:bg-muted', focusRing)}>
                  {s.done ? (
                    <span aria-hidden className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-status-success-fg text-on-brand">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  ) : (
                    <span aria-hidden className="h-5 w-5 shrink-0 rounded-full border border-strong bg-subtle" />
                  )}
                  <span className="sr-only">{s.done ? t('stepDone') : t('stepToDo')}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn('text-body-m-14 font-medium', s.done ? 'text-secondary' : 'text-primary')}>{s.title}</span>
                    <span className="text-caption-12 text-secondary">{s.hint}</span>
                  </span>
                  <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-icon-default" />
                </Link>
              </li>
            ))}
          </ol>
        )}
      </SectionCard>
    </section>
  );
}
