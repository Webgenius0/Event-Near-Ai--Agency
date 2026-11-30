'use client';

import * as React from 'react';
import { Building2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { MANHATTAN_ZIP_CODES } from '@/config/service-areas.generated';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Rose pill switch (G-80 / G-81 / G-82). A real `role="switch"` button: Space / Enter toggle it. */
export function ToggleSwitch({
  checked,
  onChange,
  label,
  describedBy,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  describedBy?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-60', focusRing)}
    >
      <span aria-hidden className={cn('relative h-6 w-11 rounded-full transition-colors', checked ? 'bg-action-primary' : 'bg-neutral-200')}>
        <span
          className={cn('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-card shadow-elevation-1-card transition-transform', checked ? 'translate-x-5' : 'translate-x-0')}
        />
      </span>
    </button>
  );
}

/** Label + hint on the left, switch on the right (G-81 / G-82 rows). */
export function ToggleRow({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-base">
      <div className="flex min-w-0 flex-col gap-2xs">
        <span id={`${id}-label`} className="text-body-l-16 font-medium text-primary">
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="text-caption-12 text-secondary">
            {hint}
          </span>
        )}
      </div>
      <ToggleSwitch checked={checked} onChange={onChange} label={label} describedBy={hint ? `${id}-hint` : undefined} />
    </div>
  );
}

/** Agency logo, or the building icon on a rose tile when there is none / it fails to load (G-75, G-77). */
export function AgencyLogo({ url, size = 'lg' }: { url: string | null; size?: 'sm' | 'lg' }) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [url]);
  const box = size === 'lg' ? 'h-16 w-16 rounded-xl' : 'h-7 w-7 rounded-md';
  if (url && !failed) {
    // eslint-disable-next-line @next/next/no-img-element -- user-uploaded logo (blob / media URL), not a static asset
    return <img src={url} alt="" onError={() => setFailed(true)} className={cn(box, 'shrink-0 border object-cover')} />;
  }
  return (
    <span aria-hidden className={cn(box, 'inline-flex shrink-0 items-center justify-center border bg-brand-subtle text-icon-brand')}>
      <Building2 className={size === 'lg' ? 'h-7 w-7' : 'h-4 w-4'} />
    </span>
  );
}

export function SettingsLoading() {
  const t = useTranslations('agency.settings');
  return (
    <div aria-busy className="flex flex-col gap-base">
      <p className="sr-only" role="status">
        {t('loading')}
      </p>
      <Skeleton className="h-10 w-1/3" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-48 w-full rounded-2xl" />
    </div>
  );
}

export interface Neighborhood {
  name: string;
  zips: string[];
}

/** Manhattan neighborhoods EverNear serves (generated from contracts `service-areas.json`), grouped by name. */
export function neighborhoods(locale: AppLocale): Neighborhood[] {
  const groups = new Map<string, string[]>();
  for (const z of MANHATTAN_ZIP_CODES) {
    const name = locale === 'zh-Hans' ? z.zh : z.en;
    groups.set(name, [...(groups.get(name) ?? []), z.zip]);
  }
  return [...groups].map(([name, zips]) => ({ name, zips }));
}

/** How many of those neighborhoods the agency covers (any of its ZIP codes). */
export function coveredNeighborhoods(zips: readonly string[], locale: AppLocale): Neighborhood[] {
  const own = new Set(zips);
  return neighborhoods(locale).filter((n) => n.zips.some((z) => own.has(z)));
}

export const SETTINGS_TABS = ['profile', 'information', 'logo', 'contact', 'areas', 'hours', 'service', 'account'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

/** `(212) 555-0142`, `212-555-0142`, `+1 212 555 0142` → `+12125550142`; anything else stays as typed (server says 422). */
export function toE164(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return input.trim();
}

/** The section form the header's "Save changes" button submits (G-76, G-78 – G-81). */
export const FORM_ID = 'agency-settings-form';

/** Sections report their save-in-progress so the header button can show its spinner. */
export const SavingContext = React.createContext<(saving: boolean) => void>(() => undefined);

export function useReportSaving(saving: boolean) {
  const set = React.useContext(SavingContext);
  React.useEffect(() => {
    set(saving);
    return () => set(false);
  }, [saving, set]);
}

/** Section body wrapper: the panel the active tab controls. */
export function TabPanel({ tab, children }: { tab: SettingsTab; children: React.ReactNode }) {
  return (
    <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-lg">
      {children}
    </div>
  );
}
