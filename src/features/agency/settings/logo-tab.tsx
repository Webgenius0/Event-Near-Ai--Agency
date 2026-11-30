'use client';

import * as React from 'react';
import { Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SectionCard } from '@/components/dashboard';
import { focusRing } from '@/components/ui/focus';
import { ErrorState } from '@/components/ui/state-views';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { cn } from '@/lib/utils';
import { useAgencyMutation, useAgencyProfile } from '../hooks';
import { AgencyLogo, SettingsLoading, TabPanel } from './settings-parts';

/** Logo types the contract accepts (ImageUpload: JPEG, PNG, WebP; HEIC is a phone format). */
const ACCEPT = 'image/png,image/jpeg,image/webp';
const MIN_PX = 256;

/** Reads an image's pixel size in the browser; `null` where images can't be decoded (tests) — the server decides then. */
function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof URL.createObjectURL !== 'function' || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

/** G-77 Logo management: current logo with where it shows, and a drop zone / file picker for a new one (POST /agency/logo). */
export function LogoTab() {
  const t = useTranslations('agency.settings');
  const errors = useTranslations('errors');
  const profile = useAgencyProfile();
  const input = React.useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const upload = useAgencyMutation(
    (file: File) => agencyRepository.uploadLogo(file),
    () => t('logoSaved'),
  );

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!ACCEPT.split(',').includes(file.type)) {
      setError(t('logoTypeInvalid'));
      return;
    }
    const size = await imageSize(file);
    if (size && (size.width < MIN_PX || size.height < MIN_PX)) {
      setError(t('logoTooSmall'));
      return;
    }
    upload.mutate(file, {
      onError: (err) => setError(isApiError(err) && err.code === 'VALIDATION_ERROR' ? (Object.values(err.fieldErrors)[0]?.[0] ?? t('logoTypeInvalid')) : errors('SERVER_ERROR')),
    });
  }

  return (
    <TabPanel tab="logo">
      {profile.isPending ? (
        <SettingsLoading />
      ) : profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : (
        <div className="grid items-start gap-lg lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <SectionCard title={t('currentLogo')} titleId="current-logo-title">
            <div className="flex items-center gap-sm">
              <AgencyLogo url={profile.data.logo_url} size="sm" />
              <span className="min-w-0 text-body-l-16 font-medium text-primary [overflow-wrap:anywhere]">{profile.data.name}</span>
            </div>
            <p className="text-caption-12 text-secondary">{t('logoUsage')}</p>
          </SectionCard>
          <SectionCard title={t('uploadTitle')} titleId="upload-logo-title">
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              data-testid="logo-file"
              onChange={(e) => {
                void choose(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              aria-describedby={error ? 'logo-error' : 'logo-hint'}
              aria-busy={upload.isPending || undefined}
              disabled={upload.isPending}
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void choose(e.dataTransfer.files[0]);
              }}
              className={cn(
                'flex w-full max-w-sm flex-col items-center gap-xs rounded-xl border-2 border-dashed px-lg py-xl text-center transition-colors disabled:cursor-wait',
                dragging ? 'border-action-primary bg-brand-subtle' : 'border-strong bg-card hover:bg-muted',
                focusRing,
              )}
            >
              <span aria-hidden className="mb-xs inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-subtle text-icon-brand">
                <Upload className="h-5 w-5" />
              </span>
              <span className="text-body-m-14 font-semibold text-primary">{upload.isPending ? t('logoUploading') : t('uploadCta')}</span>
              <span id="logo-hint" className="text-caption-12 text-secondary">
                {t('uploadHint')}
              </span>
            </button>
            {error && (
              <p id="logo-error" role="alert" className="text-body-s-13 text-status-danger-fg">
                {error}
              </p>
            )}
          </SectionCard>
        </div>
      )}
    </TabPanel>
  );
}
