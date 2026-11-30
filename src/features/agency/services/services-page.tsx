'use client';

import * as React from 'react';
import { Ban, BriefcaseBusiness, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { ConfirmDialog, PageHeader, RowMenu, useBreadcrumb } from '@/components/dashboard';
import { DataTable, tableResult, toListQuery, useTableState } from '@/components/data-table';
import type { Column } from '@/components/data-table';
import { buttonClasses } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyServiceEditPath, agencyServicePath, routes } from '@/config/routes';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { Service, ServiceCategory } from '@/lib/api/types';
import { formatDuration, formatMoney } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SERVICE_CATEGORY_VALUES, SERVICE_STATUS_VALUES } from '@/types/api.generated';
import { useAgencyMutation, useAgencyServices } from '../hooks';

/**
 * G-27 services list (all statuses) · G-33 deactivate confirm.
 */
export function ServicesPage() {
  const t = useTranslations('agency.services');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const router = useRouter();

  useBreadcrumb([
    { label: 'Services', href: routes.agencyServices },
    { label: 'Services' },
  ]);

  const table = useTableState();
  const query = React.useMemo(() => toListQuery(table.state), [table.state]);
  const services = useAgencyServices(query);

  const [deactivatingService, setDeactivatingService] = React.useState<Service | null>(null);

  const setServiceStatus = useAgencyMutation(
    ({ serviceId, next }: { serviceId: string; next: Service['status'] }) =>
      agencyRepository.updateService(serviceId, { status: next }),
    (s) => (s.status === 'active' ? `${s.name} activated` : `${s.name} deactivated`),
  );

  const columns = React.useMemo<Column<Service>[]>(
    () => [
      {
        id: 'name',
        header: t('name'),
        cell: (s) => (
          <div className="flex flex-col gap-2xs">
            <Link
              href={agencyServicePath(s.id)}
              className={cn('font-semibold text-primary hover:text-brand hover:underline', focusRing)}
            >
              {s.name}
            </Link>
            {s.description && (
              <p className="line-clamp-1 text-caption-12 text-secondary">
                {s.description}
              </p>
            )}
          </div>
        ),
      },
      {
        id: 'category',
        header: t('category'),
        cell: (s) => status(`ServiceCategory.${s.category}`),
      },
      {
        id: 'rate',
        header: t('hourlyRate'),
        cell: (s) => (
          <span className="whitespace-nowrap font-medium text-primary">
            {t('perHour', { price: formatMoney(s.hourly_rate.amount_cents, s.hourly_rate.currency) })}
          </span>
        ),
      },
      {
        id: 'durations',
        header: t('visitLengths'),
        cell: (s) => (
          <span className="whitespace-nowrap text-secondary">
            {s.durations_minutes.map((m) => formatDuration(m, locale)).join(' · ')}
          </span>
        ),
      },
      {
        id: 'companions',
        header: t('companions'),
        className: 'text-right',
        cell: (s) => s.eligible_companion_count,
      },
      {
        id: 'status',
        header: t('status'),
        cell: (s) => <StatusChip enumName="ServiceStatus" value={s.status} />,
      },
      {
        id: 'actions',
        header: '',
        className: 'text-right',
        cell: (s) => (
          <div className="inline-flex items-center gap-xs">
            <Link
              href={agencyServiceEditPath(s.id)}
              className={cn('text-body-s-13 font-medium text-brand hover:underline px-xs py-2xs', focusRing)}
            >
              {t('edit')}
            </Link>
            <RowMenu
              label={s.name}
              items={[
                { label: t('viewDetails'), href: agencyServicePath(s.id) },
                { label: t('edit'), href: agencyServiceEditPath(s.id) },
                s.status === 'active'
                  ? {
                      label: t('deactivate'),
                      onSelect: () => setDeactivatingService(s),
                      danger: true,
                    }
                  : {
                      label: t('activate'),
                      onSelect: () =>
                        setServiceStatus.mutate({ serviceId: s.id, next: 'active' }),
                    },
              ]}
            />
          </div>
        ),
      },
    ],
    [t, status, locale, setServiceStatus],
  );

  const filters = React.useMemo(
    () => [
      {
        id: 'category',
        label: t('category'),
        options: SERVICE_CATEGORY_VALUES.map((v) => ({
          value: v,
          label: status(`ServiceCategory.${v}`),
        })),
      },
      {
        id: 'status',
        label: t('status'),
        options: SERVICE_STATUS_VALUES.map((v) => ({
          value: v,
          label: status(`ServiceStatus.${v}`),
        })),
      },
    ],
    [t, status],
  );

  return (
    <section className="flex flex-col gap-base" aria-labelledby="services-title">
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        titleId="services-title"
        actions={
          <>
            <Link href={routes.agencyServiceCategories} className={buttonClasses({ variant: 'secondary' })}>
              {t('categoriesBtn')}
            </Link>
            <Link href={routes.agencyNewService} className={buttonClasses()}>
              <Plus aria-hidden className="h-4 w-4" />
              {t('createService')}
            </Link>
          </>
        }
      />

      <CategoryOverview
        selected={table.state.filters.category ?? ''}
        onSelect={(c) => table.setFilter('category', c)}
      />

      <DataTable
        caption={t('tableCaption')}
        columns={columns}
        rowKey={(s) => s.id}
        table={table}
        result={tableResult(services)}
        searchPlaceholder={t('searchPlaceholder')}
        filters={filters}
        empty={{
          icon: BriefcaseBusiness,
          title: t('emptyTitle'),
          body: t('emptyBody'),
          action: { label: t('addFirst'), onClick: () => router.push(routes.agencyNewService) },
        }}
        noMatch={{ title: t('noMatchTitle'), body: t('noMatchBody') }}
      />

      {/* Deactivate service Confirm Dialog (G-33) */}
      <ConfirmDialog
        open={deactivatingService !== null}
        onOpenChange={(open) => !open && setDeactivatingService(null)}
        icon={Ban}
        tone="danger"
        title={t('deactivateConfirmTitle', { name: deactivatingService?.name ?? '' })}
        body={t('deactivateConfirmBody', { count: 12 })}
        confirmLabel={t('deactivateConfirmBtn')}
        cancelLabel={t('cancel')}
        destructive
        busy={setServiceStatus.isPending}
        onConfirm={() => {
          if (!deactivatingService) return;
          setServiceStatus.mutate(
            { serviceId: deactivatingService.id, next: 'inactive' },
            { onSuccess: () => setDeactivatingService(null) },
          );
        }}
      />
    </section>
  );
}

/** G-31 / table category overview cards */
function CategoryOverview({ selected, onSelect }: { selected: string; onSelect: (category: string) => void }) {
  const t = useTranslations('agency.services');
  return (
    <div role="group" aria-label={t('categories')} className="grid grid-cols-[repeat(auto-fit,minmax(min(14rem,100%),1fr))] gap-base">
      {SERVICE_CATEGORY_VALUES.map((category) => (
        <CategoryCard
          key={category}
          category={category}
          pressed={selected === category}
          onToggle={() => onSelect(selected === category ? '' : category)}
        />
      ))}
    </div>
  );
}

function CategoryCard({ category, pressed, onToggle }: { category: ServiceCategory; pressed: boolean; onToggle: () => void }) {
  const t = useTranslations('agency.services');
  const status = useTranslations('status');
  const count = useAgencyServices({ page: 1, perPage: 1, filter: { category } });
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={cn(
        'flex min-h-11 flex-col items-start gap-xs rounded-xl border bg-card p-base text-left transition-colors hover:bg-subtle active:scale-[0.98]',
        focusRing,
        pressed && 'border-action-primary bg-brand-subtle',
      )}
    >
      <span className="font-semibold text-primary">{status(`ServiceCategory.${category}`)}</span>
      <span className="text-caption-12 text-secondary">{t(`categoryHint.${category}`)}</span>
      {count.isPending ? (
        <Skeleton className="h-5 w-24" />
      ) : (
        <span className="text-caption-12 font-medium text-primary">
          {count.isError ? t('countUnavailable') : t('serviceCount', { count: count.data.meta.total })}
        </span>
      )}
    </button>
  );
}
