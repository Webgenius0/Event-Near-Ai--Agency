'use client';

import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Mail, MapPin, Phone } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { z } from 'zod';
import { SectionCard } from '@/components/dashboard';
import { Field } from '@/components/ui/field';
import { focusRing } from '@/components/ui/focus';
import { Input, Textarea } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/state-views';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { Agency, AgencyProfileUpdate } from '@/lib/api/types';
import { formatPhoneUS } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyMutation, useAgencyProfile } from '../hooks';
import { FORM_ID, neighborhoods, SettingsLoading, TabPanel, toE164, ToggleSwitch, useReportSaving } from './settings-parts';
import type { SettingsTab } from './settings-parts';

const ABOUT_MAX = 2000;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Loads the agency, then renders one profile section (loading skeleton / error with retry otherwise). */
function WithAgency({ children }: { children: (agency: Agency) => React.ReactNode }) {
  const profile = useAgencyProfile();
  if (profile.isSuccess) return <>{children(profile.data)}</>;
  return profile.isError ? <ErrorState error={profile.error} onRetry={() => void profile.refetch()} /> : <SettingsLoading />;
}

/**
 * PATCH /agency/profile with only this section's fields; 422 field errors land on the matching inputs
 * (`fields` maps contract names to form fields), anything else shows one message above the card.
 */
function useProfileSave<V extends FieldValues>(form: UseFormReturn<V>, fields: Record<string, Path<V>>, reset: (agency: Agency) => V) {
  const t = useTranslations('agency.settings');
  const errors = useTranslations('errors');
  const [formError, setFormError] = React.useState<string | null>(null);
  const save = useAgencyMutation(
    (body: AgencyProfileUpdate) => agencyRepository.updateProfile(body),
    () => t('saved'),
  );
  const submit = (body: AgencyProfileUpdate) => {
    setFormError(null);
    save.mutate(body, {
      onSuccess: (updated) => form.reset(reset(updated)),
      onError: (error) => {
        if (isApiError(error) && error.code === 'VALIDATION_ERROR') {
          let placed = false;
          for (const [field, messages] of Object.entries(error.fieldErrors)) {
            const target = fields[field];
            if (target) {
              form.setError(target, { message: messages[0] });
              placed = true;
            }
          }
          setFormError(placed ? t('saveFailed') : (Object.values(error.fieldErrors)[0]?.[0] ?? t('saveFailed')));
          return;
        }
        setFormError(errors('SERVER_ERROR'));
      },
    });
  };
  return { submit, saving: save.isPending, formError };
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-body-m-14 text-status-danger-fg">
      {message}
    </p>
  );
}

function Section({ tab, saving, children }: { tab: SettingsTab; saving: boolean; children: React.ReactNode }) {
  useReportSaving(saving);
  return <TabPanel tab={tab}>{children}</TabPanel>;
}

/** Input with a leading icon (G-78 phone / email). */
function IconInput({ icon: Icon, ...props }: React.ComponentProps<typeof Input> & { icon: typeof Phone }) {
  return (
    <div className="relative">
      <Icon aria-hidden className="pointer-events-none absolute left-md top-1/2 h-4 w-4 -translate-y-1/2 text-icon-default" />
      <Input {...props} className={cn('pl-2xl', props.className)} />
    </div>
  );
}

// ─── G-76 Edit agency information ────────────────────────────────────────────
interface InformationValues {
  name: string;
  about: string;
}

export function InformationTab() {
  return <WithAgency>{(agency) => <InformationForm agency={agency} />}</WithAgency>;
}

function InformationForm({ agency }: { agency: Agency }) {
  const t = useTranslations('agency.settings');
  const schema = React.useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, t('nameRequired')).max(120, t('nameRequired')),
        about: z.string().trim().min(1, t('aboutRequired')).max(ABOUT_MAX, t('aboutRequired')),
      }),
    [t],
  );
  const toValues = (a: Agency): InformationValues => ({
    name: a.name,
    about: a.about,
  });
  const form = useForm<InformationValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(agency),
  });
  const { submit, saving, formError } = useProfileSave(form, { name: 'name', about: 'about' }, toValues);
  const e = form.formState.errors;
  const aboutLength = form.watch('about').length;

  return (
    <Section tab="information" saving={saving}>
      <FormError message={formError} />
      <SectionCard>
        <form id={FORM_ID} noValidate className="flex flex-col gap-base" onSubmit={form.handleSubmit((v) => submit({ name: v.name.trim(), about: v.about.trim() }))}>
          <div className="grid gap-base md:grid-cols-2">
            <Field id="agency-name" label={t('name')} error={e.name?.message}>
              {(c) => <Input {...c} invalid={c.invalid} autoComplete="organization" {...form.register('name')} />}
            </Field>
          </div>
          <Field id="agency-about" label={t('about')} error={e.about?.message}>
            {(c) => <Textarea {...c} invalid={c.invalid} rows={5} maxLength={ABOUT_MAX} {...form.register('about')} />}
          </Field>
          <p aria-live="polite" className="-mt-sm text-caption-12 text-secondary">
            {t('charCount', { count: aboutLength, max: ABOUT_MAX })}
          </p>
        </form>
      </SectionCard>
    </Section>
  );
}

// ─── G-78 Contact & business address ─────────────────────────────────────────
interface ContactValues {
  phone: string;
  email: string;
  /** ADR-018 (contract v0.4.0): shown to the agency's families in the Family app (My Agency, welcome). */
  officeAddress: string;
}

export function ContactTab() {
  return <WithAgency>{(agency) => <ContactForm agency={agency} />}</WithAgency>;
}

function ContactForm({ agency }: { agency: Agency }) {
  const t = useTranslations('agency.settings');
  const schema = React.useMemo(
    () =>
      z.object({
        phone: z.string().refine((p) => p.trim() === '' || /^\+1[2-9]\d{9}$/.test(toE164(p)), t('phoneInvalid')),
        email: z.string().refine((v) => v.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), t('emailInvalid')),
        officeAddress: z.string().max(200, t('officeAddressTooLong')),
      }),
    [t],
  );
  const toValues = (a: Agency): ContactValues => ({
    phone: a.phone ? formatPhoneUS(a.phone) : '',
    email: a.email ?? '',
    officeAddress: a.office_address ?? '',
  });
  const form = useForm<ContactValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(agency),
  });
  const { submit, saving, formError } = useProfileSave(form, { phone: 'phone', email: 'email', office_address: 'officeAddress' }, toValues);
  const e = form.formState.errors;

  return (
    <Section tab="contact" saving={saving}>
      <FormError message={formError} />
      <SectionCard>
        <form
          id={FORM_ID}
          noValidate
          className="grid gap-base md:grid-cols-2"
          onSubmit={form.handleSubmit((v) =>
            submit({
              phone: v.phone.trim() ? toE164(v.phone) : null,
              email: v.email.trim() || null,
              office_address: v.officeAddress.trim() || null,
            }),
          )}
        >
          <Field id="agency-phone" label={t('publicPhone')} hint={t('phoneHint')} error={e.phone?.message}>
            {(c) => <IconInput icon={Phone} {...c} invalid={c.invalid} type="tel" autoComplete="tel" {...form.register('phone')} />}
          </Field>
          <Field id="agency-email" label={t('publicEmail')} error={e.email?.message}>
            {(c) => <IconInput icon={Mail} {...c} invalid={c.invalid} type="email" autoComplete="email" {...form.register('email')} />}
          </Field>
          <div className="md:col-span-2">
            <Field id="agency-office-address" label={t('officeAddress')} hint={t('officeAddressHint')} error={e.officeAddress?.message}>
              {(c) => <IconInput icon={MapPin} {...c} invalid={c.invalid} autoComplete="street-address" {...form.register('officeAddress')} />}
            </Field>
          </div>
        </form>
      </SectionCard>
    </Section>
  );
}

// ─── G-79 Service areas ──────────────────────────────────────────────────────
interface AreaValues {
  zips: string[];
}

export function ServiceAreasTab() {
  return <WithAgency>{(agency) => <ServiceAreasForm agency={agency} />}</WithAgency>;
}

function ServiceAreasForm({ agency }: { agency: Agency }) {
  const t = useTranslations('agency.settings');
  const locale = useLocale() as AppLocale;
  const all = React.useMemo(() => neighborhoods(locale), [locale]);
  const toValues = (a: Agency): AreaValues => ({
    zips: [...a.service_area_zip_codes],
  });
  const form = useForm<AreaValues>({ defaultValues: toValues(agency) });
  const { submit, saving, formError } = useProfileSave(form, { service_area_zip_codes: 'zips' }, toValues);
  const zips = form.watch('zips');
  const own = new Set(zips);
  // Saved neighborhoods first (G-79), then the rest in the reference order. Sorted by the saved state, so a chip
  // doesn't jump away from the pointer when it is clicked.
  const saved = new Set(agency.service_area_zip_codes);
  const chips = all
    .map((n) => ({ ...n, on: n.zips.some((z) => own.has(z)), wasOn: n.zips.some((z) => saved.has(z)) }))
    .sort((a, b) => Number(b.wasOn) - Number(a.wasOn));
  const error = form.formState.errors.zips?.message;

  function toggle(zipsOf: string[], on: boolean) {
    const next = on ? [...new Set([...zips, ...zipsOf])] : zips.filter((z) => !zipsOf.includes(z));
    form.setValue('zips', next, { shouldDirty: true });
    form.clearErrors('zips');
  }

  return (
    <Section tab="areas" saving={saving}>
      <FormError message={formError} />
      <div className="grid items-start gap-lg lg:grid-cols-2">
        <SectionCard title={t('areasCard')} titleId="areas-card-title">
          <form
            id={FORM_ID}
            noValidate
            className="flex flex-col gap-base"
            onSubmit={form.handleSubmit((v) => {
              if (v.zips.length === 0) {
                form.setError('zips', { message: t('areasRequired') });
                return;
              }
              submit({ service_area_zip_codes: [...v.zips].sort() });
            })}
          >
            <fieldset aria-describedby={error ? 'areas-error' : 'areas-note'} className="flex flex-wrap gap-x-sm">
              <legend className="sr-only">{t('areasCard')}</legend>
              {chips.map((n) => (
                // 44 px touch target (spine §5.3) around the frame-sized pill. Size and colour classes stay apart:
                // `cn` (tailwind-merge) does not know the type-scale tokens and would drop `text-caption-12`.
                <button key={n.name} type="button" aria-pressed={n.on} onClick={() => toggle(n.zips, !n.on)} className={cn('group inline-flex min-h-11 items-center rounded-full', focusRing)}>
                  <span
                    className={cn(
                      'inline-flex h-8 items-center gap-xs rounded-full border px-md transition-colors',
                      n.on ? 'border-action-primary bg-action-primary text-on-brand' : 'bg-card text-primary group-hover:bg-subtle',
                    )}
                  >
                    {n.on && <Check aria-hidden className="h-3.5 w-3.5" />}
                    <span className="text-body-s-13 font-medium">{n.name}</span>
                  </span>
                </button>
              ))}
            </fieldset>
            {error ? (
              <p id="areas-error" role="alert" className="text-body-s-13 text-status-danger-fg">
                {error}
              </p>
            ) : (
              <p id="areas-note" className="text-caption-12 text-secondary">
                {t('areasNote')}
              </p>
            )}
          </form>
        </SectionCard>
        <div className="flex min-h-64 flex-col items-center justify-center gap-sm rounded-2xl border bg-muted p-lg text-center">
          <MapPin aria-hidden className="h-8 w-8 text-icon-brand" />
          <p className="text-caption-12 text-secondary">{t('mapPreview')}</p>
        </div>
      </div>
    </Section>
  );
}

// ─── G-80 Operating hours ────────────────────────────────────────────────────
interface HoursValues {
  days: { on: boolean; start: string; end: string }[];
}

export function HoursTab() {
  return <WithAgency>{(agency) => <HoursForm agency={agency} />}</WithAgency>;
}

function HoursForm({ agency }: { agency: Agency }) {
  const t = useTranslations('agency.settings');
  const locale = useLocale() as AppLocale;
  const schema = React.useMemo(
    () =>
      z.object({
        days: z
          .array(z.object({ on: z.boolean(), start: z.string(), end: z.string() }))
          .refine((days) => days.every((d) => !d.on || (TIME_RE.test(d.start) && TIME_RE.test(d.end) && d.start < d.end)), t('hoursInvalid')),
      }),
    [t],
  );
  const toValues = (a: Agency): HoursValues => ({
    days: WEEKDAYS.map((weekday) => {
      const r = a.operating_hours.find((h) => h.weekday === weekday);
      return r ? { on: true, start: r.start_time, end: r.end_time } : { on: false, start: '09:00', end: '17:00' };
    }),
  });
  const form = useForm<HoursValues>({
    resolver: zodResolver(schema),
    defaultValues: toValues(agency),
  });
  const { submit, saving, formError } = useProfileSave(form, { operating_hours: 'days' }, toValues);
  const days = form.watch('days');
  const error = form.formState.errors.days;
  const weekdayName = (weekday: number) =>
    new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-Hans-CN' : 'en-US', {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2024, 0, weekday)));

  return (
    <Section tab="hours" saving={saving}>
      <FormError message={formError} />
      <SectionCard>
        <form
          id={FORM_ID}
          noValidate
          onSubmit={form.handleSubmit((v) =>
            submit({
              operating_hours: v.days.flatMap((d, i) => (d.on ? [{ weekday: i + 1, start_time: d.start, end_time: d.end }] : [])),
            }),
          )}
        >
          <fieldset aria-describedby={error ? 'hours-error' : undefined} className="flex flex-col gap-2xs">
            <legend className="sr-only">{t('hoursTitle')}</legend>
            {WEEKDAYS.map((weekday, i) => {
              const name = weekdayName(weekday);
              const day = days[i];
              const on = Boolean(day?.on);
              return (
                <div key={weekday} className="flex flex-wrap items-center gap-x-md gap-y-2xs">
                  <span className="w-32 text-body-l-16 font-medium text-primary">{name}</span>
                  <ToggleSwitch
                    checked={on}
                    onChange={(v) =>
                      form.setValue(`days.${i}.on`, v, {
                        shouldDirty: true,
                        shouldValidate: form.formState.isSubmitted,
                      })
                    }
                    label={t('openDay', { day: name })}
                  />
                  <span className="w-14 text-body-m-14 text-primary">{on ? t('open') : t('closed')}</span>
                  {on && day ? (
                    <span className="flex flex-wrap items-center gap-xs">
                      <Input type="time" className="w-36" aria-label={`${name} · ${t('opens')}`} {...form.register(`days.${i}.start`)} />
                      <span aria-hidden>–</span>
                      <Input type="time" className="w-36" aria-label={`${name} · ${t('closes')}`} {...form.register(`days.${i}.end`)} />
                    </span>
                  ) : (
                    <span className="text-body-m-14 text-secondary">{t('closed')}</span>
                  )}
                </div>
              );
            })}
          </fieldset>
          {error && (
            <p id="hours-error" role="alert" className="mt-sm text-body-s-13 text-status-danger-fg">
              {error.message ?? error.root?.message}
            </p>
          )}
        </form>
      </SectionCard>
    </Section>
  );
}
