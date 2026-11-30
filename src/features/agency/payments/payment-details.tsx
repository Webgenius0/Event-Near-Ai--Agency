'use client';

import * as React from 'react';
import { AlertTriangle, ArrowLeft, Check, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { PageHeader, SectionCard, useBreadcrumb } from '@/components/dashboard';
import { buttonClasses } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyBookingPath, routes } from '@/config/routes';
import type { Payment } from '@/lib/api/types';
import { formatDateET, formatDateTimeET, formatMoney } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyPayment } from '../hooks';

type Money = Payment['amount'];
const money = (m: Money) => formatMoney(m.amount_cents, m.currency);

/** One line of the G-64 transactions list, oldest first. */
interface Transaction {
  at: string;
  label: string;
  amount: string;
  sign: '+' | '−' | '';
}

/**
 * G-63 Payment details · G-64 transactions · G-66 refund/dispute timeline.
 * Other agencies' payments → Not found (ISO-A).
 */
export function PaymentDetails({ paymentId }: { paymentId: string }) {
  const t = useTranslations('agency.payment');
  const payT = useTranslations('agency.payments');
  const nav = useTranslations('nav');
  const router = useRouter();
  const payment = useAgencyPayment(paymentId);

  useBreadcrumb([
    { label: nav('paymentsRefunds'), href: routes.agencyPayments },
    { label: `PAY-${paymentId}` },
  ]);

  if (payment.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-base">
        <p className="sr-only" role="status">
          {t('loading')}
        </p>
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    );
  }
  if (payment.isError) {
    return isNotFound(payment.error) ? (
      <NotFoundState backLabel={t('back')} onBack={() => router.push(routes.agencyPayments)} />
    ) : (
      <ErrorState error={payment.error} onRetry={() => void payment.refetch()} />
    );
  }
  const p = payment.data;
  return (
    <PaymentDetailsView
      payment={p}
      backHref={routes.agencyPayments}
      bookingHref={agencyBookingPath(p.booking_id)}
      notice={
        <div className="flex flex-col gap-sm">
          <div className="flex items-start gap-sm rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-base py-md text-amber-900">
            <AlertTriangle aria-hidden className="mt-2xs h-4 w-4 shrink-0 text-amber-600" />
            <div className="flex flex-col gap-2xs">
              <p className="text-body-m-14 font-medium text-amber-900">{payT('stripeMarketplaceBadge')}</p>
              <p className="text-body-s-13 text-amber-800/90">{payT('intro')}</p>
            </div>
          </div>
        </div>
      }
    />
  );
}

/** One extra line of the details card (Super Admin adds the agency and the Stripe ids). */
export interface DetailRow {
  label: string;
  value: React.ReactNode;
}

/**
 * Payment body shared by the agency (G-63, G-64) and Super Admin (S-27): statuses side by side, details,
 * release, transactions/timeline (oldest first) and disputes.
 */
export function PaymentDetailsView({
  payment: p,
  backHref,
  backLabel,
  bookingHref,
  notice,
  extraRows = [],
}: {
  payment: Payment;
  backHref: string;
  /** Defaults to "Back to payments" (agency). */
  backLabel?: string;
  bookingHref: string;
  notice?: React.ReactNode;
  extraRows?: DetailRow[];
}) {
  const t = useTranslations('agency.payment');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;

  const transactions: Transaction[] = [];
  if (p.paid_at) transactions.push({ at: p.paid_at, label: t('txPaid'), amount: money(p.amount), sign: '+' });
  for (const r of p.refunds) transactions.push({ at: r.created_at, label: t('txRefund', { reason: status(`RefundReason.${r.reason}`) }), amount: money(r.amount), sign: '−' });
  for (const d of p.disputes) transactions.push({ at: d.opened_at, label: t('txDispute', { reason: d.reason }), amount: money(d.amount), sign: '' });
  transactions.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  return (
    <section className="flex flex-col gap-lg" aria-labelledby="payment-title">
      <Link href={backHref} className={cn('inline-flex min-h-11 items-center gap-xs self-start rounded-md text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
        <ArrowLeft aria-hidden className="h-4 w-4" />
        {backLabel ?? t('back')}
      </Link>

      <PageHeader
        titleId="payment-title"
        title={t('title', { reference: p.booking_reference })}
        subtitle={
          <span role="group" aria-label={t('statuses')} className="mt-xs inline-flex flex-wrap gap-sm">
            <StatusChip enumName="PaymentStatus" value={p.status} withIcon />
          </span>
        }
        actions={
          <Link href={bookingHref} className={buttonClasses({ variant: 'secondary' })}>
            {t('openBooking')}
          </Link>
        }
      />

      {notice}

      <div className="grid grid-cols-1 items-start gap-lg lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-lg">
          <SectionCard title={t('details')} titleId="details-title">
            <dl className="grid grid-cols-[10rem_1fr] gap-x-base gap-y-md text-body-m-14">
              <dt className="text-secondary">{t('family')}</dt>
              <dd className="font-medium text-primary">{p.family.full_name}</dd>
              <dt className="text-secondary">{t('amount')}</dt>
              <dd className="font-semibold text-primary">{money(p.amount)}</dd>
              <dt className="text-secondary">{t('refunded')}</dt>
              <dd className="text-primary">{p.refunded_amount.amount_cents > 0 ? money(p.refunded_amount) : '—'}</dd>
              <dt className="text-secondary">{t('card')}</dt>
              <dd className="text-primary">{p.card ? t('cardValue', { brand: p.card.brand.charAt(0).toUpperCase() + p.card.brand.slice(1), last4: p.card.last4 }) : '—'}</dd>
              <dt className="text-secondary">{t('paidAt')}</dt>
              <dd className="text-primary">{p.paid_at ? formatDateTimeET(p.paid_at, locale) : t('notPaid')}</dd>
              {extraRows.map((row) => (
                <React.Fragment key={row.label}>
                  <dt className="text-secondary">{row.label}</dt>
                  <dd className="min-w-0 break-words text-primary">{row.value}</dd>
                </React.Fragment>
              ))}
            </dl>
            {p.receipt_url && (
              <a href={p.receipt_url} target="_blank" rel="noreferrer" className={cn('inline-flex min-h-11 items-center gap-xs self-start rounded-md text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
                {t('openReceipt')}
                <ExternalLink aria-hidden className="h-4 w-4" />
              </a>
            )}
          </SectionCard>

          {/* ADR-018: the agency collects the payment and handles refunds (no platform hold or release). */}
          <SectionCard title={t('refundsTitle')} titleId="refunds-title">
            <p className="text-body-s-13 text-secondary">{t('refundsResponsibility')}</p>
            {p.refunds.length > 0 ? (
              <ul className="flex flex-col divide-y">
                {p.refunds.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-sm py-sm text-body-m-14">
                    <span className="flex flex-col">
                      <span className="font-medium text-primary">{money(r.amount)}</span>
                      <span className="text-caption-12 text-secondary">
                        {status(`RefundReason.${r.reason}`)} · {formatDateTimeET(r.created_at, locale)}
                      </span>
                    </span>
                    <StatusChip enumName="RefundStatus" value={r.status} withIcon />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-s-13 text-secondary">{t('noRefunds')}</p>
            )}
          </SectionCard>
        </div>

        {/* Right sidebar: Status history / Transactions timeline (G-63) */}
        <SectionCard title={t('transactions')} titleId="tx-title">
          <ol className="flex flex-col gap-base">
            {transactions.map((tx, i) => (
              <li key={i} className="flex items-start gap-sm">
                <span aria-hidden className="mt-2xs inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-success-bg text-status-success-fg">
                  <Check className="h-3.5 w-3.5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body-s-13 font-medium text-primary">{tx.label}</span>
                  <span className="text-caption-12 text-secondary">
                    {formatDateTimeET(tx.at, locale)} · {tx.sign}
                    {tx.amount}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </SectionCard>
      </div>

      {p.disputes.length > 0 && (
        <SectionCard title={t('disputes')} titleId="disputes-title" subtitle={t('disputeNote')}>
          <ul className="flex flex-col gap-sm">
            {p.disputes.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-md rounded-xl border bg-subtle/30 p-base">
                <StatusChip enumName="DisputeStatus" value={d.status} />
                <span className="flex-1 text-body-s-13 text-primary">{d.reason}</span>
                <span className="text-body-s-13 font-semibold text-primary">{money(d.amount)}</span>
                {d.evidence_due_by && <span className="w-full text-caption-12 text-secondary">{t('disputeDue', { date: formatDateET(d.evidence_due_by, locale) })}</span>}
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </section>
  );
}
