'use client';

import * as React from 'react';
import { AlertTriangle, BarChart3, Calendar, Download } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  BarChart,
  DonutChart,
  LineChart,
  PageHeader,
  PersonAvatar,
  SectionCard,
  StatCard,
  UnderlineTabs,
  useBreadcrumb,
} from '@/components/dashboard';
import { downloadBlob } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { focusRing } from '@/components/ui/focus';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import type { ChipEnum } from '@/components/ui/status-chip';
import { routes } from '@/config/routes';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AgencyReportType, Report } from '@/lib/api/types';
import { addDays, etDateOf, etDateToUtcIso, formatDateET, formatDateTimeET, formatMoney } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useSessionStore } from '@/stores/session.store';
import { AGENCY_REPORT_TYPE_VALUES } from '@/types/api.generated';
import { useAgencyReport } from '../hooks';

const DEFAULT_DAYS = 30;

const ENUM_COLUMNS: Partial<Record<AgencyReportType, Record<string, ChipEnum>>> = {
  bookings: { status: 'BookingStatus' },
  payments: { status: 'PaymentStatus' },
};

/**
 * G-69–G-74 Reports: Bookings, Companions, Services, Family activity, Payments/Revenue summary, Reviews/Cancellations.
 */
export function ReportsPage() {
  const t = useTranslations('agency.reports');
  const nav = useTranslations('nav');
  const payT = useTranslations('agency.payments');
  const user = useSessionStore((s) => s.user);
  const agencyName = user?.agency?.name ?? '';

  const [type, setType] = React.useState<AgencyReportType>('bookings');
  const today = etDateOf();
  const [from, setFrom] = React.useState(addDays(today, -(DEFAULT_DAYS - 1)));
  const [to, setTo] = React.useState(today);
  const [exporting, setExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState(false);

  const invalid = Boolean(from && to && to < from);
  const range = React.useMemo(
    () => (invalid ? null : { from: from ? etDateToUtcIso(from) : undefined, to: to ? etDateToUtcIso(addDays(to, 1)) : undefined }),
    [from, to, invalid],
  );

  useBreadcrumb([
    { label: nav('reports'), href: routes.agencyReports },
    { label: t('breadcrumb', { type: t(`type.${type}`) }) },
  ]);

  async function exportCsv() {
    if (!range) return;
    setExporting(true);
    setExportError(false);
    try {
      const { blob, filename } = await agencyRepository.reportCsv(type, range);
      downloadBlob(blob, filename);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="flex flex-col gap-lg" aria-labelledby="reports-title">
      <PageHeader
        titleId="reports-title"
        title={t('title')}
        subtitle={agencyName ? `${t('intro')} · ${agencyName}` : t('intro')}
        actions={
          range ? (
            <Button variant="secondary" onClick={exportCsv} isLoading={exporting}>
              {!exporting && <Download aria-hidden className="h-4 w-4" />}
              {t('exportCsv')}
            </Button>
          ) : null
        }
      />

      <UnderlineTabs
        label={t('types')}
        value={type}
        onChange={(id) => setType(id as AgencyReportType)}
        items={AGENCY_REPORT_TYPE_VALUES.map((v) => ({ id: v, label: t(`type.${v}`) }))}
      />

      {/* Compact ET date range controls */}
      <div className="flex flex-wrap items-end gap-base">
        <Field id="report-from" label={t('from')}>
          {(c) => <Input type="date" value={from} max={to || undefined} {...c} onChange={(e) => setFrom(e.target.value)} invalid={invalid} />}
        </Field>
        <Field id="report-to" label={t('to')} error={invalid ? t('rangeInvalid') : undefined}>
          {(c) => <Input type="date" value={to} min={from || undefined} {...c} onChange={(e) => setTo(e.target.value)} invalid={invalid} />}
        </Field>
      </div>

      {exportError && (
        <p role="alert" className="text-body-s-13 text-status-danger-fg">
          {t('exportFailed')}
        </p>
      )}

      {/* Tab panel for UnderlineTabs' aria-controls (BUG-164); same gap as the section, so the layout is unchanged. */}
      <div role="tabpanel" id={`panel-${type}`} aria-labelledby={`tab-${type}`} className="flex flex-col gap-lg">
        {range && <ReportContent type={type} range={range} stripeTitle={payT('stripeMarketplaceBadge')} stripeBody={payT('intro')} />}
      </div>
    </section>
  );
}

function ReportContent({
  type,
  range,
  stripeTitle,
  stripeBody,
}: {
  type: AgencyReportType;
  range: { from?: string; to?: string };
  stripeTitle: string;
  stripeBody: string;
}) {
  const t = useTranslations('agency.reports');
  const status = useTranslations('status');
  const report = useAgencyReport(type, range);
  // keepPreviousData keeps the last report while the next one loads; after a tab switch that is another
  // report type with other columns (BUG-161), so show the loading state until the selected type arrives.
  const stale = report.data !== undefined && report.data.type !== type;
  const families = useAgencyReport('bookings', range, type === 'families');

  if (report.isPending || stale) {
    return (
      <div aria-busy className="flex flex-col gap-base">
        <p className="sr-only" role="status">
          {t('loading')}
        </p>
        <div className="grid grid-cols-1 gap-base sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (report.isError) return <ErrorState error={report.error} onRetry={() => void report.refetch()} />;

  const data = report.data!;
  if (data.rows.length === 0) {
    return (
      <SectionCard>
        <EmptyState icon={BarChart3} title={t('emptyTitle')} body={t('emptyBody')} />
      </SectionCard>
    );
  }

  return (
    <div className="flex flex-col gap-lg">
      {type === 'bookings' && <BookingsVisuals rows={data.rows} end={data.to} status={status} />}
      {type === 'services' && <ServicesVisuals rows={data.rows} />}
      {type === 'families' && (
        <FamiliesVisuals rows={data.rows} bookings={families.data?.type === 'bookings' ? families.data.rows : null} end={data.to} />
      )}
      {type === 'payments' && <PaymentsVisuals rows={data.rows} end={data.to} stripeTitle={stripeTitle} stripeBody={stripeBody} />}
      {type === 'reviews' && <ReviewsVisuals rows={data.rows} />}
      <ReportTable type={type} data={data} fetching={report.isFetching} />
    </div>
  );
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Real weekly totals for the charts (BUG-161; they used to be fixed fractions of the period total): seven 7-day
 * windows ending at the report's `to`, oldest first. `value` gives a row's amount (1 = count it).
 */
export function weeklyTotals(rows: Report['rows'], dateKey: string, end: string, value: (row: Report['rows'][number]) => number = () => 1): number[] {
  const endMs = Date.parse(end) || Date.now();
  const weeks = [0, 0, 0, 0, 0, 0, 0];
  for (const row of rows) {
    const at = Date.parse(String(row[dateKey] ?? ''));
    if (Number.isNaN(at) || at > endMs) continue;
    const back = Math.floor((endMs - at) / WEEK_MS);
    if (back < 7) weeks[6 - back]! += value(row);
  }
  return weeks;
}

const WEEK_LABELS = ['W-6', 'W-5', 'W-4', 'W-3', 'W-2', 'W-1'] as const;
function weekBars(values: number[], thisWeek: string, highlight = false) {
  return values.map((value, i) => (i < 6 ? { label: WEEK_LABELS[i]!, value } : { label: thisWeek, value, ...(highlight ? { highlight: true } : {}) }));
}

/** G-69 Bookings KPIs + weekly bar chart + status donut chart. */
function BookingsVisuals({ rows, end, status }: { rows: Report['rows']; end: string; status: ReturnType<typeof useTranslations<'status'>> }) {
  const t = useTranslations('agency.reports');
  const total = rows.length;
  const completed = rows.filter((r) => r.status === 'completed').length;
  const confirmed = rows.filter((r) => r.status === 'confirmed').length;
  const assigned = rows.filter((r) => r.status === 'assigned').length;
  const pending = rows.filter((r) => r.status === 'pending').length;
  const cancelled = rows.filter((r) => r.status === 'cancelled' || r.status === 'declined' || r.status === 'expired').length;
  const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

  const bars = weekBars(weeklyTotals(rows, 'starts_at', end), t('thisWeek'), true);

  const donut = [
    { key: 'confirmed', label: status('BookingStatus.confirmed'), value: confirmed, strokeClass: 'stroke-status-info-fg', dotClass: 'bg-status-info-fg' },
    { key: 'assigned', label: status('BookingStatus.assigned'), value: assigned, strokeClass: 'stroke-action-primary', dotClass: 'bg-action-primary' },
    { key: 'completed', label: status('BookingStatus.completed'), value: completed, strokeClass: 'stroke-status-success-fg', dotClass: 'bg-status-success-fg' },
    { key: 'pending', label: status('BookingStatus.pending'), value: pending, strokeClass: 'stroke-status-warning-fg', dotClass: 'bg-status-warning-fg' },
    { key: 'cancelled', label: status('BookingStatus.cancelled'), value: cancelled, strokeClass: 'stroke-neutral-400', dotClass: 'bg-neutral-400' },
  ];

  return (
    <>
      <div className="grid grid-cols-1 gap-base sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('kpiTotalBookings')} value={total} hint={t('kpiInPeriod')} icon={Calendar} />
        <StatCard label={t('kpiCompletionRate')} value={`${completionRate}%`} hint={t('kpiCompletedHint')} icon={Calendar} />
        <StatCard label={t('kpiConfirmed')} value={confirmed + assigned} hint={t('kpiConfirmedHint')} icon={Calendar} />
        <StatCard label={t('kpiCancelled')} value={cancelled} hint={t('kpiInPeriod')} icon={Calendar} />
      </div>
      <div className="grid grid-cols-1 gap-lg lg:grid-cols-2">
        <SectionCard title={t('chartBookingsWeek')} subtitle={t('last7Weeks')}>
          <BarChart data={bars} label={t('chartBookingsWeek')} />
        </SectionCard>
        <SectionCard title={t('chartBookingsStatus')} subtitle={t('kpiInPeriod')}>
          <DonutChart data={donut} label={t('chartBookingsStatus')} emptyLabel={t('emptyTitle')} />
        </SectionCard>
      </div>
    </>
  );
}

/** G-71 Services horizontal bar breakdown. */
function ServicesVisuals({ rows }: { rows: Report['rows'] }) {
  const t = useTranslations('agency.reports');
  const max = Math.max(1, ...rows.map((r) => Number(r.bookings ?? 0)));
  return (
    <SectionCard title={t('bookingsByService')}>
      <ul className="flex flex-col gap-base">
        {rows.slice(0, 6).map((r, i) => {
          const name = String(r.service ?? r.name ?? `Service ${i + 1}`);
          const count = Number(r.bookings ?? 0);
          const pct = Math.max(8, Math.round((count / max) * 100));
          return (
            <li key={name} className="grid grid-cols-[12rem_1fr_3rem] items-center gap-base">
              <span className="truncate text-body-s-13 font-medium text-primary">{name}</span>
              <div className="h-2.5 overflow-hidden rounded-full bg-subtle">
                <div className="h-full rounded-full bg-action-primary" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-right text-body-s-13 font-semibold tabular-nums text-primary">{count}</span>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

/** G-72 Family activity KPIs + weekly trend line + ISO-A note. */
function FamiliesVisuals({ rows, bookings, end }: { rows: Report['rows']; bookings: Report['rows'] | null; end: string }) {
  const t = useTranslations('agency.reports');
  const totalFamilies = rows.length;
  const totalBookings = rows.reduce((sum, r) => sum + Number(r.bookings ?? 0), 0);
  const repeat = rows.filter((r) => Number(r.bookings ?? 0) >= 2).length;
  const repeatRate = totalFamilies > 0 ? Math.round((repeat / totalFamilies) * 100) : 0;
  const avg = totalFamilies > 0 ? (totalBookings / totalFamilies).toFixed(1) : '0.0';
  // "New families per week": each family counts once, in the week of its first booking in the period (the
  // families report has no first-visit date, so this reads the bookings report for the same dates).
  const firstBookings = React.useMemo(() => {
    const first = new Map<string, Report['rows'][number]>();
    for (const b of bookings ?? []) {
      const seen = first.get(String(b.family));
      if (!seen || String(b.starts_at) < String(seen.starts_at)) first.set(String(b.family), b);
    }
    return [...first.values()];
  }, [bookings]);
  const line = weekBars(weeklyTotals(firstBookings, 'starts_at', end), t('thisWeek'));

  return (
    <>
      <div className="grid grid-cols-1 gap-base sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('kpiActiveFamilies')} value={totalFamilies} hint={t('kpiInPeriod')} icon={Calendar} />
        <StatCard label={t('kpiTotalBookings')} value={totalBookings} hint={t('kpiInPeriod')} icon={Calendar} />
        <StatCard label={t('kpiRepeatRate')} value={`${repeatRate}%`} hint={t('kpiRepeatHint')} icon={Calendar} />
        <StatCard label={t('kpiAvgBookings')} value={avg} hint={t('kpiWithAgency')} icon={Calendar} />
      </div>
      <SectionCard title={t('chartFamiliesWeek')} subtitle={t('last7Weeks')}>
        <LineChart data={line} label={t('chartFamiliesWeek')} />
      </SectionCard>
      <p className="text-caption-12 text-secondary">{t('familyPrivacyNote')}</p>
    </>
  );
}

/** G-73 Revenue summary banner + 3 KPIs + weekly bar chart. */
function PaymentsVisuals({ rows, end, stripeTitle, stripeBody }: { rows: Report['rows']; end: string; stripeTitle: string; stripeBody: string }) {
  const t = useTranslations('agency.reports');
  const totalCents = rows.reduce((s, r) => s + Number(r.amount ?? 0), 0);
  const refundedCents = rows.reduce((s, r) => s + Number(r.refunded ?? 0), 0);
  const avgCents = rows.length > 0 ? Math.round(totalCents / rows.length) : 0;
  const bars = weekBars(weeklyTotals(rows, 'paid_at', end, (r) => Number(r.amount ?? 0)), t('thisWeek'), true);

  return (
    <>
      <div className="flex items-start gap-sm rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-base py-md text-amber-900">
        <AlertTriangle aria-hidden className="mt-2xs h-4 w-4 shrink-0 text-amber-600" />
        <div className="flex flex-col gap-2xs">
          <p className="text-body-m-14 font-medium text-amber-900">{stripeTitle}</p>
          <p className="text-body-s-13 text-amber-800/90">{stripeBody}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-base sm:grid-cols-3">
        <StatCard label={t('kpiRecordedValue')} value={formatMoney(totalCents)} hint={t('kpiInPeriod')} icon={Calendar} />
        <StatCard label={t('kpiRefundsRecorded')} value={formatMoney(refundedCents)} hint={t('kpiInPeriod')} icon={Calendar} />
        <StatCard label={t('kpiAvgBookingValue')} value={formatMoney(avgCents)} hint={t('kpiAllServices')} icon={Calendar} />
      </div>
      <SectionCard title={t('chartValueWeek')} subtitle={t('chartValueSub')}>
        <BarChart data={bars} label={t('chartValueWeek')} format={formatMoney} />
      </SectionCard>
    </>
  );
}

/** G-74 Reviews/Cancellations summary KPIs. */
function ReviewsVisuals({ rows }: { rows: Report['rows'] }) {
  const t = useTranslations('agency.reports');
  const count = rows.length;
  const avg = count > 0 ? (rows.reduce((s, r) => s + Number(r.agency_rating ?? 0), 0) / count).toFixed(1) : '—';
  const fiveStars = rows.filter((r) => Number(r.agency_rating ?? 0) >= 5).length;

  return (
    <div className="grid grid-cols-1 gap-base sm:grid-cols-3">
      <StatCard label={t('kpiReviewsCount')} value={count} hint={t('kpiInPeriod')} icon={Calendar} />
      <StatCard label={t('kpiAvgRating')} value={avg} hint={t('kpiOutOf5')} icon={Calendar} />
      <StatCard label={t('kpiFiveStar')} value={fiveStars} hint={t('kpiInPeriod')} icon={Calendar} />
    </div>
  );
}

/** ADR-018: agencies are paid directly, so the platform release column is not shown. */
const HIDDEN_COLUMNS = new Set(['release_status']);

function ReportTable({ type, data: raw, fetching }: { type: AgencyReportType; data: Report; fetching: boolean }) {
  const t = useTranslations('agency.reports');
  const data = { ...raw, columns: raw.columns.filter((c) => !HIDDEN_COLUMNS.has(c.key)) };
  return (
    <SectionCard className="p-0 overflow-hidden">
      <div
        role="region"
        aria-labelledby="report-caption"
        tabIndex={0}
        className={cn('overflow-x-auto', focusRing)}
        aria-busy={fetching || undefined}
      >
        <table className="w-full min-w-[640px] border-collapse text-left">
          <caption id="report-caption" className="sr-only">
            {t('caption', { type: t(`type.${type}`) })}
          </caption>
          <thead className="border-b bg-subtle/40 text-caption-12 font-medium uppercase tracking-wide text-secondary">
            <tr>
              {data.columns.map((c) => (
                <th key={c.key} scope="col" className={numeric(c.kind) ? 'px-base py-md text-right' : 'px-base py-md'}>
                  {t(`col.${c.key}` as 'col.reference')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.rows.map((row, i) => (
              <tr key={i} className="hover:bg-subtle/30">
                {data.columns.map((c, colIdx) => (
                  <td key={c.key} className={numeric(c.kind) ? 'px-base py-md text-right text-body-s-13 tabular-nums' : 'px-base py-md text-body-s-13'}>
                    {type === 'companions' && colIdx === 0 && typeof row[c.key] === 'string' ? (
                      <div className="flex items-center gap-sm">
                        <PersonAvatar name={String(row[c.key])} url={null} className="h-8 w-8 shrink-0" />
                        <span className="font-medium text-primary">{String(row[c.key])}</span>
                      </div>
                    ) : (
                      <Cell type={type} column={c} value={row[c.key]} />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t bg-subtle/40 text-body-s-13 font-semibold">
            <tr>
              {data.columns.map((c, i) => (
                <td key={c.key} className={numeric(c.kind) ? 'px-base py-md text-right tabular-nums' : 'px-base py-md'}>
                  {i === 0 ? (
                    <span>
                      {t('totals')}
                      {data.totals[c.key] !== undefined ? ` · ${String(data.totals[c.key])}` : ''}
                    </span>
                  ) : data.totals[c.key] !== undefined && data.totals[c.key] !== null ? (
                    <Cell type={type} column={c} value={data.totals[c.key]} />
                  ) : null}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </SectionCard>
  );
}

const numeric = (kind: Report['columns'][number]['kind']) => kind === 'integer' || kind === 'money_cents' || kind === 'percent' || kind === 'rating';

function Cell({ type, column, value }: { type: AgencyReportType; column: Report['columns'][number]; value: unknown }) {
  const locale = useLocale() as AppLocale;
  if (value === null || value === undefined || value === '') return <>—</>;
  const chip = ENUM_COLUMNS[type]?.[column.key];
  if (chip) return <StatusChip enumName={chip} value={String(value)} />;
  switch (column.kind) {
    case 'money_cents':
      return <>{formatMoney(Number(value))}</>;
    case 'datetime':
      return <span className="whitespace-nowrap">{formatDateTimeET(String(value), locale)}</span>;
    case 'date':
      return <span className="whitespace-nowrap">{formatDateET(String(value), locale)}</span>;
    case 'percent':
      return <>{`${Number(value)}%`}</>;
    case 'rating':
      return <>{Number(value).toFixed(1)}</>;
    default:
      return <>{String(value)}</>;
  }
}
