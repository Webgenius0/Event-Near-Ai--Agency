'use client';

import * as React from 'react';
import { Heart, UserPlus } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { InfoBanner, PageHeader, PersonAvatar, UnderlineTabs } from '@/components/dashboard';
import { RowMenu } from '@/components/dashboard/row-menu';
import { DataTable, downloadBlob, tableResult, toListQuery, useTableState } from '@/components/data-table';
import type { Column } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { agencyFamilyPath } from '@/config/routes';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AgencyFamily } from '@/lib/api/types';
import { formatDateET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useSessionStore } from '@/stores/session.store';
import { useAgencyFamilies, useFamilyInvitations } from '../hooks';
import { FamilyInvitationsList } from './family-invitations-list';
import { InviteFamilyDialog } from './invite-family-dialog';

type Tab = 'families' | 'invitations';

/**
 * G-21 this agency's families (ISO-A) · G-26 empty. ADR-018: families join only by this agency's invitation —
 * Invite family → pending invitation in the Invitations tab → the family appears in Families once they join.
 */
export function FamiliesPage() {
  const t = useTranslations('agency.families');
  const status = useTranslations('status');
  const locale = useLocale() as AppLocale;
  const agency = useSessionStore((s) => s.user?.agency?.name ?? '');
  const table = useTableState({ sort: 'name' });
  const query = React.useMemo(() => toListQuery(table.state), [table.state]);
  const families = useAgencyFamilies(query);
  const total = useAgencyFamilies({ page: 1, perPage: 1 });
  const pending = useFamilyInvitations({ page: 1, perPage: 1, filter: { status: 'pending' } });
  const anyInvitation = useFamilyInvitations({ page: 1, perPage: 1 });
  const initialTab: Tab = useSearchParams().get('tab') === 'invitations' ? 'invitations' : 'families';
  const [tab, setTab] = React.useState<Tab>(initialTab);
  const [inviting, setInviting] = React.useState(false);

  const columns = React.useMemo<Column<AgencyFamily>[]>(
    () => [
      {
        id: 'family',
        header: t('family'),
        cell: (f) => (
          <span className="flex items-center gap-md">
            <PersonAvatar name={f.family.full_name} url={f.family.avatar_url} />
            <span className="flex min-w-0 flex-col">
              <span className="font-medium text-primary">{f.family.full_name}</span>
              {f.family.email && <span className="text-caption-12 text-secondary">{f.family.email}</span>}
            </span>
          </span>
        ),
      },
      {
        id: 'recipients',
        header: t('recipients'),
        cell: (f) => (
          <span className="flex flex-col gap-2xs">
            {f.recipients.slice(0, 2).map((r) => (
              <span key={r.id} className="flex flex-col">
                <span>{r.full_name}</span>
                <span className="text-caption-12 text-secondary">{status(`Relationship.${r.relationship}`)}</span>
              </span>
            ))}
            {f.recipients.length > 2 && <span className="text-caption-12 text-secondary">{t('moreRecipients', { count: f.recipients.length - 2 })}</span>}
          </span>
        ),
      },
      { id: 'bookings', header: t('bookingsWithYou'), cell: (f) => f.booking_count },
      { id: 'last', header: t('lastBooking'), cell: (f) => <span className="whitespace-nowrap">{formatDateET(f.last_booking_at, locale)}</span> },
      { id: 'upcoming', header: t('upcoming'), cell: (f) => f.upcoming_booking_count },
      {
        id: 'actions',
        header: t('actions'),
        className: 'w-28 text-right',
        cell: (f) => (
          <span className="flex items-center justify-end gap-xs">
            <Link href={agencyFamilyPath(f.family.id)} aria-label={t('viewFor', { name: f.family.full_name })} className={cn('rounded-sm px-xs font-medium text-brand hover:underline', focusRing)}>
              {t('view')}
            </Link>
            <RowMenu
              label={t('moreFor', { name: f.family.full_name })}
              items={[
                { label: t('viewFamily'), href: agencyFamilyPath(f.family.id) },
                { label: t('viewBookings'), href: `${agencyFamilyPath(f.family.id)}?tab=bookings` },
                { label: t('viewMessages'), href: `${agencyFamilyPath(f.family.id)}?tab=messages` },
              ]}
            />
          </span>
        ),
      },
    ],
    [t, status, locale],
  );

  const count = total.data?.meta.total;
  const pendingCount = pending.data?.meta.total;
  const invitationCount = anyInvitation.data?.meta.total;
  const loading = count === undefined || pendingCount === undefined || invitationCount === undefined;
  const loadError = total.isError || pending.isError || anyInvitation.isError;
  const inviteButton = (
    <Button onClick={() => setInviting(true)}>
      <UserPlus aria-hidden className="h-4 w-4" />
      {t('invite')}
    </Button>
  );

  return (
    <section className="flex flex-col gap-xl" aria-labelledby="families-title">
      <PageHeader titleId="families-title" title={t('title')} subtitle={count ? t('subtitle', { count, agency }) : undefined} actions={inviteButton} />
      {loading ? (
        loadError ? (
          <ErrorState error={total.error ?? pending.error ?? anyInvitation.error} onRetry={() => void Promise.all([total.refetch(), pending.refetch(), anyInvitation.refetch()])} />
        ) : (
          <Skeleton className="h-64 w-full rounded-2xl" />
        )
      ) : count === 0 && invitationCount === 0 ? (
        // G-26: nothing yet — families join only through this agency's invitation.
        <div className="rounded-2xl bg-card shadow-elevation-1-card">
          <EmptyState icon={Heart} title={t('emptyTitle')} body={t('emptyBody')} action={{ label: t('invite'), onClick: () => setInviting(true) }} />
        </div>
      ) : (
        <>
          <UnderlineTabs
            label={t('views')}
            value={tab}
            onChange={(id) => setTab(id as Tab)}
            items={[
              { id: 'families', label: t('tabFamilies'), count },
              { id: 'invitations', label: t('tabInvitations'), count: pendingCount },
            ]}
          />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-xl">
            {tab === 'invitations' ? (
              <FamilyInvitationsList onInvite={() => setInviting(true)} />
            ) : (
              <>
                <InfoBanner title={t('isolationTitle')} body={t('isolationBody')} />
                <DataTable
                  variant="dashboard"
                  caption={t('tableCaption')}
                  columns={columns}
                  rowKey={(f) => f.family.id}
                  table={table}
                  result={tableResult(families)}
                  searchPlaceholder={t('searchPlaceholder')}
                  onExport={async () => {
                    const { blob, filename } = await agencyRepository.exportCsv('families', query);
                    downloadBlob(blob, filename);
                  }}
                  summary={({ from, to, total: n }) => t('showing', { from, to, total: n })}
                  empty={{ icon: Heart, title: t('emptyTitle'), body: t('emptyBody'), action: { label: t('invite'), onClick: () => setInviting(true) } }}
                  noMatch={{ title: t('noMatchTitle'), body: t('noMatchBody') }}
                />
              </>
            )}
          </div>
        </>
      )}
      <InviteFamilyDialog open={inviting} onOpenChange={setInviting} onSent={() => setTab('invitations')} />
    </section>
  );
}
