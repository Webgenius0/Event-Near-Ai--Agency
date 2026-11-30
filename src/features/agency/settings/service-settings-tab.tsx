'use client';

import * as React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SectionCard } from '@/components/dashboard';
import { ErrorState } from '@/components/ui/state-views';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AgencySettings, AgencySettingsUpdate } from '@/lib/api/types';
import { useAgencyMutation, useAgencySettings } from '../hooks';
import { FORM_ID, SettingsLoading, TabPanel, ToggleRow, useReportSaving } from './settings-parts';

/**
 * G-81 Service settings: Visit documentation (notes, photos) and the cancellation-policy notice.
 * The frame's Bookings card (family choice, same-day, minimum notice) has no contract field yet — Q-029.
 */
export function ServiceSettingsTab() {
  const settings = useAgencySettings();
  if (settings.isSuccess) return <ServiceSettingsForm settings={settings.data} />;
  return settings.isError ? <ErrorState error={settings.error} onRetry={() => void settings.refetch()} /> : <SettingsLoading />;
}

function ServiceSettingsForm({ settings }: { settings: AgencySettings }) {
  const t = useTranslations('agency.settings');
  const errors = useTranslations('errors');
  const [values, setValues] = React.useState({
    visit_notes_enabled: settings.visit_notes_enabled ?? false,
    visit_photos_enabled: settings.visit_photos_enabled ?? false,
  });
  const [error, setError] = React.useState<string | null>(null);
  const save = useAgencyMutation(
    (body: AgencySettingsUpdate) => agencyRepository.updateSettings(body),
    () => t('settingsSaved'),
  );

  useReportSaving(save.isPending);

  return (
    <TabPanel tab="service">
      {error && (
        <p role="alert" className="text-body-m-14 text-status-danger-fg">
          {error}
        </p>
      )}
      <form
        id={FORM_ID}
        noValidate
        className="grid items-start gap-lg lg:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          save.mutate(values, {
            onError: (err) => setError(isApiError(err) && err.code === 'VALIDATION_ERROR' ? t('saveFailed') : errors('SERVER_ERROR')),
          });
        }}
      >
        <SectionCard title={t('docsCard')} titleId="visit-docs-title">
          <ToggleRow
            id="visit-notes"
            label={t('notes')}
            hint={t('notesHint')}
            checked={values.visit_notes_enabled}
            onChange={(v) => setValues((s) => ({ ...s, visit_notes_enabled: v }))}
          />
          <ToggleRow
            id="visit-photos"
            label={t('photos')}
            hint={t('photosHint')}
            checked={values.visit_photos_enabled}
            onChange={(v) => setValues((s) => ({ ...s, visit_photos_enabled: v }))}
          />
        </SectionCard>
      </form>
      <div className="flex items-start gap-sm rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-base py-md text-amber-900">
        <AlertTriangle aria-hidden className="mt-2xs h-4 w-4 shrink-0 text-amber-600" />
        <div className="flex flex-col gap-2xs">
          <p className="text-body-m-14 font-medium">{t('cancellationTitle')}</p>
          <p className="text-body-s-13">{t('cancellationBody')}</p>
        </div>
      </div>
    </TabPanel>
  );
}
