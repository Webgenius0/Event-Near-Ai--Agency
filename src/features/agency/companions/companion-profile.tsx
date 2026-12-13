'use client';

import * as React from 'react';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { PageHeader, PersonAvatar, SectionCard, UnderlineTabs, useBreadcrumb } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { routes } from '@/config/routes';
import { isApiError } from '@/lib/api/errors';
import { queryKeys } from '@/lib/api/query-keys';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AgencyCompanion } from '@/lib/api/types';
import { formatDateET, formatList, formatPhoneUS } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useSessionStore } from '@/stores/session.store';
import { useAgencyCompanion, useAgencyMutation, useAgencyServices } from '../hooks';
import { BookingHistory } from '../shared/booking-history';
import { AvailabilityPanel } from './availability-panel';
import { DeleteCompanionDialog, ReactivateDialog, SuspendDialog } from './companion-dialogs';
import { DocumentsPanel } from './documents-panel';
import { useLanguageName } from './language-name';

type Tab = 'profile' | 'documents' | 'availability' | 'history';

/**
 * G-13 companion profile (this agency's relationship only) · G-14 documents · G-15 review · G-16 reactivate ·
 * G-17 suspend · G-18 availability · G-19 booking history. Another agency's companion id → Not found (ISO-A).
 */
export function CompanionProfile({ companionId, initialAvailabilityFrom }: { companionId: string; initialAvailabilityFrom?: string }) {
  const t = useTranslations('agency.profile');
  const nav = useTranslations('nav');
  const router = useRouter();
  const me = useSessionStore((s) => s.user);
  const companion = useAgencyCompanion(companionId);
  const [tab, setTab] = React.useState<Tab>('profile');
  useBreadcrumb(companion.data ? [{ label: nav('companions'), href: routes.agencyCompanions }, { label: companion.data.companion.full_name }] : null);

  if (companion.isPending) return <ProfileSkeleton />;
  if (companion.isError) {
    return isNotFound(companion.error) ? (
      <NotFoundState backLabel={t('backToCompanions')} onBack={() => router.push(routes.agencyCompanions)} />
    ) : (
      <ErrorState error={companion.error} onRetry={() => void companion.refetch()} />
    );
  }
  const rel = companion.data;
  const agency = me?.agency?.name ?? '';
  const subtitle = tab === 'documents' ? t('documentsSubtitle', { agency }) : tab === 'availability' ? t('availabilitySubtitle') : undefined;

  return (
    <section className="flex flex-col gap-xl" aria-labelledby="companion-name">
      {tab === 'profile' ? (
        <HeaderCard rel={rel} />
      ) : (
        <PageHeader
          titleId="companion-name"
          title={
            <span className="flex flex-wrap items-center gap-md">
              {rel.companion.full_name}
              <StatusChip enumName="AgencyCompanionStatus" value={rel.status} withIcon className="text-body-s-13" />
            </span>
          }
          subtitle={subtitle}
        />
      )}
      <UnderlineTabs
        label={t('sections')}
        value={tab}
        onChange={(id) => setTab(id as Tab)}
        items={[
          { id: 'profile', label: t('tabProfile') },
          { id: 'documents', label: t('tabDocuments'), count: rel.documents.under_review || undefined },
          { id: 'availability', label: t('tabAvailability') },
          { id: 'history', label: t('tabHistory') },
        ]}
      />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'profile' && <ProfileDetails rel={rel} />}
        {tab === 'documents' && <DocumentsPanel companionId={companionId} />}
        {tab === 'availability' && <AvailabilityPanel companionId={companionId} initialFrom={initialAvailabilityFrom} />}
        {tab === 'history' && <CompanionHistory rel={rel} />}
      </div>
    </section>
  );
}

function CompanionHistory({ rel }: { rel: AgencyCompanion }) {
  const t = useTranslations('agency.history');
  const p = useTranslations('agency.profile');
  const user = useSessionStore((s) => s.user);
  const companionId = rel.companion.id;
  return (
    <div className="flex flex-col gap-lg">
      {/* G-19 summary row (this agency's bookings with the companion). */}
      <dl className="flex flex-wrap gap-2xl">
        <Stat value={String(rel.completed_booking_count)} label={p('statCompleted')} />
        <Stat value={String(rel.upcoming_booking_count)} label={p('statUpcoming')} />
        <Stat value={rel.rating.average === null ? '—' : rel.rating.average.toFixed(1)} label={p('statRating')} />
      </dl>
      <BookingHistory
        queryKey={queryKeys.agency(user, 'companion', companionId, 'bookings')}
        fetchPage={(query, signal) => agencyRepository.companionBookings(companionId, query, signal)}
        show="companion"
        emptyBody={t('companionEmptyBody')}
      />
    </div>
  );
}

function ProfileSkeleton() {
  const t = useTranslations('common');
  return (
    <div aria-busy className="flex flex-col gap-base">
      <p className="sr-only" role="status">
        {t('loading')}
      </p>
      <Skeleton className="h-36 w-full rounded-2xl" />
      <Skeleton className="h-11 w-96" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-caption-12 text-secondary">{label}</dt>
      <dd className="text-heading-h3-18 font-semibold text-primary">{value}</dd>
    </div>
  );
}

/** G-13 header card: photo, name + status, contact line, Suspend / Reactivate, and the four numbers. */
function HeaderCard({ rel }: { rel: AgencyCompanion }) {
  const t = useTranslations('agency.profile');
  const locale = useLocale() as AppLocale;
  const [suspending, setSuspending] = React.useState(false);
  const [reactivating, setReactivating] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const router = useRouter();
  const c = rel.companion;
  const contact = [c.email, c.phone ? formatPhoneUS(c.phone) : null, rel.activated_at ? t('joined', { date: formatDateET(rel.activated_at, locale) }) : null].filter(Boolean).join(' · ');
  const docsTotal = rel.documents.missing + rel.documents.under_review + rel.documents.approved + rel.documents.rejected + rel.documents.expired;
  // Nothing requested yet is not "all approved" (the app says the same on C-11).
  const docsLabel = docsTotal === 0 ? t('docsNoneRequested') : rel.documents.under_review > 0 ? t('docsUnderReview', { count: rel.documents.under_review }) : rel.documents.missing + rel.documents.rejected + rel.documents.expired > 0 ? t('docsOutstanding', { count: rel.documents.missing + rel.documents.rejected + rel.documents.expired }) : t('docsApproved');

  return (
    <div className="flex flex-col gap-lg rounded-2xl bg-card p-lg shadow-elevation-1-card">
      <div className="flex flex-wrap items-start gap-base">
        <PersonAvatar name={c.full_name} url={c.avatar_url} className="h-14 w-14" />
        <div className="flex min-w-0 flex-1 flex-col gap-xs">
          <h1 id="companion-name" className="flex flex-wrap items-center gap-md text-heading-h2-20 font-semibold text-primary">
            {c.full_name}
            <StatusChip enumName="AgencyCompanionStatus" value={rel.status} withIcon className="text-body-s-13" />
          </h1>
          <p className="text-body-s-13 text-secondary">{contact}</p>
          {rel.status_reason && <p className="text-body-s-13 text-secondary">{t('statusReason', { reason: rel.status_reason })}</p>}
        </div>
        <div className="flex flex-wrap gap-sm">
          {rel.status === 'active' && (
            <Button variant="destructive" onClick={() => setSuspending(true)}>
              {t('suspend')}
            </Button>
          )}
          {(rel.status === 'suspended' || rel.status === 'inactive') && <Button onClick={() => setReactivating(true)}>{t('reactivate')}</Button>}
          {rel.status === 'invited' && <p className="max-w-xs text-body-s-13 text-secondary">{t('invitedNote')}</p>}
          <Button variant="secondary" className="border-status-danger-fg text-status-danger-fg" onClick={() => setDeleting(true)}>
            {t('delete')}
          </Button>
        </div>
      </div>
      <dl className="flex flex-wrap gap-2xl border-t pt-lg">
        <Stat value={String(rel.completed_booking_count)} label={t('statCompleted')} />
        <Stat value={rel.rating.average === null ? '—' : rel.rating.average.toFixed(1)} label={t('statRating')} />
        <Stat value={t('visits', { count: rel.upcoming_booking_count })} label={t('statUpcoming')} />
        <Stat value={docsLabel} label={t('statDocuments')} />
      </dl>
      <SuspendDialog rel={rel} open={suspending} onOpenChange={setSuspending} />
      <ReactivateDialog rel={rel} open={reactivating} onOpenChange={setReactivating} />
      <DeleteCompanionDialog rel={rel} open={deleting} onOpenChange={setDeleting} onDeleted={() => router.push(routes.agencyCompanions)} />
    </div>
  );
}

function ProfileDetails({ rel }: { rel: AgencyCompanion }) {
  const t = useTranslations('agency.profile');
  const locale = useLocale() as AppLocale;
  const languageName = useLanguageName();
  const [editing, setEditing] = React.useState(false);
  const c = rel.companion;
  const list = (items: readonly string[]) => (items.length ? formatList(items, locale) : t('none'));
  return (
    <div className="grid items-start gap-lg lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="flex min-w-0 flex-col gap-lg">
        <SectionCard titleId="about-title" title={t('about')}>
          <p className="text-body-m-14 text-secondary">{c.bio || t('none')}</p>
          <dl className="grid gap-md sm:grid-cols-[10rem_1fr]">
            <Row label={t('experience')} value={c.years_experience === null ? c.experience || t('none') : t('yearsAsCompanion', { count: c.years_experience })} />
            {c.years_experience !== null && c.experience && <Row label={t('background')} value={c.experience} />}
            <Row label={t('languages')} value={list(c.languages.map(languageName))} />
            <Row label={t('skills')} value={list(c.skills)} />
          </dl>
        </SectionCard>
        <SectionCard titleId="qualifications-title" title={t('qualifications')}>
          {c.qualifications.length === 0 ? (
            <p className="text-body-m-14 text-secondary">{t('none')}</p>
          ) : (
            <ul className="flex flex-col">
              {c.qualifications.map((q) => (
                <li key={q} className="border-b py-md text-body-m-14 font-medium text-primary last:border-b-0">
                  {q}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
      <div className="flex min-w-0 flex-col gap-lg">
        <SectionCard
          titleId="eligibility-title"
          title={t('eligibility')}
          action={
            <button type="button" onClick={() => setEditing(true)} className={cn('min-h-11 rounded-sm px-xs text-body-s-13 font-medium text-brand hover:underline', focusRing)} aria-label={t('editEligibility')}>
              {t('edit')}
            </button>
          }
        >
          {rel.eligible_services.length === 0 ? (
            <p className="text-body-s-13 text-secondary">{t('noEligibility')}</p>
          ) : (
            <ul className="flex flex-wrap gap-sm">
              {rel.eligible_services.map((s) => (
                <li key={s.id} className="inline-flex items-center gap-xs rounded-full bg-action-primary px-md py-xs text-caption-12 font-medium text-on-brand">
                  <Check aria-hidden className="h-3.5 w-3.5" />
                  {s.name}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        <SectionCard titleId="account-title" title={t('account')}>
          <dl className="grid grid-cols-[7rem_1fr] items-center gap-md">
            <dt className="text-body-s-13 text-secondary">{t('status')}</dt>
            <dd>
              <StatusChip enumName="AgencyCompanionStatus" value={rel.status} withIcon />
            </dd>
            <dt className="text-body-s-13 text-secondary">{t('invited')}</dt>
            <dd className="text-body-m-14 font-medium text-primary">{formatDateET(rel.invited_at, locale)}</dd>
            <dt className="text-body-s-13 text-secondary">{t('activatedLabel')}</dt>
            <dd className="text-body-m-14 font-medium text-primary">{rel.activated_at ? formatDateET(rel.activated_at, locale) : '—'}</dd>
          </dl>
        </SectionCard>
      </div>
      {editing && <EligibilityDialog rel={rel} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-body-s-13 text-secondary">{label}</dt>
      <dd className="text-body-m-14 font-medium text-primary">{value}</dd>
    </>
  );
}

/** G-13 "Edit" service eligibility: PUT /agency/companions/{id}/services with this agency's services. */
function EligibilityDialog({ rel, onClose }: { rel: AgencyCompanion; onClose: () => void }) {
  const t = useTranslations('agency.profile');
  const errors = useTranslations('errors');
  const services = useAgencyServices({ page: 1, perPage: 100 });
  const [chosen, setChosen] = React.useState<Set<string>>(() => new Set(rel.eligible_services.map((s) => s.id)));
  const [error, setError] = React.useState<string | null>(null);
  const save = useAgencyMutation((ids: string[]) => agencyRepository.setCompanionServices(rel.companion.id, ids), () => t('eligibilitySaved', { name: rel.companion.full_name }));
  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={t('eligibilityTitle', { name: rel.companion.full_name })} description={t('eligibilityBody')}>
      <div className="flex flex-col gap-base">
        {services.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : services.isError ? (
          <ErrorState error={services.error} onRetry={() => void services.refetch()} />
        ) : (
          <fieldset className="flex flex-col gap-xs">
            <legend className="sr-only">{t('eligibility')}</legend>
            {services.data.data.map((s) => (
              <label key={s.id} className="flex min-h-11 cursor-pointer items-center gap-md rounded-md px-sm hover:bg-subtle">
                <input type="checkbox" checked={chosen.has(s.id)} onChange={() => toggle(s.id)} className="h-4 w-4 accent-rose-500" />
                <span className="text-body-m-14 text-primary">{s.name}</span>
              </label>
            ))}
          </fieldset>
        )}
        {error && (
          <p role="alert" className="text-body-s-13 text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="secondary" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            isLoading={save.isPending}
            onClick={() => {
              setError(null);
              save.mutate([...chosen], { onSuccess: onClose, onError: (e) => setError(isApiError(e) && e.code === 'CONFLICT' ? t('changedMeanwhile') : errors('SERVER_ERROR')) });
            }}
          >
            {t('save')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
