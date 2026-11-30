'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, MapPin, MessageSquare, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { InfoBanner, PageHeader, PersonAvatar, SectionCard, UnderlineTabs, useBreadcrumb } from '@/components/dashboard';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, NotFoundState, isNotFound } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import { agencyConversationPath, routes } from '@/config/routes';
import { queryKeys } from '@/lib/api/query-keys';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AgencyFamily, Booking } from '@/lib/api/types';
import { formatDayET, formatMonthYearET, formatPhoneUS, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useSessionStore } from '@/stores/session.store';
import { useAgencyFamily, useFamilyConversations } from '../hooks';
import { BookingHistory } from '../shared/booking-history';

type Tab = 'profile' | 'recipients' | 'bookings' | 'messages';
const TABS: readonly Tab[] = ['profile', 'recipients', 'bookings', 'messages'];
const isTab = (v: string | null): v is Tab => v !== null && (TABS as readonly string[]).includes(v);
const PAGE_SIZE = 20;
/** Bounded per family and agency: one page covers the bookings that give each recipient's address / instructions. */
const RECENT_BOOKINGS = { page: 1, perPage: 100, sort: '-starts_at' } as const;

function useFamilyBookings(familyId: string, query: { page: number; perPage: number; sort?: string; filter?: Record<string, string> }) {
  const user = useSessionStore((s) => s.user);
  return useQuery({
    queryKey: [...queryKeys.agency(user, 'family', familyId, 'bookings'), query],
    queryFn: ({ signal }) => agencyRepository.familyBookings(familyId, query, signal),
    enabled: Boolean(user),
  });
}

/**
 * G-22 family profile · G-23 recipient information (only people of this agency's bookings) · G-24 booking history ·
 * G-25 communication. A family who never booked this agency → Not found (ISO-A).
 */
export function FamilyDetails({ familyId }: { familyId: string }) {
  const t = useTranslations('agency.family');
  const nav = useTranslations('nav');
  const router = useRouter();
  const fromUrl = useSearchParams().get('tab');
  const family = useAgencyFamily(familyId);
  const [tab, setTab] = React.useState<Tab>(isTab(fromUrl) ? fromUrl : 'profile');
  const [recipientId, setRecipientId] = React.useState<string | null>(null);
  const agency = useSessionStore((s) => s.user?.agency?.name ?? '');
  useBreadcrumb(family.data ? [{ label: nav('families'), href: routes.agencyFamilies }, { label: family.data.family.full_name }] : null);

  if (family.isPending) {
    return (
      <div aria-busy className="flex flex-col gap-base">
        <p className="sr-only" role="status">
          {t('loading')}
        </p>
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }
  if (family.isError) {
    return isNotFound(family.error) ? (
      <NotFoundState backLabel={t('backToFamilies')} onBack={() => router.push(routes.agencyFamilies)} />
    ) : (
      <ErrorState error={family.error} onRetry={() => void family.refetch()} />
    );
  }
  const f = family.data;
  const recipient = tab === 'recipients' ? (f.recipients.find((r) => r.id === recipientId) ?? (f.recipients.length === 1 ? f.recipients[0] : undefined)) : undefined;
  const subtitle =
    tab === 'bookings' ? t('bookingsSubtitle', { agency }) : tab === 'messages' ? t('messagesSubtitle') : undefined;
  const selectTab = (id: string) => {
    setTab(id as Tab);
    setRecipientId(null);
  };

  return (
    <section className="flex flex-col gap-xl" aria-labelledby="family-name">
      {tab === 'profile' ? (
        <HeaderCard family={f} onMessage={() => selectTab('messages')} />
      ) : recipient ? (
        <RecipientTitle family={f} recipientId={recipient.id} />
      ) : (
        <PageHeader titleId="family-name" title={f.family.full_name} subtitle={subtitle} />
      )}
      {tab === 'profile' && <InfoBanner title={t('isolationTitle')} body={t('isolationBody')} />}
      <UnderlineTabs
        label={t('sections')}
        value={tab}
        onChange={selectTab}
        items={[
          { id: 'profile', label: t('tabProfile') },
          { id: 'recipients', label: t('tabRecipients') },
          { id: 'bookings', label: t('tabBookings') },
          { id: 'messages', label: t('tabMessages') },
        ]}
      />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'profile' && <ProfilePanel family={f} onRecipients={() => selectTab('recipients')} />}
        {tab === 'recipients' && (recipient ? <RecipientPanel familyId={familyId} recipientId={recipient.id} onBack={f.recipients.length > 1 ? () => setRecipientId(null) : undefined} /> : <RecipientList family={f} onOpen={setRecipientId} />)}
        {tab === 'bookings' && <FamilyBookings familyId={familyId} />}
        {tab === 'messages' && <Messages familyId={familyId} />}
      </div>
    </section>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-caption-12 text-secondary">{label}</dt>
      <dd className="text-heading-h3-18 font-semibold text-primary">{value}</dd>
    </div>
  );
}

/** G-22 header card: photo, name, contact line, Message (→ Communication), and the four numbers. */
function HeaderCard({ family, onMessage }: { family: AgencyFamily; onMessage: () => void }) {
  const t = useTranslations('agency.family');
  const locale = useLocale() as AppLocale;
  const cancelled = useFamilyBookings(family.family.id, { page: 1, perPage: 1, filter: { status: 'cancelled' } });
  const c = family.family;
  const contact = [c.email, c.phone ? formatPhoneUS(c.phone) : null, t('firstBooking', { date: formatMonthYearET(family.first_booking_at, locale) })].filter(Boolean).join(' · ');
  return (
    <div className="flex flex-col gap-lg rounded-2xl bg-card p-lg shadow-elevation-1-card">
      <div className="flex flex-wrap items-start gap-base">
        <PersonAvatar name={c.full_name} url={c.avatar_url} className="h-14 w-14" />
        <div className="flex min-w-0 flex-1 flex-col gap-xs">
          <h1 id="family-name" className="text-heading-h2-20 font-semibold text-primary">
            {c.full_name}
          </h1>
          <p className="text-body-s-13 text-secondary">{contact}</p>
        </div>
        <Button variant="secondary" className="border-brand text-brand" onClick={onMessage}>
          <MessageSquare aria-hidden className="h-4 w-4" />
          {t('message')}
        </Button>
      </div>
      <dl className="flex flex-wrap gap-2xl border-t pt-lg">
        <Stat value={family.booking_count} label={t('statBookings')} />
        <Stat value={family.upcoming_booking_count} label={t('statUpcoming')} />
        <Stat value={cancelled.data?.meta.total ?? '—'} label={t('statCancelled')} />
        <Stat value={family.recipients.length} label={t('statRecipients')} />
      </dl>
    </div>
  );
}

/** Latest booking per recipient (this agency's only): address, access notes and service instructions come from it. */
function useLatestBookingByRecipient(familyId: string) {
  const bookings = useFamilyBookings(familyId, RECENT_BOOKINGS);
  const byRecipient = React.useMemo(() => {
    const map = new Map<string, Booking>();
    for (const b of bookings.data?.data ?? []) if (!map.has(b.recipient.id)) map.set(b.recipient.id, b);
    return map;
  }, [bookings.data]);
  return { bookings, byRecipient };
}

function addressLine(b: Booking): string {
  return [b.address.line1, b.address.line2].filter(Boolean).join(', ');
}

function ProfilePanel({ family, onRecipients }: { family: AgencyFamily; onRecipients: () => void }) {
  const t = useTranslations('agency.family');
  const status = useTranslations('status');
  const { byRecipient } = useLatestBookingByRecipient(family.family.id);
  const c = family.family;
  return (
    <div className="grid items-start gap-lg lg:grid-cols-2">
      <SectionCard titleId="contact-title" title={t('contact')}>
        <dl className="grid grid-cols-[7rem_1fr] gap-md">
          <dt className="text-body-s-13 text-secondary">{t('name')}</dt>
          <dd className="text-body-m-14 font-medium text-primary">{c.full_name}</dd>
          <dt className="text-body-s-13 text-secondary">{t('email')}</dt>
          <dd className="break-all text-body-m-14 font-medium text-primary">{c.email ?? '—'}</dd>
          <dt className="text-body-s-13 text-secondary">{t('phone')}</dt>
          <dd className="text-body-m-14 font-medium text-primary">{c.phone ? formatPhoneUS(c.phone) : '—'}</dd>
        </dl>
      </SectionCard>
      <SectionCard
        titleId="recipients-booked-title"
        title={t('recipientsBooked')}
        action={
          <button type="button" onClick={onRecipients} className={cn('min-h-11 rounded-sm px-xs text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
            {t('view')}
          </button>
        }
      >
        {family.recipients.length === 0 ? (
          <p className="text-body-s-13 text-secondary">{t('noRecipientsBody')}</p>
        ) : (
          <ul className="flex flex-col gap-md">
            {family.recipients.map((r) => {
              const b = byRecipient.get(r.id);
              return (
                <li key={r.id} className="flex items-center gap-md">
                  <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-icon-brand">
                    <UserRound className="h-4 w-4" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-body-m-14 font-medium text-primary">{r.full_name}</span>
                    <span className="text-caption-12 text-secondary">{[status(`Relationship.${r.relationship}`), b ? addressLine(b) : null].filter(Boolean).join(' · ')}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

function RecipientTitle({ family, recipientId }: { family: AgencyFamily; recipientId: string }) {
  const t = useTranslations('agency.family');
  const status = useTranslations('status');
  const r = family.recipients.find((x) => x.id === recipientId)!;
  return <PageHeader titleId="family-name" title={r.full_name} subtitle={t('recipientOf', { relationship: status(`Relationship.${r.relationship}`), family: family.family.full_name })} />;
}

function RecipientList({ family, onOpen }: { family: AgencyFamily; onOpen: (id: string) => void }) {
  const t = useTranslations('agency.family');
  const status = useTranslations('status');
  if (family.recipients.length === 0) return <EmptyState icon={UserRound} title={t('noRecipientsTitle')} body={t('noRecipientsBody')} />;
  return (
    <ul className="flex flex-col rounded-2xl bg-card shadow-elevation-1-card">
      {family.recipients.map((r) => (
        <li key={r.id} className="border-b last:border-b-0">
          <button type="button" onClick={() => onOpen(r.id)} className={cn('flex min-h-14 w-full items-center gap-md px-lg py-md text-left hover:bg-muted', focusRing)}>
            <span aria-hidden className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand-subtle text-icon-brand">
              <UserRound className="h-4 w-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-body-m-14 font-medium text-primary">{r.full_name}</span>
              <span className="text-caption-12 text-secondary">{status(`Relationship.${r.relationship}`)}</span>
            </span>
            <ChevronRight aria-hidden className="h-4 w-4 text-icon-default" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** G-23: details shared through this agency's bookings — relationship, visit address + access notes, service instructions. */
function RecipientPanel({ familyId, recipientId, onBack }: { familyId: string; recipientId: string; onBack?: () => void }) {
  const t = useTranslations('agency.family');
  const status = useTranslations('status');
  const { bookings, byRecipient } = useLatestBookingByRecipient(familyId);
  if (bookings.isPending) return <Skeleton className="h-64 w-full rounded-2xl" />;
  if (bookings.isError) return <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} />;
  const b = byRecipient.get(recipientId);
  if (!b) return <EmptyState icon={UserRound} title={t('noRecipientsTitle')} body={t('noRecipientsBody')} />;
  const r = b.recipient;
  return (
    <div className="flex flex-col gap-lg">
      {onBack && (
        <button type="button" onClick={onBack} className={cn('min-h-11 self-start rounded-sm text-body-s-13 font-medium text-brand hover:underline', focusRing)}>
          {t('allRecipients')}
        </button>
      )}
      <div className="grid items-start gap-lg lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-lg">
          <SectionCard titleId="recipient-title" title={t('recipient')}>
            <dl className="grid grid-cols-[7rem_1fr] gap-md">
              <dt className="text-body-s-13 text-secondary">{t('name')}</dt>
              <dd className="text-body-m-14 font-medium text-primary">{r.full_name}</dd>
              <dt className="text-body-s-13 text-secondary">{t('relationship')}</dt>
              <dd className="text-body-m-14 font-medium text-primary">{status(`Relationship.${r.relationship}`)}</dd>
            </dl>
          </SectionCard>
          <SectionCard titleId="address-title" title={t('visitAddress')}>
            <dl className="grid grid-cols-[7rem_1fr] gap-md">
              <dt className="text-body-s-13 text-secondary">{t('address')}</dt>
              <dd className="text-body-m-14 font-medium text-primary">{addressLine(b)}</dd>
              <dt className="text-body-s-13 text-secondary">{t('city')}</dt>
              <dd className="text-body-m-14 font-medium text-primary">{`${b.address.city}, ${b.address.state} ${b.address.zip_code}`}</dd>
              <dt className="text-body-s-13 text-secondary">{t('access')}</dt>
              <dd className="text-body-m-14 font-medium text-primary">{b.address.access_notes ?? '—'}</dd>
            </dl>
            <div className="flex min-h-40 flex-col items-center justify-center gap-xs rounded-md border bg-muted">
              <MapPin aria-hidden className="h-5 w-5 text-icon-brand" />
              <p className="text-caption-12 text-secondary">{t('mapPending')}</p>
            </div>
          </SectionCard>
        </div>
        <div className="flex min-w-0 flex-col gap-lg">
          <SectionCard titleId="instructions-title" title={t('instructions')}>
            <p className="text-body-m-14 text-secondary">{b.special_instructions || t('noInstructions')}</p>
          </SectionCard>
          <InfoBanner title={t('sharedTitle')} body={t('sharedBody')} />
        </div>
      </div>
    </div>
  );
}

function FamilyBookings({ familyId }: { familyId: string }) {
  const t = useTranslations('agency.history');
  const user = useSessionStore((s) => s.user);
  return <BookingHistory queryKey={queryKeys.agency(user, 'family', familyId, 'history')} fetchPage={(query, signal) => agencyRepository.familyBookings(familyId, query, signal)} emptyBody={t('familyEmptyBody')} />;
}

/** G-25: one conversation per booking — reference · service · day, the last message, the booking status. */
function Messages({ familyId }: { familyId: string }) {
  const t = useTranslations('agency.family');
  const locale = useLocale() as AppLocale;
  const [page, setPage] = React.useState(1);
  const conversations = useFamilyConversations(familyId, { page, perPage: PAGE_SIZE });
  const bookings = useFamilyBookings(familyId, RECENT_BOOKINGS);
  const bookingById = React.useMemo(() => new Map((bookings.data?.data ?? []).map((b) => [b.id, b])), [bookings.data]);

  if (conversations.isPending) return <Skeleton className="h-48 w-full rounded-2xl" />;
  if (conversations.isError) return <ErrorState error={conversations.error} onRetry={() => void conversations.refetch()} />;
  const { data, meta } = conversations.data;
  if (data.length === 0) return <EmptyState icon={MessageSquare} title={t('noMessagesTitle')} body={t('noMessagesBody')} />;

  return (
    <div className="flex flex-col gap-lg">
      <ul className="flex flex-col rounded-2xl bg-card shadow-elevation-1-card">
        {data.map((c) => {
          const b = bookingById.get(c.booking_id);
          const title = [t('bookingRef', { reference: c.booking_reference }), b?.service.name, b ? formatDayET(b.starts_at, locale) : null].filter(Boolean).join(' · ');
          return (
            <li key={c.id} className="border-b last:border-b-0">
              <Link href={agencyConversationPath(c.id)} className={cn('flex items-center gap-md px-lg py-md hover:bg-muted', focusRing)}>
                <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-subtle text-icon-default">
                  <UserRound className="h-4 w-4" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body-m-14 font-medium text-primary">{title}</span>
                  <span className="truncate text-caption-12 text-secondary">
                    {c.last_message ? t('lastMessage', { body: c.last_message.body ?? t('imageOnly'), time: formatTimeET(c.last_message.created_at, locale) }) : t('noMessagesInThread')}
                  </span>
                </span>
                <StatusChip enumName="BookingStatus" value={c.booking_status} withIcon />
              </Link>
            </li>
          );
        })}
      </ul>
      {meta.last_page > 1 && (
        <div className="flex items-center justify-end gap-sm">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t('previousPage')}
          </Button>
          <span className="text-sm text-secondary">{t('pageOf', { page, lastPage: meta.last_page })}</span>
          <Button variant="secondary" size="sm" disabled={page >= meta.last_page} onClick={() => setPage(page + 1)}>
            {t('nextPage')}
          </Button>
        </div>
      )}
    </div>
  );
}
