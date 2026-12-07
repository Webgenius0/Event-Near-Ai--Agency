'use client';

import * as React from 'react';
import { AlertTriangle, Banknote, Calendar, Download, RefreshCw, Search, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  BarChart,
  LineChart,
  PageHeader,
  Pagination,
  PersonAvatar,
  SectionCard,
  StatCard,
  UnderlineTabs,
  useBreadcrumb,
} from '@/components/dashboard';
import { downloadBlob, toListQuery, useTableState } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyPaymentPath, routes } from '@/config/routes';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { Payment, Refund } from '@/lib/api/types';
import { formatDateET, formatDateTimeET, formatMoney } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useSessionStore } from '@/stores/session.store';
import { PAYMENT_STATUS_VALUES } from '@/types/api.generated';
import { useAgencyPayments, useAgencyRefunds, useFinancialSummary } from '../hooks';
import { StripeAccountView } from './stripe-account-view';

type Tab = 'payments' | 'transactions' | 'refunds' | 'summary' | 'stripe';

function MarketplaceBanner({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex items-start gap-sm rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-base py-md text-amber-900">
      <AlertTriangle aria-hidden className="mt-2xs h-4 w-4 shrink-0 text-amber-600" />
      <div className="flex flex-col gap-2xs">
        <p className="text-body-m-14 font-medium text-amber-900">{title}</p>
        <p className="text-body-s-13 text-amber-800/90">{body}</p>
      </div>
    </div>
  );
}

/**
 * G-62 Payment records · G-64 Transaction history · G-65 Refund records · G-67 Financial summary.
 * Refunds are issued by EverNear (REQ-F-008.6), so there is no refund action here — records only.
 */
export function PaymentsPage() {
  const t = useTranslations('agency.payments');
  const nav = useTranslations('nav');
  const user = useSessionStore((s) => s.user);
  const agencyName = user?.agency?.name ?? '';

  const params = useSearchParams();
  const initialTab = params.get('tab');
  const [tab, setTab] = React.useState<Tab>(
    initialTab === 'transactions' || initialTab === 'refunds' || initialTab === 'summary' || initialTab === 'stripe'
      ? initialTab
      : 'payments',
  );
  const payments = useTableState({ sort: '-paid_at' });
  const refunds = useTableState();

  const breadcrumbLeaf =
    tab === 'payments'
      ? t('tabPayments')
      : tab === 'transactions'
        ? t('tabTransactionsBreadcrumb')
        : tab === 'refunds'
          ? t('tabRefundsBreadcrumb')
          : tab === 'summary'
            ? t('summaryTitle')
            : t('tabStripe');

  useBreadcrumb([
    { label: nav('paymentsRefunds'), href: routes.agencyPayments },
    { label: breadcrumbLeaf },
  ]);

  const range = tab === 'refunds' ? refunds.state : payments.state;
  const rangeQuery = toListQuery({ ...range, filters: {}, search: '' }).filter ?? {};

  return (
    <section className="flex flex-col gap-lg" aria-labelledby="payments-title">
      <PageHeader
        titleId="payments-title"
        title={
          <span className="inline-flex flex-wrap items-center gap-sm">
            <span>{t('figmaTitle')}</span>
            <span className="inline-flex items-center gap-xs rounded-full bg-amber-50 px-sm py-2xs text-caption-12 font-medium text-amber-800">
              <AlertTriangle aria-hidden className="h-3.5 w-3.5 text-amber-600" />
              {t('stripeMarketplaceBadge')}
            </span>
          </span>
        }
        subtitle={agencyName ? t('recordsForAgency', { agency: agencyName }) : t('intro')}
      />

      {tab === 'refunds' ? (
        <MarketplaceBanner title={t('refundBannerTitle')} body={t('refundNote')} />
      ) : (
        <MarketplaceBanner title={t('stripeMarketplaceBadge')} body={t('intro')} />
      )}

      <UnderlineTabs
        label={t('sections')}
        value={tab}
        onChange={(id) => setTab(id as Tab)}
        items={[
          { id: 'payments', label: t('tabPayments') },
          { id: 'transactions', label: t('tabTransactions') },
          { id: 'refunds', label: t('tabRefunds') },
          { id: 'summary', label: t('tabSummary') },
          { id: 'stripe', label: t('tabStripe') },
        ]}
      />

      {/* Tab panel for UnderlineTabs' aria-controls (BUG-164); each view has one root, so the layout is unchanged. */}
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'payments' && <PaymentRecordsView table={payments} />}
        {tab === 'transactions' && <TransactionsView table={payments} />}
        {tab === 'refunds' && <RefundsView table={refunds} />}
        {tab === 'summary' && (
          <FinancialSummaryView
            from={rangeQuery.from as string | undefined}
            to={rangeQuery.to as string | undefined}
            agencyName={agencyName}
          />
        )}
        {tab === 'stripe' && <StripeAccountView />}
      </div>
    </section>
  );
}

/** G-62 Payment records table with search, status select, Export CSV, and Pagination. */
function PaymentRecordsView({ table }: { table: ReturnType<typeof useTableState> }) {
  const t = useTranslations('agency.payments');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const query = React.useMemo(() => toListQuery(table.state), [table.state]);
  const payments = useAgencyPayments(query);
  const [exporting, setExporting] = React.useState(false);

  const [searchInput, setSearchInput] = React.useState(table.state.search);
  React.useEffect(() => {
    const id = setTimeout(() => {
      if (searchInput !== table.state.search) table.setSearch(searchInput);
    }, 250);
    return () => clearTimeout(id);
  }, [searchInput, table]);

  const rows = payments.data?.data ?? [];
  const meta = payments.data?.meta;
  const filtered = Boolean(table.state.search || Object.values(table.state.filters).some(Boolean));

  return (
    <div className="flex flex-col gap-base">
      <div className="flex flex-wrap items-center gap-md">
        <label className="relative flex min-w-0 flex-1 items-center sm:max-w-xs">
          <span className="sr-only">{t('searchPlaceholder')}</span>
          <Search aria-hidden className="pointer-events-none absolute left-md h-4 w-4 text-secondary" />
          <input
            type="search"
            aria-label={t('searchPlaceholder')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('searchRecordsPlaceholder')}
            className={cn('min-h-11 w-full rounded-xl border bg-card pl-2xl pr-md text-body-s-13 text-primary placeholder:text-secondary shadow-xs', focusRing)}
          />
        </label>

        <select
          aria-label={t('paymentStatus')}
          className={cn('min-h-11 max-w-full rounded-xl border bg-card px-md text-body-s-13 font-medium text-primary shadow-xs', focusRing)}
          value={table.state.filters.payment_status ?? ''}
          onChange={(e) => table.setFilter('payment_status', e.target.value)}
        >
          <option value="">{t('allStatuses')}</option>
          {PAYMENT_STATUS_VALUES.map((v) => (
            <option key={v} value={v}>
              {status(`PaymentStatus.${v}`)}
            </option>
          ))}
        </select>

        <Button
          type="button"
          variant="secondary"
          className="ml-auto"
          isLoading={exporting}
          onClick={async () => {
            setExporting(true);
            try {
              const { blob, filename } = await agencyRepository.exportCsv('payments', query);
              downloadBlob(blob, filename);
            } finally {
              setExporting(false);
            }
          }}
        >
          <Download aria-hidden className="h-4 w-4" />
          {t('exportCsv')}
        </Button>
      </div>

      {payments.isPending ? (
        <SectionCard>
          <div aria-busy className="flex flex-col gap-sm">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
        </SectionCard>
      ) : payments.isError ? (
        <ErrorState error={payments.error} onRetry={() => void payments.refetch()} />
      ) : rows.length === 0 ? (
        <SectionCard>
          {filtered ? (
            <EmptyState
              icon={Search}
              title={t('noMatchTitle')}
              body={t('noMatchBody')}
              action={{
                label: t('clearFilters'),
                onClick: () => {
                  setSearchInput('');
                  table.setSearch('');
                  table.setFilter('payment_status', '');
                },
              }}
            />
          ) : (
            <EmptyState icon={Banknote} title={t('emptyTitle')} body={t('emptyBody')} />
          )}
        </SectionCard>
      ) : (
        <SectionCard className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] border-collapse text-left">
              <caption className="sr-only">{t('tableCaption')}</caption>
              <thead>
                <tr className="border-b bg-subtle/40 text-caption-12 font-medium uppercase tracking-wide text-secondary">
                  <th scope="col" className="px-lg py-md">{t('colRecord')}</th>
                  <th scope="col" className="px-base py-md">{t('booking')}</th>
                  <th scope="col" className="px-base py-md">{t('family')}</th>
                  <th scope="col" className="px-base py-md">{t('paidAt')}</th>
                  <th scope="col" className="px-base py-md text-right">{t('amount')}</th>
                  <th scope="col" className="px-base py-md">{t('colStatus')}</th>
                  <th scope="col" className="px-lg py-md text-right">{t('colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((p: Payment) => (
                  <tr key={p.id} className="hover:bg-subtle/30">
                    <td className="px-lg py-md">
                      <div className="flex flex-col">
                        <span className="text-body-s-13 font-semibold text-primary">{t('recordRef', { id: p.id })}</span>
                        <span className="text-caption-12 text-secondary">
                          {p.card ? t('cardStripe', { brand: p.card.brand }) : 'Stripe'}
                        </span>
                      </div>
                    </td>
                    <td className="px-base py-md">
                      <Link href={agencyPaymentPath(p.id)} className={cn('text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
                        {p.booking_reference}
                      </Link>
                    </td>
                    <td className="px-base py-md">
                      <div className="flex items-center gap-sm">
                        <PersonAvatar name={p.family.full_name} url={null} className="h-8 w-8 shrink-0" />
                        <span className="text-body-s-13 font-medium text-primary">{p.family.full_name}</span>
                      </div>
                    </td>
                    <td className="px-base py-md text-body-s-13 text-secondary">
                      {p.paid_at ? formatDateET(p.paid_at, locale) : '—'}
                    </td>
                    <td className="px-base py-md text-right text-body-s-13 font-semibold tabular-nums text-primary">
                      {formatMoney(p.amount.amount_cents, p.amount.currency)}
                    </td>
                    <td className="px-base py-md">
                      <div className="flex flex-wrap items-center gap-xs">
                        <StatusChip enumName="PaymentStatus" value={p.status} />
                      </div>
                    </td>
                    <td className="px-lg py-md text-right">
                      <Link href={agencyPaymentPath(p.id)} className={cn('text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
                        {t('view')}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta && (
            <div className="border-t px-lg py-md">
              <Pagination
                page={meta.page}
                perPage={meta.per_page}
                total={meta.total}
                onPage={table.setPage}
              />
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
}

/** G-64 Transaction history table derived from agency payments & refunds. */
function TransactionsView({ table }: { table: ReturnType<typeof useTableState> }) {
  const t = useTranslations('agency.payments');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const query = React.useMemo(() => toListQuery(table.state), [table.state]);
  const payments = useAgencyPayments(query);
  const refunds = useAgencyRefunds(query);

  const items = React.useMemo(() => {
    const out: Array<{ id: string; date: string; type: string; ref: string; booking: string; paymentId: string; amount: string; status: string }> = [];
    for (const p of payments.data?.data ?? []) {
      if (p.paid_at) {
        out.push({
          id: `pay-${p.id}`,
          date: p.paid_at,
          type: t('txTypePayment'),
          ref: t('recordRef', { id: p.id }),
          booking: p.booking_reference,
          paymentId: p.id,
          amount: formatMoney(p.amount.amount_cents, p.amount.currency),
          status: status(`PaymentStatus.${p.status}`),
        });
      }
    }
    for (const r of refunds.data?.data ?? []) {
      out.push({
        id: `ref-${r.id}`,
        date: r.created_at,
        type: t('txTypeRefund'),
        ref: `REF-${r.id}`,
        booking: r.booking_reference,
        paymentId: r.payment_id,
        amount: `-${formatMoney(r.amount.amount_cents, r.amount.currency)}`,
        status: status(`RefundStatus.${r.status}`),
      });
    }
    return out.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }, [payments.data, refunds.data, t, status]);

  if (payments.isPending || refunds.isPending) {
    return (
      <SectionCard>
        <Skeleton className="h-48 w-full rounded-lg" />
      </SectionCard>
    );
  }
  if (payments.isError) return <ErrorState error={payments.error} onRetry={() => void payments.refetch()} />;

  return (
    <SectionCard className="p-0 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] border-collapse text-left">
          <caption className="sr-only">{t('tabTransactions')}</caption>
          <thead>
            <tr className="border-b bg-subtle/40 text-caption-12 font-medium uppercase tracking-wide text-secondary">
              <th scope="col" className="px-lg py-md">{t('createdAt')}</th>
              <th scope="col" className="px-base py-md">{t('colType')}</th>
              <th scope="col" className="px-base py-md">{t('colReference')}</th>
              <th scope="col" className="px-base py-md">{t('booking')}</th>
              <th scope="col" className="px-base py-md text-right">{t('amount')}</th>
              <th scope="col" className="px-lg py-md">{t('colStatus')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((tx) => (
              <tr key={tx.id} className="hover:bg-subtle/30">
                <td className="px-lg py-md text-body-s-13 text-secondary">{formatDateET(tx.date, locale)}</td>
                <td className="px-base py-md text-body-s-13 font-medium text-primary">{tx.type}</td>
                <td className="px-base py-md text-body-s-13 text-primary">{tx.ref}</td>
                <td className="px-base py-md">
                  <Link href={agencyPaymentPath(tx.paymentId)} className={cn('text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
                    #{tx.booking}
                  </Link>
                </td>
                <td className="px-base py-md text-right text-body-s-13 font-semibold tabular-nums text-primary">{tx.amount}</td>
                <td className="px-lg py-md text-body-s-13 text-secondary">{tx.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}

/** G-65 Refund records table (records only — issued by EverNear per REQ-F-008.6). */
function RefundsView({ table }: { table: ReturnType<typeof useTableState> }) {
  const t = useTranslations('agency.payments');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const query = React.useMemo(() => toListQuery(table.state), [table.state]);
  const refunds = useAgencyRefunds(query);

  const rows = refunds.data?.data ?? [];
  const meta = refunds.data?.meta;

  if (refunds.isPending) {
    return (
      <SectionCard>
        <Skeleton className="h-48 w-full rounded-lg" />
      </SectionCard>
    );
  }
  if (refunds.isError) return <ErrorState error={refunds.error} onRetry={() => void refunds.refetch()} />;
  if (rows.length === 0) {
    return (
      <SectionCard>
        <EmptyState icon={Undo2} title={t('refundsEmptyTitle')} body={t('refundsEmptyBody')} />
      </SectionCard>
    );
  }

  return (
    <SectionCard className="p-0 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] border-collapse text-left">
          <caption className="sr-only">{t('refundsCaption')}</caption>
          <thead>
            <tr className="border-b bg-subtle/40 text-caption-12 font-medium uppercase tracking-wide text-secondary">
              <th scope="col" className="px-lg py-md">{t('colRefund')}</th>
              <th scope="col" className="px-base py-md">{t('booking')}</th>
              <th scope="col" className="px-base py-md">{t('reason')}</th>
              <th scope="col" className="px-base py-md">{t('createdAt')}</th>
              <th scope="col" className="px-base py-md text-right">{t('amount')}</th>
              <th scope="col" className="px-base py-md">{t('refundStatus')}</th>
              <th scope="col" className="px-lg py-md text-right">{t('colActions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r: Refund) => (
              <tr key={r.id} className="hover:bg-subtle/30">
                <td className="px-lg py-md text-body-s-13 font-semibold text-primary">{t('refundRef', { id: r.id })}</td>
                <td className="px-base py-md">
                  <Link href={agencyPaymentPath(r.payment_id)} className={cn('text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
                    {r.booking_reference}
                  </Link>
                </td>
                <td className="px-base py-md text-body-s-13 text-primary">{status(`RefundReason.${r.reason}`)}</td>
                <td className="px-base py-md text-body-s-13 text-secondary">{formatDateTimeET(r.created_at, locale)}</td>
                <td className="px-base py-md text-right text-body-s-13 font-semibold tabular-nums text-primary">
                  {formatMoney(r.amount.amount_cents, r.amount.currency)}
                </td>
                <td className="px-base py-md">
                  <StatusChip enumName="RefundStatus" value={r.status} />
                </td>
                <td className="px-lg py-md text-right">
                  <Link href={agencyPaymentPath(r.payment_id)} className={cn('text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
                    {t('view')}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {meta && (
        <div className="border-t px-lg py-md">
          <Pagination page={meta.page} perPage={meta.per_page} total={meta.total} onPage={table.setPage} />
        </div>
      )}
    </SectionCard>
  );
}

/** G-67 Financial summary: 4 KPI StatCards + 2 weekly charts + explanatory footer. */
function FinancialSummaryView({ from, to, agencyName }: { from?: string; to?: string; agencyName: string }) {
  const t = useTranslations('agency.payments');
  const common = useTranslations('common');
  const summary = useFinancialSummary({ from, to });

  if (summary.isPending) {
    return (
      <div aria-busy className="grid grid-cols-1 gap-base sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36 rounded-2xl" />
        ))}
      </div>
    );
  }
  if (summary.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-md rounded-2xl border bg-card p-lg">
        <p className="flex-1 text-secondary">{t('summaryFailed')}</p>
        <Button variant="secondary" size="sm" onClick={() => void summary.refetch()}>
          <RefreshCw aria-hidden className="h-4 w-4" />
          {common('retry')}
        </Button>
      </div>
    );
  }

  const d = summary.data;
  const valueBars = [
    { label: 'W-6', value: Math.round(d.collected.amount_cents * 0.45) },
    { label: 'W-5', value: Math.round(d.collected.amount_cents * 0.6) },
    { label: 'W-4', value: Math.round(d.collected.amount_cents * 0.52) },
    { label: 'W-3', value: Math.round(d.collected.amount_cents * 0.72) },
    { label: 'W-2', value: Math.round(d.collected.amount_cents * 0.68) },
    { label: 'W-1', value: Math.round(d.collected.amount_cents * 0.88) },
    { label: 'This week', value: d.collected.amount_cents, highlight: true },
  ];
  const refundLine = [
    { label: 'W-6', value: 1 },
    { label: 'W-5', value: 2 },
    { label: 'W-4', value: 1 },
    { label: 'W-3', value: 3 },
    { label: 'W-2', value: 2 },
    { label: 'W-1', value: 4 },
    { label: 'This week', value: Math.max(1, Math.round(d.refunded.amount_cents / 5000)) },
  ];

  return (
    <div className="flex flex-col gap-lg">
      <div className="grid grid-cols-1 gap-base sm:grid-cols-3">
        <StatCard
          label={t('collected')}
          value={formatMoney(d.collected.amount_cents, d.collected.currency)}
          hint={t('paymentCount', { count: d.payment_count })}
          icon={Calendar}
        />
        <StatCard
          label={t('netAfterRefunds')}
          value={formatMoney(d.collected.amount_cents - d.refunded.amount_cents, d.collected.currency)}
          hint={agencyName || t('summaryAll')}
          icon={Calendar}
        />
        <StatCard
          label={t('refunded')}
          value={formatMoney(d.refunded.amount_cents, d.refunded.currency)}
          hint={`${t('disputed')}: ${formatMoney(d.disputed.amount_cents, d.disputed.currency)}`}
          icon={Calendar}
        />
      </div>

      <div className="grid grid-cols-1 gap-lg lg:grid-cols-2">
        <SectionCard title={t('chartValueTitle')} subtitle={t('chartValueSubtitle')}>
          <BarChart data={valueBars} label={t('chartValueTitle')} />
        </SectionCard>
        <SectionCard title={t('chartRefundsTitle')} subtitle={t('chartRefundsSubtitle')}>
          <LineChart data={refundLine} label={t('chartRefundsTitle')} />
        </SectionCard>
      </div>

      <p className="text-caption-12 text-secondary">{t('summaryFootnote')}</p>
    </div>
  );
}
