'use client';

import * as React from 'react';
import { Ban, CircleCheck, Clock, Mail, MailPlus, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { InitialsAvatar, Pagination } from '@/components/dashboard';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-views';
import { toneClassFor } from '@/components/ui/status-chip';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { FamilyInvitation } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { formatDayET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyMutation, useFamilyInvitations } from '../hooks';

const PER_PAGE = 20;

type Status = FamilyInvitation['status'];
const STATUS_LABEL: Record<Status, 'statusPending' | 'statusAccepted' | 'statusExpired' | 'statusRevoked' | 'statusDeclined'> = {
  pending: 'statusPending',
  accepted: 'statusAccepted',
  expired: 'statusExpired',
  revoked: 'statusRevoked',
  declined: 'statusDeclined',
};
const STATUS_ICON: Record<Status, LucideIcon> = { pending: Clock, accepted: CircleCheck, expired: TriangleAlert, revoked: Ban, declined: Ban };

/** "Invitation pending" chip (ADR-018 walkthrough). */
export function FamilyInvitationChip({ status }: { status: Status }) {
  const t = useTranslations('agency.familyInvitations');
  const Icon = STATUS_ICON[status];
  return (
    <span className={cn('inline-flex items-center gap-xs whitespace-nowrap rounded-full px-sm py-2xs text-sm font-medium', toneClassFor('InvitationStatus', status))}>
      <Icon aria-hidden className="h-3.5 w-3.5 shrink-0" />
      {t(STATUS_LABEL[status])}
    </span>
  );
}

/** Families this agency invited: name, email, sent / expiry line, status chip, Resend · Withdraw. */
export function FamilyInvitationsList({ onInvite }: { onInvite: () => void }) {
  const t = useTranslations('agency.familyInvitations');
  const locale = useLocale() as AppLocale;
  const errors = useTranslations('errors');
  const [page, setPage] = React.useState(1);
  const list = useFamilyInvitations({ page, perPage: PER_PAGE });
  const [resending, setResending] = React.useState<FamilyInvitation | null>(null);
  const [revoking, setRevoking] = React.useState<FamilyInvitation | null>(null);
  const [dialogError, setDialogError] = React.useState<string | null>(null);
  const resend = useAgencyMutation((id: string) => agencyRepository.resendFamilyInvitation(id), (inv) => t('resent', { email: inv.email }));
  const revoke = useAgencyMutation((id: string) => agencyRepository.revokeFamilyInvitation(id), (inv) => t('withdrawn', { email: inv.email }));
  const failMessage = (error: unknown) => (isApiError(error) && error.code === 'CONFLICT' ? t('changedMeanwhile') : errors('SERVER_ERROR'));

  const nowMs = clientNow();
  const line = (i: FamilyInvitation) => {
    if (i.status === 'accepted' && i.responded_at) return t('joinedOn', { date: formatDayET(i.responded_at, locale) });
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

  const closeDialogs = () => {
    setResending(null);
    setRevoking(null);
    setDialogError(null);
  };

  return (
    <div className="flex flex-col gap-lg">
      <ul aria-label={t('tableCaption')} className="flex flex-col rounded-2xl bg-card shadow-elevation-1-card">
        {list.data.data.map((i) => {
          const canResend = i.status === 'pending' || i.status === 'expired';
          return (
            <li key={i.id} className="flex flex-wrap items-center gap-md border-b px-lg py-md last:border-b-0">
              <InitialsAvatar name={i.full_name} size="lg" className="h-9 w-9" />
              <span className="flex min-w-0 flex-1 basis-48 flex-col">
                <span className="truncate text-body-m-14 font-medium text-primary">{i.full_name}</span>
                <span className="truncate text-caption-12 text-secondary">{i.email}</span>
              </span>
              <span className="text-body-s-13 text-secondary">{line(i)}</span>
              <FamilyInvitationChip status={i.status} />
              <span className="flex items-center gap-xs">
                {canResend && (
                  <Button variant="ghost" size="sm" className="text-brand" aria-label={t('resendFor', { email: i.email })} onClick={() => setResending(i)}>
                    {t('resend')}
                  </Button>
                )}
                {i.status === 'pending' && (
                  <Button variant="ghost" size="sm" className="text-brand" aria-label={t('withdrawFor', { email: i.email })} onClick={() => setRevoking(i)}>
                    {t('withdraw')}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {list.data.meta.total > PER_PAGE && <Pagination page={page} perPage={PER_PAGE} total={list.data.meta.total} onPage={setPage} />}

      <ConfirmDialog
        open={resending !== null}
        onOpenChange={(open) => !open && closeDialogs()}
        icon={Mail}
        tone="success"
        title={t('resendTitle', { name: resending?.full_name ?? '' })}
        body={t('resendBody', { email: resending?.email ?? '' })}
        confirmLabel={t('resend')}
        cancelLabel={t('keep')}
        busy={resend.isPending}
        error={dialogError}
        onConfirm={() => {
          if (!resending) return;
          resend.mutate(resending.id, { onSuccess: closeDialogs, onError: (e) => setDialogError(failMessage(e)) });
        }}
      />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && closeDialogs()}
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
          revoke.mutate(revoking.id, { onSuccess: closeDialogs, onError: (e) => setDialogError(failMessage(e)) });
        }}
      />
    </div>
  );
}
