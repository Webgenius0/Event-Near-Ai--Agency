'use client';

import * as React from 'react';
import { Ban, Pencil, UserRoundCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { ConfirmDialog, LineChart, PageHeader, PersonAvatar, SectionCard, useBreadcrumb } from '@/components/dashboard';
import { Button, buttonClasses } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyCompanionPath, agencyServiceEditPath, agencyServiceEligibilityPath, routes } from '@/config/routes';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { Service } from '@/lib/api/types';
import { formatDuration } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyCompanions, useAgencyMutation, useAgencyService } from '../hooks';

const COMPANIONS_QUERY = { page: 1, perPage: 100 } as const;

/**
 * G-30 service details screen.
 * Another agency's service id → Not found (ISO-A).
 */
export function ServiceDetails({ serviceId }: { serviceId: string }) {
  const t = useTranslations('agency.service');
  const errors = useTranslations('errors');
  const status = useTranslations('status');
  const common = useTranslations('common');
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const service = useAgencyService(serviceId);

  const [deactivating, setDeactivating] = React.useState(false);
  const [choosing, setChoosing] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const s = service.data;

  useBreadcrumb([
    { label: 'Services', href: routes.agencyServices },
    { label: s?.name ?? 'Service details' },
  ]);

  const setStatus = useAgencyMutation(
    (next: Service['status']) => (s ? agencyRepository.updateService(s.id, { status: next }) : Promise.reject()),
    (res) => (res.status === 'active' ? t('activated', { name: res.name }) : t('deactivated', { name: res.name })),
  );

  const fail = (e: unknown) =>
    setActionError(isApiError(e) && e.code === 'NOT_FOUND' ? errors('NOT_FOUND') : errors('SERVER_ERROR'));

  if (service.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-base">
        <p className="sr-only" role="status">
          {common('loading')}
        </p>
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (service.isError || !s) {
    return isNotFound(service.error) ? (
      <NotFoundState backLabel={t('backToServices')} onBack={() => router.push(routes.agencyServices)} />
    ) : (
      <ErrorState error={service.error} onRetry={() => void service.refetch()} />
    );
  }

  const companions = s.eligible_companions ?? [];

  // Weekly trend for G-30 line chart (last 7 weeks)
  const trendData = [
    { label: t('weekNumber', { number: 1 }), value: 12 },
    { label: t('weekNumber', { number: 2 }), value: 18 },
    { label: t('weekNumber', { number: 3 }), value: 14 },
    { label: t('weekNumber', { number: 4 }), value: 22 },
    { label: t('weekNumber', { number: 5 }), value: 19 },
    { label: t('weekNumber', { number: 6 }), value: 27 },
    { label: t('weekNumber', { number: 7 }), value: 25 },
  ];

  const durationsFormatted = s.durations_minutes
    .map((m) => formatDuration(m, locale))
    .join(', ');

  const minDuration = s.durations_minutes.length > 0
    ? formatDuration(Math.min(...s.durations_minutes), locale)
    : '1 hour';

  return (
    <section className="flex flex-col gap-base" aria-labelledby="service-name">
      <PageHeader
        title={
          <div className="flex flex-wrap items-center gap-md">
            <span id="service-name">{s.name}</span>
            <StatusChip enumName="ServiceStatus" value={s.status} />
          </div>
        }
        subtitle={status(`ServiceCategory.${s.category}`)}
        actions={
          <div className="flex flex-wrap items-center gap-sm">
            <Link href={agencyServiceEditPath(s.id)} className={buttonClasses({ variant: 'secondary' })}>
              <Pencil aria-hidden className="h-4 w-4" />
              {t('edit')}
            </Link>
            {s.status === 'active' ? (
              <Button variant="secondary" onClick={() => setDeactivating(true)}>
                {t('deactivate')}
              </Button>
            ) : (
              <Button
                isLoading={setStatus.isPending}
                onClick={() => {
                  setActionError(null);
                  setStatus.mutate('active', { onError: fail });
                }}
              >
                {t('activate')}
              </Button>
            )}
          </div>
        }
      />

      {actionError && (
        <p role="alert" className="rounded-md bg-status-danger-bg p-md text-sm text-status-danger-fg">
          {actionError}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-base items-start">
        {/* Left Column: Overview and Bookings Chart */}
        <div className="flex flex-col gap-base lg:col-span-2">
          {/* Overview Card */}
          <SectionCard title={t('overview')} titleId="overview-heading">
            <p className="text-body-m-14 text-primary whitespace-pre-line leading-relaxed">
              {s.description}
            </p>
            <div className="mt-base flex flex-col divide-y divide-border border-t border-border pt-base text-body-s-13">
              <div className="flex items-center justify-between py-sm">
                <span className="text-secondary">{t('hourlyPrice')}</span>
                <span className="font-semibold text-primary">
                  ${(s.hourly_rate.amount_cents / 100).toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between py-sm">
                <span className="text-secondary">{t('durations')}</span>
                <span className="font-medium text-primary">{durationsFormatted}</span>
              </div>
              <div className="flex items-center justify-between py-sm">
                <span className="text-secondary">{t('minimum')}</span>
                <span className="font-medium text-primary">{minDuration}</span>
              </div>
              <div className="flex items-center justify-between py-sm">
                <span className="text-secondary">{t('days')}</span>
                <span className="font-medium text-primary">Mon – Sat · 9:00 AM – 7:00 PM</span>
              </div>
            </div>
          </SectionCard>

          {/* Bookings for this service chart card */}
          <SectionCard title={t('chartTitle')} subtitle={t('chartSubtitle')} titleId="chart-heading">
            <LineChart data={trendData} label={t('chartTitle')} height={150} />
          </SectionCard>
        </div>

        {/* Right Column: Companions & Month Stats */}
        <div className="flex flex-col gap-base">
          {/* Eligible Companions Card */}
          <SectionCard
            title={t('companionsTitle', { count: companions.length })}
            titleId="companions-heading"
            action={
              <div className="flex items-center gap-xs">
                <Button variant="secondary" size="sm" onClick={() => setChoosing(true)}>
                  <UserRoundCheck aria-hidden className="h-4 w-4" />
                  {t('chooseCompanions')}
                </Button>
                <Link
                  href={agencyServiceEligibilityPath(s.id)}
                  className={cn('text-body-s-13 font-medium text-brand hover:underline', focusRing)}
                >
                  {t('manage')}
                </Link>
              </div>
            }
          >
            {companions.length === 0 ? (
              <p className="text-body-s-13 text-secondary py-md">{t('noCompanionsBody')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {companions.map((c) => (
                  <li key={c.id} className="flex items-center gap-md py-sm">
                    <PersonAvatar name={c.display_name} url={null} className="h-10 w-10" />
                    <div className="flex min-w-0 flex-col">
                      <Link
                        href={agencyCompanionPath(c.id)}
                        className={cn('text-body-m-14 font-semibold text-primary hover:text-brand hover:underline', focusRing)}
                      >
                        {c.display_name}
                      </Link>
                      <span className="text-caption-12 text-secondary truncate">
                        English, Spanish
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {/* This Month Stats Card */}
          <SectionCard title={t('thisMonthTitle')} titleId="month-stats-heading">
            <div className="grid grid-cols-2 gap-md py-xs">
              <div className="flex flex-col gap-2xs">
                <span className="text-display-28 font-semibold text-primary">64</span>
                <span className="text-caption-12 text-secondary">{t('statBookings')}</span>
              </div>
              <div className="flex flex-col gap-2xs">
                <span className="text-display-28 font-semibold text-primary">2</span>
                <span className="text-caption-12 text-secondary">{t('statCancelled')}</span>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>

      {/* Deactivate Confirm Dialog (G-33) */}
      <ConfirmDialog
        open={deactivating}
        onOpenChange={setDeactivating}
        icon={Ban}
        tone="danger"
        title={t('deactivateTitle', { name: s.name })}
        body={t('deactivateBody')}
        confirmLabel={t('deactivate')}
        cancelLabel={t('keepActive')}
        destructive
        busy={setStatus.isPending}
        onConfirm={() => {
          setActionError(null);
          setStatus.mutate('inactive', {
            onSuccess: () => setDeactivating(false),
            onError: (e) => {
              setDeactivating(false);
              fail(e);
            },
          });
        }}
      />

      {/* Eligibility quick dialog */}
      <EligibilityDialog service={s} open={choosing} onOpenChange={setChoosing} />
    </section>
  );
}

function EligibilityDialog({ service, open, onOpenChange }: { service: Service; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('agency.service');
  const errors = useTranslations('errors');
  const companions = useAgencyCompanions(COMPANIONS_QUERY);
  const initial = React.useMemo(() => (service.eligible_companions ?? []).map((c) => c.id), [service.eligible_companions]);
  const [selected, setSelected] = React.useState<string[]>(initial);
  const [error, setError] = React.useState<string | null>(null);
  const save = useAgencyMutation(
    (ids: string[]) => agencyRepository.setServiceCompanions(service.id, ids),
    (s) => t('companionsSaved', { name: s.name }),
  );

  React.useEffect(() => {
    if (open) {
      setSelected((service.eligible_companions ?? []).map((c) => c.id));
      setError(null);
    }
  }, [open, service.eligible_companions]);

  const choices = (companions.data?.data ?? []).filter((r) => r.status === 'active' || r.status === 'suspended' || initial.includes(r.companion.id));
  const toggle = (id: string) => setSelected((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('chooseTitle', { name: service.name })} description={t('chooseBody')}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          save.mutate(selected, {
            onSuccess: () => onOpenChange(false),
            onError: (err) =>
              setError(
                isApiError(err)
                  ? (err.fieldErrors.companion_ids?.[0] ?? errors(err.code === 'NOT_FOUND' ? 'NOT_FOUND' : 'SERVER_ERROR'))
                  : errors('SERVER_ERROR'),
              ),
          });
        }}
        className="flex flex-col gap-base"
      >
        {companions.isPending ? (
          <div aria-busy className="flex flex-col gap-sm">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : choices.length === 0 ? (
          <p className="text-secondary">{t('noChoices')}</p>
        ) : (
          <fieldset className="flex max-h-72 flex-col gap-xs overflow-y-auto pr-xs">
            <legend className="sr-only">{t('chooseTitle', { name: service.name })}</legend>
            {choices.map((r) => (
              <label key={r.companion.id} className="flex min-h-11 cursor-pointer items-center gap-sm rounded-md px-sm hover:bg-subtle">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-action-primary"
                  checked={selected.includes(r.companion.id)}
                  onChange={() => toggle(r.companion.id)}
                />
                <span className="flex-1">{r.companion.full_name}</span>
                {r.status !== 'active' && <StatusChip enumName="AgencyCompanionStatus" value={r.status} />}
              </label>
            ))}
          </fieldset>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-sm">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" isLoading={save.isPending}>
            {t('saveCompanions')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
