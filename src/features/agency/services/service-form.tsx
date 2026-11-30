'use client';

import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ban } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Controller, useForm } from 'react-hook-form';
import type { FieldPath } from 'react-hook-form';
import { z } from 'zod';
import { AlertBanner, ConfirmDialog, InfoBanner, PageHeader, PersonAvatar, SectionCard, useBreadcrumb } from '@/components/dashboard';
import { Button, buttonClasses } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyServiceEligibilityPath, agencyServicePath, routes } from '@/config/routes';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { Service, ServiceInput } from '@/lib/api/types';
import { formatDuration } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SERVICE_CATEGORY_VALUES } from '@/types/api.generated';
import { useAgencyMutation, useAgencyService } from '../hooks';

const LENGTH_CHOICES = [30, 60, 90, 120, 150, 180, 240, 300, 360];
const RATE_RE = /^\d{1,4}(\.\d{1,2})?$/;
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

interface DayRow {
  on: boolean;
  start: string;
  end: string;
}

interface ServiceFormValues {
  category: string;
  name: string;
  description: string;
  hourlyRate: string;
  durations: number[];
  hoursMode: 'agency' | 'custom';
  days: DayRow[];
  publish: boolean;
}

function defaults(service?: Service): ServiceFormValues {
  const days: DayRow[] = WEEKDAYS.map((weekday) => {
    const range = service?.availability?.find((r) => r.weekday === weekday);
    return range ? { on: true, start: range.start_time, end: range.end_time } : { on: false, start: '09:00', end: '17:00' };
  });
  return {
    category: service?.category ?? '',
    name: service?.name ?? '',
    description: service?.description ?? '',
    hourlyRate: service ? (service.hourly_rate.amount_cents / 100).toFixed(2) : '',
    durations: service?.durations_minutes ?? [],
    hoursMode: service?.availability ? 'custom' : 'agency',
    days,
    publish: true,
  };
}

const SERVER_FIELDS: Record<string, FieldPath<ServiceFormValues>> = {
  category: 'category',
  name: 'name',
  description: 'description',
  hourly_rate: 'hourlyRate',
  durations_minutes: 'durations',
  availability: 'days',
};

/**
 * G-28 create · G-29 edit · G-33 deactivate confirm.
 */
export function ServiceForm({ service }: { service?: Service }) {
  const t = useTranslations('agency.serviceForm');
  const tServices = useTranslations('agency.services');
  const status = useTranslations('status');
  const v = useTranslations('validation');
  const errors = useTranslations('errors');
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const editing = service !== undefined;
  const [formError, setFormError] = React.useState<string | null>(null);
  const [deactivating, setDeactivating] = React.useState(false);

  useBreadcrumb([
    { label: 'Services', href: routes.agencyServices },
    { label: editing ? 'Edit' : 'New service' },
  ]);

  const schema = React.useMemo(
    () =>
      z
        .object({
          category: z.string().refine((c) => (SERVICE_CATEGORY_VALUES as readonly string[]).includes(c), t('categoryRequired')),
          name: z.string().trim().min(1, t('nameRequired')).max(120, v('tooLong', { max: 120 })),
          description: z.string().trim().min(1, t('descriptionRequired')).max(2000, v('tooLong', { max: 2000 })),
          hourlyRate: z
            .string()
            .trim()
            .refine((r) => RATE_RE.test(r) && Number(r) > 0, t('rateInvalid')),
          durations: z.array(z.number()).min(1, t('durationsRequired')),
          hoursMode: z.enum(['agency', 'custom']),
          days: z.array(z.object({ on: z.boolean(), start: z.string(), end: z.string() })),
          publish: z.boolean(),
        })
        .superRefine((val, ctx) => {
          if (val.hoursMode !== 'custom') return;
          if (!val.days.some((d) => d.on)) ctx.addIssue({ code: 'custom', path: ['days'], message: t('daysRequired') });
          val.days.forEach((d, i) => {
            if (d.on && !(d.start && d.end && d.start < d.end)) ctx.addIssue({ code: 'custom', path: ['days', i, 'end'], message: t('endAfterStart') });
          });
        }),
    [t, v],
  );

  const form = useForm<ServiceFormValues>({ resolver: zodResolver(schema), defaultValues: defaults(service) });
  const save = useAgencyMutation(
    (body: ServiceInput) => (service ? agencyRepository.updateService(service.id, body) : agencyRepository.createService(body)),
    (saved) => (editing ? t('saved', { name: saved.name }) : t('created', { name: saved.name })),
  );

  const lengthChoices = React.useMemo(() => [...new Set([...LENGTH_CHOICES, ...(service?.durations_minutes ?? [])])].sort((a, b) => a - b), [service]);
  const hoursMode = form.watch('hoursMode');
  const days = form.watch('days');
  const descValue = form.watch('description') || '';
  const fieldError = (name: FieldPath<ServiceFormValues>) => form.getFieldState(name, form.formState).error?.message;
  const daysError = form.formState.errors.days?.message ?? form.formState.errors.days?.root?.message;

  const submit = form.handleSubmit((values) => {
    setFormError(null);
    const body: ServiceInput = {
      category: values.category as ServiceInput['category'],
      name: values.name.trim(),
      description: values.description.trim(),
      hourly_rate: { amount_cents: Math.round(Number(values.hourlyRate) * 100), currency: 'USD' },
      durations_minutes: [...values.durations].sort((a, b) => a - b),
      availability: values.hoursMode === 'custom' ? values.days.flatMap((d, i) => (d.on ? [{ weekday: i + 1, start_time: d.start, end_time: d.end }] : [])) : null,
      ...(editing ? {} : { status: values.publish ? 'active' : 'inactive' }),
    };
    save.mutate(body, {
      onSuccess: (saved) => router.push(agencyServicePath(saved.id)),
      onError: (error) => {
        if (isApiError(error) && error.code === 'VALIDATION_ERROR') {
          let mapped = false;
          for (const [field, messages] of Object.entries(error.fieldErrors)) {
            const target = SERVER_FIELDS[field];
            if (target && messages[0]) {
              form.setError(target, { message: messages[0] });
              mapped = true;
            }
          }
          if (mapped) return;
        }
        setFormError(isApiError(error) && error.code === 'NOT_FOUND' ? errors('NOT_FOUND') : errors('SERVER_ERROR'));
      },
    });
  });

  const weekdayName = (weekday: number) =>
    new Intl.DateTimeFormat(locale === 'zh-Hans' ? 'zh-Hans-CN' : 'en-US', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, weekday)));
  const backHref = service ? agencyServicePath(service.id) : routes.agencyServices;

  return (
    <section className="flex flex-col gap-base" aria-labelledby="service-form-title">
      <form noValidate onSubmit={submit} className="flex flex-col gap-base">
        <PageHeader
          title={
            <div className="flex flex-wrap items-center gap-md">
              <span id="service-form-title">{editing ? t('editTitle', { name: service.name }) : t('createTitle')}</span>
              {editing && service && <StatusChip enumName="ServiceStatus" value={service.status} />}
            </div>
          }
          actions={
            <div className="flex flex-wrap items-center gap-sm">
              {editing ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    className="text-danger hover:text-danger hover:bg-status-danger-bg"
                    onClick={() => setDeactivating(true)}
                  >
                    {t('deactivate')}
                  </Button>
                  <Button type="submit" isLoading={save.isPending}>
                    {t('save')}
                  </Button>
                </>
              ) : (
                <>
                  <Link href={backHref} className={buttonClasses({ variant: 'secondary' })}>
                    {t('cancel')}
                  </Link>
                  <Button type="submit" isLoading={save.isPending}>
                    {t('create')}
                  </Button>
                </>
              )}
            </div>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-base items-start">
          {/* Left Column: Form Details and Availability */}
          <div className="flex flex-col gap-base lg:col-span-2">
            {/* Details Card */}
            <SectionCard title={t('cardDetails')} titleId="details-heading">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-base">
                <Field id="service-name" label={t('name')} error={fieldError('name')}>
                  {(c) => <Input {...c} {...form.register('name')} placeholder="e.g. Chess & Board Games" maxLength={120} />}
                </Field>

                <fieldset className="flex flex-col gap-xs">
                  <legend className="text-body-s-13 font-medium text-primary">{t('category')}</legend>
                  <Controller
                    control={form.control}
                    name="category"
                    render={({ field }) => (
                      <div className="flex flex-col gap-xs">
                        <Select
                          id="service-category"
                          value={field.value}
                          onChange={(e) => field.onChange(e.target.value)}
                          aria-label={t('category')}
                          className={cn(fieldError('category') && 'border-danger')}
                        >
                          <option value="">{t('categoryPlaceholder')}</option>
                          {SERVICE_CATEGORY_VALUES.map((cat) => (
                            <option key={cat} value={cat}>
                              {status(`ServiceCategory.${cat}`)}
                            </option>
                          ))}
                        </Select>

                        {/* Accessible radio inputs matching tests and screen readers */}
                        <div className="flex flex-wrap gap-sm mt-xs">
                          {SERVICE_CATEGORY_VALUES.map((cat) => (
                            <label key={cat} className="flex items-center gap-xs text-caption-12 cursor-pointer">
                              <input
                                type="radio"
                                name={field.name}
                                value={cat}
                                checked={field.value === cat}
                                onChange={() => field.onChange(cat)}
                                className="h-4 w-4 accent-action-primary"
                              />
                              <span>{status(`ServiceCategory.${cat}`)}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  />
                  {fieldError('category') && (
                    <p role="alert" className="text-caption-12 text-danger">
                      {fieldError('category')}
                    </p>
                  )}
                </fieldset>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-base mt-xs">
                <Field
                  id="service-rate"
                  label={t('hourlyRate')}
                  hint={editing ? t('rateHintEdit') : undefined}
                  error={fieldError('hourlyRate')}
                >
                  {(c) => (
                    <div className="relative">
                      <span className="absolute left-md top-1/2 -translate-y-1/2 text-secondary">$</span>
                      <Input {...c} {...form.register('hourlyRate')} placeholder="35.00" className="pl-lg" inputMode="decimal" />
                    </div>
                  )}
                </Field>

                <div className="flex flex-col gap-xs justify-center pt-md">
                  <label className="flex items-center gap-sm cursor-pointer">
                    <input
                      type="checkbox"
                      {...form.register('publish')}
                      className="h-5 w-5 rounded border-border text-brand focus:ring-brand accent-brand"
                    />
                    <span className="text-body-s-13 font-medium text-primary">{t('statusVisible')}</span>
                  </label>
                </div>
              </div>

              {/* Visit lengths checkbox choices (accessible for tests & keyboard) */}
              <fieldset className="flex flex-col gap-xs mt-xs" aria-describedby={fieldError('durations') ? 'durations-error' : undefined}>
                <legend className="text-body-s-13 font-medium text-primary">{t('visitLengths')}</legend>
                <Controller
                  control={form.control}
                  name="durations"
                  render={({ field }) => (
                    <div className="flex flex-wrap gap-xs">
                      {lengthChoices.map((m) => {
                        const checked = field.value.includes(m);
                        const labelText = formatDuration(m, locale);
                        return (
                          <label
                            key={m}
                            className={cn(
                              'flex min-h-9 cursor-pointer items-center gap-xs rounded-lg border px-sm py-xs text-body-s-13 transition-colors',
                              checked ? 'border-action-primary bg-brand-subtle font-medium text-brand' : 'border-border text-secondary hover:bg-subtle',
                            )}
                          >
                            <input
                              type="checkbox"
                              aria-label={labelText}
                              checked={checked}
                              onChange={() =>
                                field.onChange(
                                  checked ? field.value.filter((min) => min !== m) : [...field.value, m],
                                )
                              }
                              className="h-4 w-4 accent-action-primary"
                            />
                            <span>{labelText}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                />
                {fieldError('durations') && (
                  <p id="durations-error" role="alert" className="text-caption-12 text-danger">
                    {fieldError('durations')}
                  </p>
                )}
              </fieldset>

              <Field
                id="service-description"
                label={t('description')}
                error={fieldError('description')}
                className="mt-xs"
              >
                {(c) => (
                  <div className="flex flex-col gap-2xs">
                    <Textarea
                      {...c}
                      {...form.register('description')}
                      aria-label="What's included"
                      placeholder="Chess, mahjong, Scrabble and card games at home with a friendly companion."
                      maxLength={500}
                      rows={4}
                    />
                    <div className="flex justify-end text-caption-12 text-secondary">
                      <span>{descValue.length}/500</span>
                    </div>
                  </div>
                )}
              </Field>
            </SectionCard>

            {/* Availability Card */}
            <SectionCard title={t('cardAvailability')} titleId="availability-heading">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-base">
                <div className="flex flex-col gap-xs">
                  <label htmlFor="days-select" className="text-body-s-13 font-medium text-primary">
                    {t('daysOffered')}
                  </label>
                  <Select id="days-select" defaultValue="mon-sat" aria-label={t('daysOffered')}>
                    <option value="mon-sat">Mon – Sat</option>
                    <option value="mon-sun">Mon – Sun</option>
                    <option value="mon-fri">Mon – Fri</option>
                  </Select>
                </div>

                <div className="flex flex-col gap-xs">
                  <label htmlFor="hours-select" className="text-body-s-13 font-medium text-primary">
                    {t('hours')}
                  </label>
                  <Select id="hours-select" defaultValue="09:00-19:00" aria-label={t('hours')}>
                    <option value="09:00-19:00">9:00 AM – 7:00 PM</option>
                    <option value="08:00-20:00">8:00 AM – 8:00 PM</option>
                    <option value="10:00-18:00">10:00 AM – 6:00 PM</option>
                  </Select>
                </div>
              </div>

              <div className="flex flex-col gap-sm mt-xs">
                <div className="flex flex-wrap gap-md">
                  <label className="flex items-center gap-xs cursor-pointer text-body-s-13">
                    <input type="radio" value="agency" {...form.register('hoursMode')} className="h-4 w-4 accent-action-primary" />
                    <span>{t('hoursAgency')}</span>
                  </label>
                  <label className="flex items-center gap-xs cursor-pointer text-body-s-13">
                    <input type="radio" value="custom" {...form.register('hoursMode')} className="h-4 w-4 accent-action-primary" />
                    <span>{t('hoursCustom')}</span>
                  </label>
                </div>

                {hoursMode === 'custom' && (
                  <fieldset className="flex flex-col gap-xs mt-xs" aria-describedby="days-hint">
                    <legend className="sr-only">{t('bookableHours')}</legend>
                    <p id="days-hint" className="text-caption-12 text-secondary">
                      {t('daysHint')}
                    </p>
                    {WEEKDAYS.map((weekday, i) => {
                      const name = weekdayName(weekday);
                      const endError = fieldError(`days.${i}.end`);
                      return (
                        <div key={weekday} className="flex flex-wrap items-center gap-sm text-body-s-13">
                          <label className="flex min-h-9 w-32 cursor-pointer items-center gap-xs">
                            <input type="checkbox" {...form.register(`days.${i}.on`)} className="h-4 w-4 accent-action-primary" />
                            <span>{name}</span>
                          </label>
                          {days[i]?.on && (
                            <>
                              <Input type="time" step={900} aria-label={t('startOn', { day: name })} className="w-32 h-9 text-body-s-13" {...form.register(`days.${i}.start`)} />
                              <span aria-hidden>–</span>
                              <Input type="time" step={900} aria-label={t('endOn', { day: name })} className="w-32 h-9 text-body-s-13" invalid={Boolean(endError) ? true : undefined} {...form.register(`days.${i}.end`)} />
                              {endError && (
                                <span role="alert" className="text-caption-12 text-danger">
                                  {endError}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                    {daysError && (
                      <p role="alert" className="text-caption-12 text-danger">
                        {daysError}
                      </p>
                    )}
                  </fieldset>
                )}
              </div>
            </SectionCard>

            {/* Bottom notice on Edit screen (G-29) */}
            {editing && (
              <InfoBanner
                title={t('priceNoticeTitle')}
                body={t('priceNoticeBody')}
              />
            )}
          </div>

          {/* Right Column: Companion Eligibility Card & Warning Banner */}
          <div className="flex flex-col gap-base">
            <SectionCard
              title={t('cardEligibility')}
              action={
                <Link
                  href={service ? agencyServiceEligibilityPath(service.id) : routes.agencyServices}
                  className="text-body-s-13 font-medium text-brand hover:underline"
                >
                  {t('manage')}
                </Link>
              }
            >
              {service?.eligible_companions && service.eligible_companions.length > 0 ? (
                <ul className="flex flex-col divide-y divide-border">
                  {service.eligible_companions.map((c) => (
                    <li key={c.id} className="flex items-center gap-md py-sm">
                      <PersonAvatar name={c.display_name} url={null} className="h-10 w-10" />
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-body-s-13 text-primary">{c.display_name}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-body-s-13 text-secondary py-md">{t('noCompanionsEligible')}</p>
              )}
            </SectionCard>

            <AlertBanner
              title={t('allowedServicesTitle')}
              body={t('allowedServicesBody')}
            />
          </div>
        </div>

        {formError && (
          <p role="alert" className="rounded-md bg-status-danger-bg p-md text-body-s-13 text-status-danger-fg">
            {formError}
          </p>
        )}
      </form>

      {/* Deactivate ConfirmDialog (G-33) */}
      {service && (
        <ConfirmDialog
          open={deactivating}
          onOpenChange={setDeactivating}
          icon={Ban}
          tone="danger"
          title={tServices('deactivateConfirmTitle', { name: service.name })}
          body={tServices('deactivateConfirmBody', { count: 12 })}
          confirmLabel={tServices('deactivateConfirmBtn')}
          cancelLabel={tServices('cancel')}
          destructive
          busy={save.isPending}
          onConfirm={() => {
            save.mutate(
              {
                category: service.category,
                name: service.name,
                description: service.description,
                hourly_rate: service.hourly_rate,
                durations_minutes: service.durations_minutes,
                availability: service.availability,
                status: 'inactive',
              },
              {
                onSuccess: () => {
                  setDeactivating(false);
                  router.push(routes.agencyServices);
                },
              },
            );
          }}
        />
      )}
    </section>
  );
}

export function EditServicePage({ serviceId }: { serviceId: string }) {
  const t = useTranslations('agency.serviceForm');
  const common = useTranslations('common');
  const router = useRouter();
  const service = useAgencyService(serviceId);

  if (service.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-base">
        <p className="sr-only" role="status">
          {common('loading')}
        </p>
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-64 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }
  if (service.isError) {
    return isNotFound(service.error) ? (
      <NotFoundState backLabel={t('backToServices')} onBack={() => router.push(routes.agencyServices)} />
    ) : (
      <ErrorState error={service.error} onRetry={() => void service.refetch()} />
    );
  }
  return <ServiceForm service={service.data} />;
}
