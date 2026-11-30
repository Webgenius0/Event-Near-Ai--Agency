'use client';

import * as React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { AlertTriangle, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/ui/focus';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AssignmentConflict, Booking } from '@/lib/api/types';
import { formatDayET, formatList, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAgencyCompanions, useAgencyMutation, useBookingConflicts, useIdempotencyKey } from '../hooks';

const HARD: readonly AssignmentConflict['kind'][] = ['own_booking', 'unavailable'];

/**
 * G-55 Assign from calendar: slide-over right drawer with eligible companions, languages, and availability.
 * Opens G-56 "Assign anyway?" centered conflict warning when the selected companion has an overlap.
 */
export function AssignDrawer({
  booking,
  initialCompanionId,
  onClose,
  onConflictModalChange,
}: {
  booking: Booking;
  initialCompanionId?: string | null;
  onClose: () => void;
  onConflictModalChange?: (open: boolean) => void;
}) {
  const t = useTranslations('agency.schedule');
  const act = useTranslations('agency.actions');
  const common = useTranslations('common');
  const errors = useTranslations('errors');
  const locale = useLocale() as AppLocale;
  const key = useIdempotencyKey();

  const current = booking.status === 'assigned' ? booking.companion?.id : undefined;
  const requested = booking.companion_preference === 'specific_companion' && booking.status !== 'assigned' ? booking.companion : null;
  const companions = useAgencyCompanions({ page: 1, perPage: 100, filter: { status: 'active', service_id: booking.service.id } });
  const choices = (companions.data?.data ?? []).filter((r) => r.companion.id !== current);

  const [selected, setSelected] = React.useState<string | null>(
    (initialCompanionId && initialCompanionId !== current ? initialCompanionId : null) ?? requested?.id ?? null,
  );
  const [conflictModalOpen, setConflictModalOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const conflicts = useBookingConflicts(booking.id, selected ? { companionId: selected } : null);
  const assign = useAgencyMutation(
    (body: { companion_id: string; acknowledge_conflicts: boolean }) => agencyRepository.assignCompanion(booking.id, body, key.current()),
    (b) => act('assigned', { name: b.companion?.display_name ?? '', reference: b.reference }),
  );

  React.useEffect(() => {
    if (!selected && choices.length > 0) {
      setSelected(choices[0]!.companion.id);
    }
  }, [selected, choices]);

  React.useEffect(() => {
    onConflictModalChange?.(conflictModalOpen);
  }, [conflictModalOpen, onConflictModalChange]);

  const chosen = choices.find((r) => r.companion.id === selected);
  const firstName = chosen ? chosen.companion.full_name.split(' ')[0] : '';
  const conflictList = conflicts.data ?? [];
  const hasConflict = conflicts.isSuccess && conflictList.length > 0;
  const isHardConflict = conflictList.some((c) => HARD.includes(c.kind));

  const submitAssign = (acknowledge: boolean) => {
    if (!selected) return setError(act('chooseCompanion'));
    setError(null);
    assign.mutate(
      { companion_id: selected, acknowledge_conflicts: acknowledge },
      {
        onSettled: (_d, err) => key.settle(err ?? undefined),
        onSuccess: onClose,
        onError: (err) => {
          if (isApiError(err) && err.code === 'SLOT_UNAVAILABLE') {
            void conflicts.refetch();
            setConflictModalOpen(true);
            return;
          }
          setError(isApiError(err) ? err.message : errors('SERVER_ERROR'));
        },
      },
    );
  };

  const handleAssignClick = () => {
    if (!selected) return setError(act('chooseCompanion'));
    if (hasConflict) {
      setConflictModalOpen(true);
      return;
    }
    submitAssign(false);
  };

  const subtitle = `#${booking.reference} · ${formatDayET(booking.starts_at, locale)} · ${formatTimeET(booking.starts_at, locale)} · ${booking.service.name}`;

  return (
    <>
      <RadixDialog.Root open={!conflictModalOpen} onOpenChange={(next) => !next && onClose()}>
        <RadixDialog.Portal>
          <RadixDialog.Overlay className="fixed inset-0 z-40 bg-neutral-900/40" />
          <RadixDialog.Content
            aria-label={t('assignDrawerTitle')}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-card shadow-elevation-3-modal"
          >
            <div className="flex items-start justify-between gap-base border-b px-lg py-base">
              <div className="flex min-w-0 flex-col gap-2xs">
                <RadixDialog.Title className="text-heading-h4-16 font-semibold text-primary">
                  {t('assignDrawerTitle')}
                </RadixDialog.Title>
                <RadixDialog.Description className="text-body-s-13 text-secondary">
                  {subtitle}
                </RadixDialog.Description>
              </div>
              <RadixDialog.Close
                aria-label={act('close')}
                className={cn('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-secondary hover:bg-subtle hover:text-primary', focusRing)}
              >
                <X aria-hidden className="h-5 w-5" />
              </RadixDialog.Close>
            </div>

            <div className="flex-1 overflow-y-auto p-lg">
              {companions.isPending ? (
                <div aria-busy className="flex flex-col gap-sm">
                  <p className="sr-only" role="status">
                    {common('loading')}
                  </p>
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-16 w-full rounded-xl" />
                  ))}
                </div>
              ) : companions.isError ? (
                <ErrorState error={companions.error} onRetry={() => void companions.refetch()} className="py-base" />
              ) : choices.length === 0 ? (
                <p className="text-body-m-14 text-secondary">{act('noEligible')}</p>
              ) : (
                <fieldset className="overflow-hidden rounded-2xl border bg-card shadow-elevation-1-card">
                  <legend className="sr-only">{act('companion')}</legend>
                  <div className="divide-y">
                    {choices.map((r) => {
                      const active = selected === r.companion.id;
                      const langs = r.companion.languages?.length
                        ? formatList(r.companion.languages, locale)
                        : t('languagesFallback');
                      return (
                        <label
                          key={r.companion.id}
                          className={cn(
                            'flex min-h-16 cursor-pointer items-center gap-md px-base py-md transition-colors hover:bg-subtle',
                            active && 'bg-brand-subtle/30',
                          )}
                        >
                          <input
                            type="radio"
                            name="assign-drawer-companion"
                            aria-label={r.companion.full_name}
                            className="h-5 w-5 shrink-0 accent-action-primary"
                            checked={active}
                            onChange={() => {
                              setSelected(r.companion.id);
                              setError(null);
                            }}
                          />
                          <div className="flex min-w-0 flex-1 flex-col gap-2xs">
                            <span className="text-body-m-14 font-semibold text-primary">
                              {r.companion.full_name}
                            </span>
                            <span className="text-body-s-13 text-secondary">
                              {t('availableWithLangs', { languages: langs })}
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {selected && conflicts.isSuccess && hasConflict && (
                <div role="alert" className="mt-base rounded-xl bg-status-warning-bg p-md text-body-s-13 text-status-warning-fg">
                  {t('conflictDetectedInline', { name: chosen?.companion.full_name ?? '' })}
                </div>
              )}

              {error && (
                <p role="alert" className="mt-base text-body-s-13 text-danger">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-sm border-t px-lg py-base">
              <Button type="button" variant="secondary" onClick={onClose}>
                {t('cancel')}
              </Button>
              {choices.length > 0 && (
                <Button
                  type="button"
                  isLoading={assign.isPending || conflicts.isFetching}
                  disabled={!selected}
                  onClick={handleAssignClick}
                >
                  {firstName ? t('assignNamed', { name: firstName }) : act('assignConfirm')}
                </Button>
              )}
            </div>
          </RadixDialog.Content>
        </RadixDialog.Portal>
      </RadixDialog.Root>

      {/* G-56 Schedule conflict warning modal */}
      <ConflictWarningModal
        open={conflictModalOpen}
        onOpenChange={(next) => {
          setConflictModalOpen(next);
          if (!next) onClose();
        }}
        companionName={chosen?.companion.full_name ?? ''}
        conflicts={conflictList}
        isHard={isHardConflict}
        busy={assign.isPending}
        onChooseAnother={() => setConflictModalOpen(false)}
        onAssignAnyway={() => submitAssign(true)}
      />
    </>
  );
}

/**
 * G-56 Schedule conflict warning: centered modal matching ConfirmDialog styling.
 */
export function ConflictWarningModal({
  open,
  onOpenChange,
  companionName,
  conflicts,
  isHard,
  busy,
  onChooseAnother,
  onAssignAnyway,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companionName: string;
  conflicts: AssignmentConflict[];
  isHard: boolean;
  busy: boolean;
  onChooseAnother: () => void;
  onAssignAnyway: () => void;
}) {
  const t = useTranslations('agency.schedule');
  const locale = useLocale() as AppLocale;
  const first = conflicts[0];
  const body = first
    ? t('conflictModalBody', {
        name: companionName,
        from: formatTimeET(first.starts_at, locale),
        to: formatTimeET(first.ends_at, locale),
      })
    : t('conflictModalBodyFallback', { name: companionName });

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-neutral-900/50" />
        <RadixDialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-base overflow-y-auto rounded-2xl bg-card p-xl text-center shadow-elevation-3-modal">
          <span aria-hidden className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-status-success-bg text-status-success-fg">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <RadixDialog.Title className="text-heading-h4-16 font-semibold text-primary">
            {t('conflictModalTitle')}
          </RadixDialog.Title>
          <RadixDialog.Description className="text-body-s-13 text-secondary">
            {body}
          </RadixDialog.Description>
          <div className="flex w-full flex-col gap-xs pt-xs">
            <Button type="button" variant="primary" onClick={onChooseAnother} className="w-full">
              {t('chooseAnotherCompanion')}
            </Button>
            {!isHard && (
              <Button type="button" variant="secondary" isLoading={busy} onClick={onAssignAnyway} className="w-full">
                {t('assignAnywayAction')}
              </Button>
            )}
            <RadixDialog.Close className={cn('min-h-11 rounded-md text-body-m-14 font-medium text-brand hover:underline', focusRing)}>
              {t('cancel')}
            </RadixDialog.Close>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
