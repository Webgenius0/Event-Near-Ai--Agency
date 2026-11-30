'use client';

import { useLocale, useTranslations } from 'next-intl';
import { SectionCard } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { formatDateET, formatPhoneUS } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { useAgencyProfile, useAgencyServices } from '../hooks';
import { AgencyLogo, coveredNeighborhoods, SettingsLoading, TabPanel } from './settings-parts';

/** G-75 header card: logo, name + status, approval line, stats (rating, companions, services, neighborhoods). */
export function ProfileHeaderCard({ onEdit }: { onEdit: () => void }) {
  const t = useTranslations('agency.settings');
  const locale = useLocale() as AppLocale;
  const profile = useAgencyProfile();
  const services = useAgencyServices({ page: 1, perPage: 1 });

  if (!profile.isSuccess) {
    // The body below shows the error with its retry; here only the card's skeleton.
    return profile.isPending ? <Skeleton className="h-44 w-full rounded-2xl" /> : null;
  }
  const agency = profile.data;
  const area = agency.service_area_label;
  const stats = [
    {
      label: t('statRating'),
      value:
        agency.rating.average === null
          ? t('noRating')
          : t('ratingValue', {
              average: agency.rating.average.toFixed(1),
              count: agency.rating.count,
            }),
    },
    {
      label: t('statCompanions'),
      value: String(agency.counts.active_companions),
    },
    {
      label: t('statServices'),
      value: services.data ? String(services.data.meta.total) : '–',
    },
    {
      label: t('statNeighborhoods'),
      value: String(coveredNeighborhoods(agency.service_area_zip_codes, locale).length),
    },
  ];

  return (
    <section aria-labelledby="agency-profile-title" className="flex flex-col gap-lg rounded-2xl bg-card p-lg shadow-elevation-1-card">
      <div className="flex flex-wrap items-center justify-between gap-base">
        <div className="flex min-w-0 items-center gap-base">
          <AgencyLogo url={agency.logo_url} />
          <div className="flex min-w-0 flex-col gap-xs">
            <div className="flex flex-wrap items-center gap-sm">
              <h1 id="agency-profile-title" className="min-w-0 text-heading-h1-24 font-semibold text-primary [overflow-wrap:anywhere]">
                {agency.name}
              </h1>
              <StatusChip enumName="AgencyStatus" value={agency.status} withIcon />
            </div>
            <p className="text-body-m-14 text-secondary">
              {agency.approved_at
                ? t('approvedOn', {
                    date: formatDateET(agency.approved_at, locale),
                    area,
                  })
                : area}
            </p>
          </div>
        </div>
        <Button onClick={onEdit}>{t('editInformation')}</Button>
      </div>
      <dl className="flex flex-wrap gap-x-2xl gap-y-base border-t pt-lg">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col-reverse gap-2xs">
            <dt className="text-caption-12 text-secondary">{s.label}</dt>
            <dd className="text-heading-h2-20 font-semibold text-primary">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** G-75 body: About and Contact cards. */
export function ProfileTab() {
  const t = useTranslations('agency.settings');
  const profile = useAgencyProfile();
  if (profile.isPending) return <SettingsLoading />;
  if (profile.isError) return <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />;
  const agency = profile.data;
  const contact = [
    {
      label: t('phone'),
      value: agency.phone ? formatPhoneUS(agency.phone) : null,
    },
    { label: t('email'), value: agency.email },
  ];
  return (
    <TabPanel tab="profile">
      <div className="grid items-start gap-lg lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <SectionCard title={t('aboutTitle')} titleId="agency-about-title">
          <p className="whitespace-pre-line text-body-m-14 text-secondary">{agency.about}</p>
        </SectionCard>
        <SectionCard title={t('contactTitle')} titleId="agency-contact-title">
          <dl className="flex flex-col gap-md">
            {contact.map((c) => (
              <div key={c.label} className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-sm">
                <dt className="text-body-m-14 text-secondary">{c.label}</dt>
                <dd className="break-words text-body-l-16 font-medium text-primary">{c.value ?? <span className="font-normal text-secondary">{t('notAdded')}</span>}</dd>
              </div>
            ))}
          </dl>
        </SectionCard>
      </div>
    </TabPanel>
  );
}
