'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { PageHeader, UnderlineTabs, useBreadcrumb } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { routes } from '@/config/routes';
import { useAgencyProfile } from '@/features/agency/hooks';
import { AccountTab } from './account-tab';
import { LogoTab } from './logo-tab';
import { ContactTab, HoursTab, InformationTab, ServiceAreasTab } from './profile-forms';
import { ProfileHeaderCard, ProfileTab } from './profile-tab';
import { FORM_ID, SavingContext, SETTINGS_TABS } from './settings-parts';
import type { SettingsTab } from './settings-parts';
import { ServiceSettingsTab } from './service-settings-tab';

export { toE164 } from './settings-parts';

const TAB_LABEL = {
  profile: 'tabProfile',
  information: 'tabInformation',
  logo: 'tabLogo',
  contact: 'tabContact',
  areas: 'tabAreas',
  hours: 'tabHours',
  service: 'tabService',
  account: 'tabAccount',
} as const satisfies Record<SettingsTab, string>;
const CRUMB = {
  profile: 'crumbProfile',
  information: 'crumbInformation',
  logo: 'crumbLogo',
  contact: 'crumbContact',
  areas: 'crumbAreas',
  hours: 'crumbHours',
  service: 'crumbService',
  account: 'crumbAccount',
} as const satisfies Record<SettingsTab, string>;

const isTab = (v: string | null): v is SettingsTab => SETTINGS_TABS.includes(v as SettingsTab);

/** Header per section: title key, optional subtitle key, and whether it has a "Save changes" button. */
const HEADER = {
  information: { title: 'informationTitle', save: true },
  logo: { title: 'logoTitle', save: false },
  contact: { title: 'contactPageTitle', save: true },
  areas: { title: 'areasTitle', subtitle: 'areasSubtitle', save: true },
  hours: { title: 'hoursTitle', subtitle: 'hoursSubtitle', save: true },
  service: { title: 'serviceTitle', save: true },
  account: { title: 'accountTitle', save: false },
} as const satisfies Record<Exclude<SettingsTab, 'profile'>, { title: string; subtitle?: string; save: boolean }>;

/**
 * Agency Settings (G-75 – G-82): Profile · Information · Logo · Contact & address · Service areas · Operating hours ·
 * Service settings · Account. The open section is kept in `?tab=` so it can be linked and survives a reload.
 * Header and tabs are rendered here once, so loading a section never re-mounts the tabs (keyboard focus stays).
 */
export function SettingsPage() {
  const t = useTranslations('agency.settings');
  const nav = useTranslations('nav');
  const params = useSearchParams();
  const router = useRouter();
  const fromUrl = params.get('tab');
  const [tab, setTab] = React.useState<SettingsTab>(isTab(fromUrl) ? fromUrl : 'profile');
  const [saving, setSaving] = React.useState(false);
  const profile = useAgencyProfile();

  React.useEffect(() => {
    if (isTab(fromUrl)) setTab(fromUrl);
  }, [fromUrl]);

  useBreadcrumb([{ label: nav('agencySettings'), href: routes.agencySettings }, { label: t(CRUMB[tab]) }]);

  const goTo = React.useCallback(
    (next: SettingsTab) => {
      setTab(next);
      router.replace(next === 'profile' ? routes.agencySettings : `${routes.agencySettings}?tab=${next}`);
    },
    [router],
  );

  const header = tab === 'profile' ? null : HEADER[tab];
  return (
    <SavingContext.Provider value={setSaving}>
      <div className="flex flex-col gap-xl">
        {header ? (
          <PageHeader
            titleId="settings-title"
            title={t(header.title)}
            subtitle={'subtitle' in header ? t(header.subtitle) : undefined}
            actions={
              header.save ? (
                <Button type="submit" form={FORM_ID} isLoading={saving}>
                  {t('saveChanges')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ProfileHeaderCard onEdit={() => goTo('information')} />
        )}
        <UnderlineTabs label={t('sections')} value={tab} onChange={(id) => goTo(id as SettingsTab)} items={SETTINGS_TABS.map((id) => ({ id, label: t(TAB_LABEL[id]) }))} />
        {profile.data?.status === 'pending_review' && (
          <p role="status" className="rounded-lg border border-brand/30 bg-brand-subtle px-base py-sm text-body-s-13 text-primary">
            {t('pendingReviewBanner')}
          </p>
        )}
        {tab === 'profile' && <ProfileTab />}
        {tab === 'information' && <InformationTab />}
        {tab === 'logo' && <LogoTab />}
        {tab === 'contact' && <ContactTab />}
        {tab === 'areas' && <ServiceAreasTab />}
        {tab === 'hours' && <HoursTab />}
        {tab === 'service' && <ServiceSettingsTab />}
        {tab === 'account' && <AccountTab />}
      </div>
    </SavingContext.Provider>
  );
}
