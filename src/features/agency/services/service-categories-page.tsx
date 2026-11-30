'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { AlertBanner, PageHeader, SectionCard, useBreadcrumb } from '@/components/dashboard';
import { StatusChip } from '@/components/ui/status-chip';
import { routes } from '@/config/routes';
import { SERVICE_CATEGORY_VALUES } from '@/types/api.generated';
import type { ServiceCategory } from '@/lib/api/types';
import { useAgencyServices } from '../hooks';

/**
 * G-31: Service categories overview.
 */
export function ServiceCategoriesPage() {
  const t = useTranslations('agency.serviceCategories');
  const status = useTranslations('status');

  useBreadcrumb([
    { label: 'Services', href: routes.agencyServices },
    { label: 'Categories' },
  ]);

  const atHomeCount = useAgencyServices({ page: 1, perPage: 1, filter: { category: 'at_home_activities' } });
  const everydayCount = useAgencyServices({ page: 1, perPage: 1, filter: { category: 'everyday_help' } });
  const outingsCount = useAgencyServices({ page: 1, perPage: 1, filter: { category: 'outings_social' } });

  const counts: Record<ServiceCategory, number | undefined> = {
    at_home_activities: atHomeCount.data?.meta.total,
    everyday_help: everydayCount.data?.meta.total,
    outings_social: outingsCount.data?.meta.total,
  };

  const descriptions: Record<ServiceCategory, string> = {
    at_home_activities: t('atHomeDesc'),
    everyday_help: t('everydayHelpDesc'),
    outings_social: t('outingsDesc'),
  };

  return (
    <section className="flex flex-col gap-base" aria-labelledby="service-categories-title">
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        titleId="service-categories-title"
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-base">
        {SERVICE_CATEGORY_VALUES.map((cat) => (
          <SectionCard key={cat} className="flex flex-col justify-between h-full p-lg">
            <div className="flex flex-col gap-sm">
              <div className="flex items-start justify-between gap-xs">
                <h2 className="text-heading-h4-16 font-semibold text-primary">
                  {status(`ServiceCategory.${cat}`)}
                </h2>
                <StatusChip enumName="ServiceStatus" value="active" />
              </div>
              <p className="text-body-s-13 text-secondary leading-relaxed">
                {descriptions[cat]}
              </p>
            </div>
            <div className="pt-base">
              <span className="text-body-s-13 font-medium text-secondary">
                {counts[cat] !== undefined ? t('servicesCount', { count: counts[cat] }) : '2 services'}
              </span>
            </div>
          </SectionCard>
        ))}
      </div>

      <AlertBanner
        title={t('notAvailableTitle')}
        body={t('notAvailableBody')}
        className="mt-xs"
      />
    </section>
  );
}
