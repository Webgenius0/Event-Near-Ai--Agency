'use client';

import * as React from 'react';
import { CircleCheck, Trash2, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from '@/components/dashboard/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AgencyCompanion } from '@/lib/api/types';
import { useAgencyMutation } from '../hooks';

const NOTE_MAX = 500;
const firstName = (rel: AgencyCompanion) => rel.companion.full_name.trim().split(/\s+/)[0] ?? rel.companion.full_name;

/**
 * G-17 Suspend companion: this agency's relationship only. The internal note stays inside the agency; upcoming
 * bookings stay assigned until they are reassigned from Bookings.
 */
export function SuspendDialog({ rel, open, onOpenChange }: { rel: AgencyCompanion; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('agency.profile');
  const v = useTranslations('validation');
  const errors = useTranslations('errors');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const suspend = useAgencyMutation((value: string) => agencyRepository.suspendCompanion(rel.companion.id, value || null), () => t('suspended', { name: rel.companion.full_name }));

  function close(next: boolean) {
    if (!next) {
      setNote('');
      setError(null);
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={close} title={t('suspendTitle', { name: rel.companion.full_name })} description={t('suspendBody')} className="max-w-xl">
      <form
        noValidate
        className="flex flex-col gap-base"
        onSubmit={(e) => {
          e.preventDefault();
          if (note.trim().length > NOTE_MAX) return setError(v('tooLong', { max: NOTE_MAX }));
          setError(null);
          suspend.mutate(note.trim(), {
            onSuccess: () => close(false),
            onError: (err) => setError(isApiError(err) && err.code === 'CONFLICT' ? t('changedMeanwhile') : (isApiError(err) && err.fieldErrors.reason?.[0]) || errors('SERVER_ERROR')),
          });
        }}
      >
        <Field id="suspend-note" label={t('internalNote')} hint={t('counter', { count: note.length, max: NOTE_MAX })} error={error ?? undefined}>
          {(c) => <Textarea {...c} value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} placeholder={t('internalNotePlaceholder')} />}
        </Field>
        {rel.upcoming_booking_count > 0 && (
          <div className="flex items-start gap-sm rounded-md bg-status-warning-bg p-md">
            <TriangleAlert aria-hidden className="mt-2xs h-4 w-4 shrink-0 text-status-warning-fg" />
            <div>
              <p className="text-body-s-13 font-semibold text-status-warning-fg">{t('suspendUpcoming', { count: rel.upcoming_booking_count, name: firstName(rel) })}</p>
              <p className="text-caption-12 text-secondary">{t('suspendUpcomingHint')}</p>
            </div>
          </div>
        )}
        <div className="-mx-xl -mb-xl flex flex-wrap justify-end gap-sm border-t px-xl py-base">
          <Button variant="secondary" className="border-brand text-brand" onClick={() => close(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" variant="destructive" isLoading={suspend.isPending}>
            {t('suspendConfirm')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** G-16 Reactivate companion — confirm card. Expired documents still need review before visits are assigned. */
export function ReactivateDialog({ rel, open, onOpenChange }: { rel: AgencyCompanion; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('agency.profile');
  const errors = useTranslations('errors');
  const [error, setError] = React.useState<string | null>(null);
  const activate = useAgencyMutation(() => agencyRepository.activateCompanion(rel.companion.id), () => t('activated', { name: rel.companion.full_name }));
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
      icon={CircleCheck}
      tone="success"
      title={t('reactivateTitle', { name: rel.companion.full_name })}
      body={t('reactivateBody', { name: firstName(rel) })}
      confirmLabel={t('reactivate')}
      cancelLabel={t('cancel')}
      busy={activate.isPending}
      error={error}
      onConfirm={() =>
        activate.mutate(undefined, {
          onSuccess: () => onOpenChange(false),
          onError: (e) => setError(isApiError(e) && e.code === 'CONFLICT' ? t('changedMeanwhile') : errors('SERVER_ERROR')),
        })
      }
    />
  );
}

/**
 * Delete companion — permanently removes the companion's EverNear account (owner decision, 2026-12-09). The API
 * refuses (409) while they work for another agency or have any booking history; its message says to suspend instead.
 */
export function DeleteCompanionDialog({ rel, open, onOpenChange, onDeleted }: { rel: AgencyCompanion; open: boolean; onOpenChange: (open: boolean) => void; onDeleted?: () => void }) {
  const t = useTranslations('agency.profile');
  const errors = useTranslations('errors');
  const [error, setError] = React.useState<string | null>(null);
  const remove = useAgencyMutation(() => agencyRepository.deleteCompanion(rel.companion.id), () => t('deleted', { name: rel.companion.full_name }));
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
      icon={Trash2}
      tone="danger"
      destructive
      title={t('deleteTitle', { name: rel.companion.full_name })}
      body={t('deleteBody', { name: firstName(rel) })}
      confirmLabel={t('deleteConfirm')}
      cancelLabel={t('cancel')}
      busy={remove.isPending}
      error={error}
      onConfirm={() =>
        remove.mutate(undefined, {
          onSuccess: () => {
            onOpenChange(false);
            onDeleted?.();
          },
          onError: (e) => setError(isApiError(e) && e.code === 'CONFLICT' ? e.message : errors('SERVER_ERROR')),
        })
      }
    />
  );
}
