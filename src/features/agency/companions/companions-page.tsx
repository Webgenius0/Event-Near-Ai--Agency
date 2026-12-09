'use client';

import * as React from 'react';
import { AlertTriangle, Mail, MailPlus, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { InitialsAvatar, PageHeader, Pagination, PersonAvatar, UnderlineTabs } from '@/components/dashboard';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { RowMenu } from '@/components/dashboard/row-menu';
import type { RowMenuItem } from '@/components/dashboard/row-menu';
import { DataTable, downloadBlob, tableResult, toListQuery, useTableState } from '@/components/data-table';
import type { Column } from '@/components/data-table';
import { Button, buttonClasses } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { StatusChip } from '@/components/ui/status-chip';
import type { ChipEnum } from '@/components/ui/status-chip';
import { agencyCompanionPath, routes } from '@/config/routes';
import { env } from '@/config/env';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AgencyCompanion, Invitation } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { formatDayET, formatList } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyCompanions, useAgencyMutation, useAgencyServices, useInvitations, useStripeAccount } from '../hooks';
import { DeleteCompanionDialog, ReactivateDialog, SuspendDialog } from './companion-dialogs';
import { InviteDialog } from './invite-dialog';
import { useLanguageName } from './language-name';

type Tab = 'all' | 'active' | 'invitations' | 'suspended';
const TABS: readonly Tab[] = ['all', 'active', 'invitations', 'suspended'];
const isTab = (v: string | null): v is Tab => v !== null && (TABS as readonly string[]).includes(v);

/** G-08 companions · G-09 invite → G-10 sent · G-11 pending invitations · G-12 resend confirm · G-16 reactivate · G-20 empty. */
export function CompanionsPage() {
  const t = useTranslations('agency.companions');
  const params = useSearchParams();
  // ?invite=1 opens the invite form (G-06 overview "Invite companion"); ?tab= opens a tab.
  const [inviting, setInviting] = React.useState(params.get('invite') === '1');
  const fromUrl = params.get('tab');
  const [tab, setTab] = React.useState<Tab>(isTab(fromUrl) ? fromUrl : 'all');
  const all = useAgencyCompanions({ page: 1, perPage: 1 });
  const active = useAgencyCompanions({ page: 1, perPage: 1, filter: { status: 'active' } });
  const suspended = useAgencyCompanions({ page: 1, perPage: 1, filter: { status: 'suspended' } });
  const pending = useInvitations({ page: 1, perPage: 1, filter: { status: 'pending' } });
  const stripe = useStripeAccount();
  const stripeMissing = env.dataSource === 'api' && !stripe.isPending && stripe.data !== undefined && stripe.data.status !== 'enabled' && !stripe.data.charges_enabled;
  const total = all.data?.meta.total;
  const pendingTotal = pending.data?.meta.total;
  const noCompanions = total === 0 && pendingTotal === 0;

  const subtitle = tab === 'invitations' ? t('invitationsSubtitle') : total === undefined || pendingTotal === undefined ? undefined : t('subtitle', { count: total, pending: pendingTotal });
  const inviteButton = (
    <Button onClick={() => setInviting(true)} disabled={stripeMissing}>
      <UserPlus aria-hidden className="h-4 w-4" />
      {t('invite')}
    </Button>
  );

  return (
    <section className="flex flex-col gap-xl" aria-labelledby="companions-title">
      <PageHeader titleId="companions-title" title={tab === 'invitations' ? t('invitationsTitle') : t('title')} subtitle={subtitle} actions={inviteButton} />
      {stripeMissing && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-md rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-base py-md text-amber-900">
          <div className="flex items-start gap-sm">
            <AlertTriangle aria-hidden className="mt-2xs h-4 w-4 shrink-0 text-amber-600" />
            <div className="flex flex-col gap-2xs">
              <p className="text-body-m-14 font-medium text-amber-900">{t('stripeRequiredTitle')}</p>
              <p className="text-body-s-13 text-amber-800/90">{t('stripeRequiredBody')}</p>
            </div>
          </div>
          <Link href={`${routes.agencyPayments}?tab=stripe`} className={buttonClasses({ variant: 'secondary' })}>
            {t('stripeRequiredAction')}
          </Link>
        </div>
      )}
      {total === undefined || pendingTotal === undefined ? (
        all.isError || pending.isError ? (
          <ErrorState error={all.error ?? pending.error} onRetry={() => void Promise.all([all.refetch(), pending.refetch()])} />
        ) : (
          // Wait for both counts so a new agency doesn't flash the tabs before the G-20 empty card.
          <Skeleton className="h-64 w-full rounded-2xl" />
        )
      ) : noCompanions ? (
        // G-20: nothing yet — one card with the invite action.
        <div className="rounded-2xl bg-card shadow-elevation-1-card">
          <EmptyState icon={Users} title={t('emptyTitle')} body={t('emptyBody')} action={{ label: t('invite'), onClick: () => setInviting(true) }} />
        </div>
      ) : (
        <>
          <UnderlineTabs
            label={t('views')}
            value={tab}
            onChange={(id) => setTab(id as Tab)}
            items={[
              { id: 'all', label: t('tabAll'), count: total },
              { id: 'active', label: t('tabActive'), count: active.data?.meta.total },
              { id: 'invitations', label: t('tabInvitations'), count: pendingTotal },
              { id: 'suspended', label: t('tabSuspended'), count: suspended.data?.meta.total },
            ]}
          />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === 'invitations' ? <InvitationsList onInvite={() => setInviting(true)} /> : <CompanionsTable key={tab} status={tab === 'all' ? null : tab} onInvite={() => setInviting(true)} />}
          </div>
        </>
      )}
      <InviteDialog open={inviting && !stripeMissing} onOpenChange={setInviting} onSent={() => setTab('invitations')} />
    </section>
  );
}

/** Document summary chip: anything to review first, then expired, rejected, missing; otherwise approved. */
function documentChip(d: AgencyCompanion['documents']): { enumName: ChipEnum; value: string } {
  const value = d.under_review > 0 ? 'under_review' : d.expired > 0 ? 'expired' : d.rejected > 0 ? 'rejected' : d.missing > 0 ? 'missing' : 'approved';
  return { enumName: 'DocumentStatus', value };
}


function CompanionsTable({ status, onInvite }: { status: 'active' | 'suspended' | null; onInvite: () => void }) {
  const t = useTranslations('agency.companions');
  const locale = useLocale() as AppLocale;
  const languageName = useLanguageName();
  const table = useTableState({ sort: 'name' });
  const query = React.useMemo(() => {
    const q = toListQuery(table.state);
    return status ? { ...q, filter: { ...q.filter, status } } : q;
  }, [table.state, status]);
  const companions = useAgencyCompanions(query);
  const services = useAgencyServices({ page: 1, perPage: 100 });
  const [suspending, setSuspending] = React.useState<AgencyCompanion | null>(null);
  const [reactivating, setReactivating] = React.useState<AgencyCompanion | null>(null);
  const [deleting, setDeleting] = React.useState<AgencyCompanion | null>(null);

  const columns = React.useMemo<Column<AgencyCompanion>[]>(
    () => [
      {
        id: 'companion',
        header: t('name'),
        cell: (r) => (
          <span className="flex items-center gap-md">
            <PersonAvatar name={r.companion.full_name} url={r.companion.avatar_url} />
            <span className="flex min-w-0 flex-col">
              <span className="font-medium text-primary">{r.companion.full_name}</span>
              <span className="text-caption-12 text-secondary">{r.companion.email}</span>
            </span>
          </span>
        ),
      },
      {
        id: 'services',
        header: t('services'),
        cell: (r) =>
          r.eligible_services.length ? (
            <span className="flex max-w-64 flex-col">
              <span className="line-clamp-2" title={formatList(r.eligible_services.map((s) => s.name), locale)}>
                {formatList(r.eligible_services.map((s) => s.name), locale)}
              </span>
              <span className="text-caption-12 text-secondary">{t('serviceCount', { count: r.eligible_services.length })}</span>
            </span>
          ) : (
            <span className="flex flex-col">
              <span aria-hidden>—</span>
              <span className="text-caption-12 text-secondary">{t('notSet')}</span>
            </span>
          ),
      },
      { id: 'languages', header: t('languages'), cell: (r) => (r.companion.languages.length ? formatList(r.companion.languages.map(languageName), locale) : '—') },
      { id: 'documents', header: t('documents'), cell: (r) => <StatusChip {...documentChip(r.documents)} withIcon /> },
      { id: 'upcoming', header: t('upcoming'), cell: (r) => t('visits', { count: r.upcoming_booking_count }) },
      { id: 'status', header: t('status'), cell: (r) => <StatusChip enumName="AgencyCompanionStatus" value={r.status} withIcon /> },
      {
        id: 'actions',
        header: t('actions'),
        className: 'w-28 text-right',
        cell: (r) => {
          const items: RowMenuItem[] = [{ label: t('viewProfile'), href: agencyCompanionPath(r.companion.id) }];
          if (r.status === 'active') items.push({ label: t('suspend'), onSelect: () => setSuspending(r), danger: true });
          if (r.status === 'suspended' || r.status === 'inactive') items.push({ label: t('reactivate'), onSelect: () => setReactivating(r) });
          items.push({ label: t('delete'), onSelect: () => setDeleting(r), danger: true });
          return (
            <span className="flex items-center justify-end gap-xs">
              <Link href={agencyCompanionPath(r.companion.id)} aria-label={t('viewFor', { name: r.companion.full_name })} className={cn('rounded-sm px-xs font-medium text-brand hover:underline', focusRing)}>
                {t('view')}
              </Link>
              <RowMenu label={t('moreFor', { name: r.companion.full_name })} items={items} />
            </span>
          );
        },
      },
    ],
    [t, languageName, locale],
  );

  return (
    <>
      <DataTable
        variant="dashboard"
        caption={t('tableCaption')}
        columns={columns}
        rowKey={(r) => r.companion.id}
        table={table}
        result={tableResult(companions)}
        searchPlaceholder={t('searchPlaceholder')}
        filters={[{ id: 'service_id', label: t('serviceFilter'), allLabel: t('allServices'), options: (services.data?.data ?? []).map((s) => ({ value: s.id, label: s.name })) }]}
        onExport={async () => {
          const { blob, filename } = await agencyRepository.exportCsv('companions', query);
          downloadBlob(blob, filename);
        }}
        summary={({ from, to, total }) => t('showing', { from, to, total })}
        empty={{ icon: Users, title: t('emptyTitle'), body: t('emptyBody'), action: { label: t('invite'), onClick: onInvite } }}
        noMatch={{ title: t('noMatchTitle'), body: t('noMatchBody') }}
      />
      {suspending && <SuspendDialog rel={suspending} open onOpenChange={(open) => !open && setSuspending(null)} />}
      {reactivating && <ReactivateDialog rel={reactivating} open onOpenChange={(open) => !open && setReactivating(null)} />}
      {deleting && <DeleteCompanionDialog rel={deleting} open onOpenChange={(open) => !open && setDeleting(null)} />}
    </>
  );
}

const INVITATIONS_PER_PAGE = 20;

/** Invitation status → the chip the frame shows (pending = Invited, expired = Inactive, accepted = Active). */
function invitationChip(status: Invitation['status']): { enumName: ChipEnum; value: string } {
  if (status === 'pending') return { enumName: 'AgencyCompanionStatus', value: 'invited' };
  if (status === 'accepted') return { enumName: 'AgencyCompanionStatus', value: 'active' };
  if (status === 'expired') return { enumName: 'AgencyCompanionStatus', value: 'inactive' };
  return { enumName: 'InvitationStatus', value: status };
}

/** G-11 pending invitations (server order): sent / expiry line, chip, Resend (G-12 confirm) · Revoke · View profile. */
function InvitationsList({ onInvite }: { onInvite: () => void }) {
  const t = useTranslations('agency.invitations');
  const locale = useLocale() as AppLocale;
  const errors = useTranslations('errors');
  const [page, setPage] = React.useState(1);
  const list = useInvitations({ page, perPage: INVITATIONS_PER_PAGE });
  const [resending, setResending] = React.useState<Invitation | null>(null);
  const [revoking, setRevoking] = React.useState<Invitation | null>(null);
  const [dialogError, setDialogError] = React.useState<string | null>(null);
  const resend = useAgencyMutation((id: string) => agencyRepository.resendInvitation(id), (inv) => t('resent', { email: inv.email }));
  const revoke = useAgencyMutation((id: string) => agencyRepository.revokeInvitation(id), (inv) => t('withdrawn', { email: inv.email }));
  const failMessage = (error: unknown) => (isApiError(error) && error.code === 'CONFLICT' ? t('changedMeanwhile') : errors('SERVER_ERROR'));

  const nowMs = clientNow();
  const line = (i: Invitation) => {
    if (i.status === 'accepted' && i.responded_at) return t('activatedOn', { date: formatDayET(i.responded_at, locale) });
    if (i.status === 'expired') return t('expiredOn', { date: formatDayET(i.expires_at, locale) });
    if (i.status === 'pending') {
      const days = Math.max(0, Math.ceil((Date.parse(i.expires_at) - nowMs) / 86_400_000));
      return t('sentExpires', { date: formatDayET(i.invited_at, locale), days });
    }
    return t('sentOn', { date: formatDayET(i.invited_at, locale) });
  };

  if (list.isPending) return <Skeleton className="h-48 w-full rounded-2xl" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  if (list.data.data.length === 0) {
    return (
      <div className="rounded-2xl bg-card shadow-elevation-1-card">
        <EmptyState icon={MailPlus} title={t('emptyTitle')} body={t('emptyBody')} action={{ label: t('inviteAction'), onClick: onInvite }} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-lg">
      <ul aria-label={t('tableCaption')} className="flex flex-col rounded-2xl bg-card shadow-elevation-1-card">
        {list.data.data.map((i) => {
          const name = i.full_name ?? i.email;
          const canResend = i.status === 'pending' || i.status === 'expired';
          return (
            <li key={i.id} className="flex flex-wrap items-center gap-md border-b px-lg py-md last:border-b-0">
              <InitialsAvatar name={name} size="lg" className="h-9 w-9" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body-m-14 font-medium text-primary">{name}</span>
                <span className="truncate text-caption-12 text-secondary">{i.full_name ? i.email : i.existing_account ? t('existingAccount') : ''}</span>
              </span>
              <span className="text-body-s-13 text-secondary">{line(i)}</span>
              <StatusChip {...invitationChip(i.status)} withIcon />
              <span className="flex items-center gap-xs">
                {canResend && (
                  <Button variant="ghost" size="sm" className="text-brand" aria-label={t('resendFor', { email: i.email })} onClick={() => setResending(i)}>
                    {t('resendShort')}
                  </Button>
                )}
                {i.status === 'pending' && (
                  <Button variant="ghost" size="sm" className="text-brand" aria-label={t('withdrawFor', { email: i.email })} onClick={() => setRevoking(i)}>
                    {t('revoke')}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {list.data.meta.total > INVITATIONS_PER_PAGE && <Pagination page={page} perPage={INVITATIONS_PER_PAGE} total={list.data.meta.total} onPage={setPage} />}

      <ConfirmDialog
        open={resending !== null}
        onOpenChange={(open) => {
          if (!open) {
            setResending(null);
            setDialogError(null);
          }
        }}
        icon={Mail}
        tone="success"
        title={t('resendTitle', { name: resending?.full_name ?? resending?.email ?? '' })}
        body={t('resendBody', { email: resending?.email ?? '' })}
        confirmLabel={t('resend')}
        cancelLabel={t('cancel')}
        busy={resend.isPending}
        error={dialogError}
        onConfirm={() => {
          if (!resending) return;
          resend.mutate(resending.id, { onSuccess: () => setResending(null), onError: (e) => setDialogError(failMessage(e)) });
        }}
      />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRevoking(null);
            setDialogError(null);
          }
        }}
        icon={MailPlus}
        tone="danger"
        title={t('withdrawTitle')}
        body={t('withdrawBody', { email: revoking?.email ?? '' })}
        confirmLabel={t('withdrawConfirm')}
        cancelLabel={t('keep')}
        destructive
        busy={revoke.isPending}
        error={dialogError}
        onConfirm={() => {
          if (!revoking) return;
          revoke.mutate(revoking.id, { onSuccess: () => setRevoking(null), onError: (e) => setDialogError(failMessage(e)) });
        }}
      />
    </div>
  );
}
