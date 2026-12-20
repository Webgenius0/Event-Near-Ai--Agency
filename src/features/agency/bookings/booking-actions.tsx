'use client';

import * as React from 'react';
import { AlertTriangle, CalendarClock, Check, MessagesSquare, RotateCcw, UserRoundCheck, X } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonClasses } from '@/components/ui/button';
import { agencyConversationPath } from '@/config/routes';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-views';
import { isApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import type { AssignmentConflict, Booking, BookingAction } from '@/lib/api/types';
import { clientNow } from '@/lib/clock';
import { etDateOf, etLocalToUtcIso, etTimeOf, formatDateTimeET, formatDuration, formatMoney, formatTimeET } from '@/lib/format';
import type { AppLocale } from '@/lib/format';
import { useAgencyCompanions, useAgencyMutation, useBookingConflicts, useIdempotencyKey } from '../hooks';

type DialogAction = 'decline' | 'cancel' | 'assign' | 'reschedule' | 'refund';
/**
 * Agency actions in display order. Rendered only when the booking's `allowed_actions` contains them
 * (domain-lexicon §4). `message` is a link to the booking chat (G-57–G-61).
 */
const ORDER: readonly BookingAction[] = ['confirm', 'assign', 'reschedule', 'decline', 'cancel', 'refund', 'message'];
const HARD: readonly AssignmentConflict['kind'][] = ['own_booking', 'unavailable'];

/** Maps an action error to copy: 409 → "changed meanwhile", SLOT_UNAVAILABLE → server text, else generic. */
function useActionError() {
  const t = useTranslations('agency.actions');
  const errors = useTranslations('errors');
  return (error: unknown, field?: string): string => {
    if (!isApiError(error)) return errors('SERVER_ERROR');
    if (field && error.fieldErrors[field]?.[0]) return error.fieldErrors[field][0];
    if (error.code === 'CONFLICT') return t('changedMeanwhile');
    if (error.code === 'SLOT_UNAVAILABLE') return error.message;
    if (error.code === 'NOT_FOUND') return errors('NOT_FOUND');
    if (error.code === 'NETWORK_ERROR') return errors('NETWORK_ERROR');
    const first = Object.values(error.fieldErrors)[0]?.[0];
    return first ?? errors('SERVER_ERROR');
  };
}

/** The action buttons of one booking (details page and quick view). */
export function BookingActionBar({ booking, size = 'md' }: { booking: Booking; size?: 'md' | 'sm' }) {
  const t = useTranslations('agency.actions');
  const actions = ORDER.filter((a) => booking.allowed_actions.includes(a));
  const [open, setOpen] = React.useState<DialogAction | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const describe = useActionError();
  const key = useIdempotencyKey();
  const confirm = useAgencyMutation(
    () => agencyRepository.confirmBooking(booking.id, key.current()),
    (b) => t('confirmed', { reference: b.reference }),
  );

  // The server already confirmed this booking; keep the button locked until the refetched booking hides it
  // (the parent can re-render a tick after the mutation settles — BUG-004).
  const confirmedHere = confirm.isSuccess && confirm.data.id === booking.id;

  if (actions.length === 0) return null;
  const close = () => setOpen(null);

  return (
    <div className="flex flex-col gap-sm">
      <div className="flex flex-wrap gap-sm">
        {actions.includes('confirm') && (
          <Button
            size={size}
            isLoading={confirm.isPending}
            disabled={confirmedHere}
            onClick={() => {
              setError(null);
              confirm.mutate(undefined, {
                onSettled: (_d, e) => key.settle(e ?? undefined),
                onError: (e) => setError(describe(e)),
              });
            }}
          >
            <Check aria-hidden className="h-4 w-4" />
            {t('confirm')}
          </Button>
        )}
        {actions.includes('assign') && (
          <Button size={size} variant={booking.companion && booking.status === 'assigned' ? 'secondary' : 'primary'} onClick={() => setOpen('assign')}>
            <UserRoundCheck aria-hidden className="h-4 w-4" />
            {booking.status === 'assigned' ? t('reassign') : t('assign')}
          </Button>
        )}
        {actions.includes('reschedule') && (
          <Button size={size} variant="secondary" onClick={() => setOpen('reschedule')}>
            <CalendarClock aria-hidden className="h-4 w-4" />
            {t('reschedule')}
          </Button>
        )}
        {actions.includes('decline') && (
          <Button size={size} variant="secondary" onClick={() => setOpen('decline')}>
            <X aria-hidden className="h-4 w-4" />
            {t('decline')}
          </Button>
        )}
        {actions.includes('cancel') && (
          <Button size={size} variant="secondary" onClick={() => setOpen('cancel')}>
            {t('cancel')}
          </Button>
        )}
        {actions.includes('refund') && (booking.refundable_cents ?? 0) > 0 && (
          <Button size={size} variant="secondary" onClick={() => setOpen('refund')}>
            <RotateCcw aria-hidden className="h-4 w-4" />
            {t('refund')}
          </Button>
        )}
        {actions.includes('message') && booking.conversation_id && (
          <Link href={agencyConversationPath(booking.conversation_id)} className={buttonClasses({ variant: 'secondary', size: size === 'sm' ? 'sm' : 'md' })}>
            <MessagesSquare aria-hidden className="h-4 w-4" />
            {t('message')}
          </Link>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-status-danger-bg p-md text-sm text-status-danger-fg">
          {error}
        </p>
      )}
      {open === 'decline' && <ReasonDialog booking={booking} kind="decline" onClose={close} />}
      {open === 'cancel' && <ReasonDialog booking={booking} kind="cancel" onClose={close} />}
      {open === 'assign' && <AssignDialog booking={booking} onClose={close} />}
      {open === 'reschedule' && <RescheduleDialog booking={booking} onClose={close} />}
      {open === 'refund' && <RefundDialog booking={booking} onClose={close} />}
    </div>
  );
}

/** Decline (pending) or cancel: a reason the family sees + the policy line only (refund rules TBD). */
function ReasonDialog({ booking, kind, onClose }: { booking: Booking; kind: 'decline' | 'cancel'; onClose: () => void }) {
  const t = useTranslations('agency.actions');
  const describe = useActionError();
  const key = useIdempotencyKey();
  const [reason, setReason] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const action = useAgencyMutation(
    (value: string) => (kind === 'decline' ? agencyRepository.declineBooking(booking.id, value, key.current()) : agencyRepository.cancelBooking(booking.id, value, key.current())),
    (b) => (kind === 'decline' ? t('declined', { reference: b.reference }) : t('cancelled', { reference: b.reference })),
  );

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={kind === 'decline' ? t('declineTitle', { reference: booking.reference }) : t('cancelTitle', { reference: booking.reference })}
      description={kind === 'decline' ? t('declinePolicy') : t('cancelPolicy')}
    >
      <form
        noValidate
        className="flex flex-col gap-base"
        onSubmit={(e) => {
          e.preventDefault();
          const value = reason.trim();
          if (!value) return setError(t('reasonRequired'));
          if (value.length > 500) return setError(t('reasonTooLong'));
          setError(null);
          action.mutate(value, { onSettled: (_d, err) => key.settle(err ?? undefined), onSuccess: onClose, onError: (err) => setError(describe(err, 'reason')) });
        }}
      >
        <Field id={`${kind}-reason`} label={t('reason')} hint={t('reasonHint')} error={error ?? undefined}>
          {(c) => <Textarea {...c} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus />}
        </Field>
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="secondary" onClick={onClose}>
            {kind === 'decline' ? t('keepRequest') : t('keepBooking')}
          </Button>
          <Button type="submit" variant="destructive" isLoading={action.isPending}>
            {kind === 'decline' ? t('declineConfirm') : t('cancelConfirm')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Refund after the visit started (e.g. the companion was late): part or all of what is left goes back to the
 * family's card through the agency's own Stripe. The booking status does not change.
 */
function RefundDialog({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const t = useTranslations('agency.actions');
  const describe = useActionError();
  const key = useIdempotencyKey();
  const maxCents = booking.refundable_cents ?? 0;
  const max = formatMoney(maxCents, booking.price.currency);
  const [amount, setAmount] = React.useState('');
  const [note, setNote] = React.useState('');
  const [errors, setErrors] = React.useState<{ amount?: string; note?: string; form?: string }>({});
  const cents = /^\d+(\.\d{1,2})?$/.test(amount.trim()) ? Math.round(Number(amount.trim()) * 100) : NaN;
  const valid = Number.isFinite(cents) && cents >= 1 && cents <= maxCents;
  const refund = useAgencyMutation(
    (body: { amount_cents: number; note: string | null }) => agencyRepository.refundBooking(booking.id, body, key.current()),
    (b) => t('refunded', { amount: formatMoney(cents, b.price.currency), reference: b.reference }),
  );

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title={t('refundTitle', { reference: booking.reference })} description={t('refundBody', { max })}>
      <form
        noValidate
        className="flex flex-col gap-base"
        onSubmit={(e) => {
          e.preventDefault();
          const next: typeof errors = {};
          if (!valid) next.amount = t('refundAmountInvalid', { max });
          if (note.trim().length > 500) next.note = t('reasonTooLong');
          setErrors(next);
          if (Object.keys(next).length) return;
          refund.mutate(
            { amount_cents: cents, note: note.trim() || null },
            {
              onSettled: (_d, err) => key.settle(err ?? undefined),
              onSuccess: onClose,
              onError: (err) => {
                if (isApiError(err) && err.fieldErrors.amount_cents?.[0]) return setErrors({ amount: err.fieldErrors.amount_cents[0] });
                setErrors({ form: describe(err) });
              },
            },
          );
        }}
      >
        <Field id="refund-amount" label={t('refundAmount')} hint={t('refundAmountHint', { max })} error={errors.amount}>
          {(c) => <Input {...c} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className="w-44" autoFocus />}
        </Field>
        <div>
          <Button size="sm" variant="secondary" onClick={() => setAmount((maxCents / 100).toFixed(2))}>
            {t('refundFull', { max })}
          </Button>
        </div>
        <Field id="refund-note" label={t('refundNote')} hint={t('refundNoteHint')} error={errors.note}>
          {(c) => <Textarea {...c} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />}
        </Field>
        {errors.form && (
          <p role="alert" className="text-sm text-danger">
            {errors.form}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="secondary" onClick={onClose}>
            {t('close')}
          </Button>
          <Button type="submit" variant="destructive" isLoading={refund.isPending}>
            {valid ? t('refundConfirm', { amount: formatMoney(cents, booking.price.currency) }) : t('refund')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** G-49 conflict list. `unavailable` never says why (another agency's booking or a personal block). */
export function ConflictList({ conflicts }: { conflicts: AssignmentConflict[] }) {
  const status = useTranslations('status');
  const t = useTranslations('agency.actions');
  const locale = useLocale() as AppLocale;
  return (
    <ul className="flex flex-col gap-xs" aria-label={t('conflictsLabel')}>
      {conflicts.map((c, i) => (
        <li key={`${c.kind}-${c.starts_at}-${i}`} className="flex items-start gap-sm text-sm">
          <AlertTriangle aria-hidden className={HARD.includes(c.kind) ? 'h-4 w-4 shrink-0 text-status-danger-fg' : 'h-4 w-4 shrink-0 text-status-warning-fg'} />
          <span>
            <span className="font-medium">{status(`ConflictKind.${c.kind}`)}</span> · {formatDateTimeET(c.starts_at, locale)} – {formatTimeET(c.ends_at, locale)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Conflict state for one companion + time: loading, hard (blocked), soft (needs acknowledgement), none. */
function ConflictSection({
  query,
  name,
  acknowledged,
  onAcknowledge,
}: {
  query: ReturnType<typeof useBookingConflicts>;
  name: string;
  acknowledged: boolean;
  onAcknowledge: (value: boolean) => void;
}) {
  const t = useTranslations('agency.actions');
  if (query.isPending) {
    return (
      <p role="status" className="text-sm text-secondary">
        {t('checkingConflicts')}
      </p>
    );
  }
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} className="py-base" />;
  const conflicts = query.data;
  if (conflicts.length === 0) return <p className="text-sm text-status-success-fg">{t('noConflicts', { name })}</p>;
  const hard = conflicts.some((c) => HARD.includes(c.kind));
  return (
    <div className={hard ? 'flex flex-col gap-sm rounded-md bg-status-danger-bg p-md' : 'flex flex-col gap-sm rounded-md bg-status-warning-bg p-md'}>
      <p role="alert" className="font-medium">
        {hard ? t('hardConflict', { name }) : t('softConflict', { name })}
      </p>
      <ConflictList conflicts={conflicts} />
      {!hard && (
        <label className="flex min-h-11 cursor-pointer items-center gap-sm">
          <input type="checkbox" className="h-5 w-5 accent-action-primary" checked={acknowledged} onChange={(e) => onAcknowledge(e.target.checked)} />
          {t('acknowledge', { name })}
        </label>
      )}
    </div>
  );
}

const conflictBlock = (query: ReturnType<typeof useBookingConflicts>, acknowledged: boolean) => {
  if (!query.isSuccess) return 'checking' as const;
  if (query.data.some((c) => HARD.includes(c.kind))) return 'hard' as const;
  if (query.data.length > 0 && !acknowledged) return 'ack' as const;
  return null;
};

/**
 * G-41 assign / re-assign: active companions eligible for this service, with a conflict check per choice.
 * Also opened from the calendar (G-55) with `initialCompanionId`, so the conflict warning (G-56) shows at once.
 */
export function AssignDialog({ booking, onClose, initialCompanionId }: { booking: Booking; onClose: () => void; initialCompanionId?: string | null }) {
  const t = useTranslations('agency.actions');
  const common = useTranslations('common');
  const describe = useActionError();
  const key = useIdempotencyKey();
  const current = booking.status === 'assigned' ? booking.companion?.id : undefined;
  const requested = booking.companion_preference === 'specific_companion' && booking.status !== 'assigned' ? booking.companion : null;
  const companions = useAgencyCompanions({ page: 1, perPage: 100, filter: { status: 'active', service_id: booking.service.id } });
  const choices = (companions.data?.data ?? []).filter((r) => r.companion.id !== current);
  const [selected, setSelected] = React.useState<string | null>((initialCompanionId && initialCompanionId !== current ? initialCompanionId : null) ?? requested?.id ?? null);
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const conflicts = useBookingConflicts(booking.id, selected ? { companionId: selected } : null);
  const assign = useAgencyMutation(
    (body: { companion_id: string; acknowledge_conflicts: boolean }) => agencyRepository.assignCompanion(booking.id, body, key.current()),
    (b) => t('assigned', { name: b.companion?.display_name ?? '', reference: b.reference }),
  );
  const chosen = choices.find((r) => r.companion.id === selected);
  const block = selected ? conflictBlock(conflicts, acknowledged) : null;

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={booking.status === 'assigned' ? t('reassignTitle', { reference: booking.reference }) : t('assignTitle', { reference: booking.reference })}
      description={t('assignBody', { service: booking.service.name })}
    >
      <form
        noValidate
        className="flex flex-col gap-base"
        onSubmit={(e) => {
          e.preventDefault();
          if (!selected) return setError(t('chooseCompanion'));
          if (block === 'ack') return setError(t('acknowledgeRequired'));
          if (block) return;
          setError(null);
          assign.mutate(
            { companion_id: selected, acknowledge_conflicts: acknowledged },
            {
              onSettled: (_d, err) => key.settle(err ?? undefined),
              onSuccess: onClose,
              onError: (err) => {
                if (isApiError(err) && err.code === 'SLOT_UNAVAILABLE') void conflicts.refetch();
                setError(describe(err, 'companion_id'));
              },
            },
          );
        }}
      >
        {requested && <p className="rounded-md bg-brand-subtle p-md text-sm">{t('requestedCompanion', { name: requested.display_name })}</p>}
        {companions.isPending ? (
          <div aria-busy className="flex flex-col gap-sm">
            <p className="sr-only" role="status">
              {common('loading')}
            </p>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : companions.isError ? (
          <ErrorState error={companions.error} onRetry={() => void companions.refetch()} className="py-base" />
        ) : choices.length === 0 ? (
          <p className="text-secondary">{t('noEligible')}</p>
        ) : (
          <fieldset className="flex flex-col gap-xs">
            <legend className="mb-xs text-sm font-medium">{t('companion')}</legend>
            {choices.map((r) => (
              <label key={r.companion.id} className="flex min-h-11 cursor-pointer items-center gap-sm rounded-md px-sm hover:bg-subtle">
                <input
                  type="radio"
                  name="assign-companion"
                  className="h-5 w-5 accent-action-primary"
                  checked={selected === r.companion.id}
                  onChange={() => {
                    setSelected(r.companion.id);
                    setAcknowledged(false);
                    setError(null);
                  }}
                />
                <span className="flex-1">{r.companion.full_name}</span>
                <span className="text-sm text-secondary">{t('upcomingCount', { count: r.upcoming_booking_count })}</span>
              </label>
            ))}
          </fieldset>
        )}
        {selected && <ConflictSection query={conflicts} name={chosen?.companion.full_name ?? requested?.display_name ?? ''} acknowledged={acknowledged} onAcknowledge={setAcknowledged} />}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="secondary" onClick={onClose}>
            {t('close')}
          </Button>
          {choices.length > 0 && (
            <Button type="submit" isLoading={assign.isPending} disabled={block === 'hard' || block === 'checking'}>
              {t('assignConfirm')}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

/** G-43 reschedule: new ET date + start time, same length and price; conflict check for the assigned companion. */
function RescheduleDialog({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const t = useTranslations('agency.actions');
  const locale = useLocale() as AppLocale;
  const describe = useActionError();
  const key = useIdempotencyKey();
  const [date, setDate] = React.useState(etDateOf(new Date(booking.starts_at)));
  const [time, setTime] = React.useState(etTimeOf(booking.starts_at));
  const [reason, setReason] = React.useState('');
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [errors, setErrors] = React.useState<{ when?: string; reason?: string; form?: string }>({});
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time);
  const startsAt = valid ? etLocalToUtcIso(date, time) : null;
  const changed = startsAt !== null && Date.parse(startsAt) !== Date.parse(booking.starts_at);
  const checkCompanion = booking.companion && booking.status !== 'pending' ? booking.companion : null;
  const conflicts = useBookingConflicts(booking.id, checkCompanion && changed && startsAt ? { companionId: checkCompanion.id, startsAt, durationMinutes: booking.duration_minutes } : null);
  const block = checkCompanion && changed ? conflictBlock(conflicts, acknowledged) : null;
  const reschedule = useAgencyMutation(
    (body: { starts_at: string; reason: string | null; acknowledge_conflicts: boolean }) => agencyRepository.rescheduleBooking(booking.id, body, key.current()),
    (b) => t('rescheduled', { reference: b.reference, time: formatDateTimeET(b.starts_at, locale) }),
  );

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title={t('rescheduleTitle', { reference: booking.reference })} description={t('rescheduleBody', { duration: formatDuration(booking.duration_minutes, locale) })}>
      <form
        noValidate
        className="flex flex-col gap-base"
        onSubmit={(e) => {
          e.preventDefault();
          const next: typeof errors = {};
          if (!startsAt) next.when = t('whenRequired');
          else if (!changed) next.when = t('whenSame');
          else if (Date.parse(startsAt) <= clientNow()) next.when = t('whenPast');
          if (reason.trim().length > 500) next.reason = t('reasonTooLong');
          if (!next.when && !next.reason && block === 'ack') next.form = t('acknowledgeRequired');
          setErrors(next);
          if (Object.keys(next).length || block) return;
          reschedule.mutate(
            { starts_at: startsAt!, reason: reason.trim() || null, acknowledge_conflicts: acknowledged },
            {
              onSettled: (_d, err) => key.settle(err ?? undefined),
              onSuccess: onClose,
              onError: (err) => {
                if (isApiError(err) && err.fieldErrors.starts_at?.[0]) return setErrors({ when: err.fieldErrors.starts_at[0] });
                if (isApiError(err) && err.fieldErrors.reason?.[0]) return setErrors({ reason: err.fieldErrors.reason[0] });
                if (isApiError(err) && err.code === 'SLOT_UNAVAILABLE') void conflicts.refetch();
                setErrors({ form: describe(err) });
              },
            },
          );
        }}
      >
        <fieldset className="flex flex-col gap-sm" aria-describedby={errors.when ? 'reschedule-when-error' : 'reschedule-when-hint'}>
          <legend className="mb-xs text-sm font-medium">{t('newTime')}</legend>
          <div className="flex flex-wrap gap-sm">
            <Input type="date" aria-label={t('newDate')} value={date} min={etDateOf(new Date(clientNow()))} onChange={(e) => setDate(e.target.value)} className="w-44" invalid={Boolean(errors.when)} />
            <Input type="time" step={900} aria-label={t('newStart')} value={time} onChange={(e) => setTime(e.target.value)} className="w-36" invalid={Boolean(errors.when)} />
          </div>
          {errors.when ? (
            <p id="reschedule-when-error" role="alert" className="text-sm text-danger">
              {errors.when}
            </p>
          ) : (
            <p id="reschedule-when-hint" className="text-sm text-secondary">
              {startsAt && changed ? t('newRange', { start: formatDateTimeET(startsAt, locale), end: formatTimeET(new Date(Date.parse(startsAt) + booking.duration_minutes * 60_000).toISOString(), locale) }) : t('currentTime', { time: formatDateTimeET(booking.starts_at, locale) })}
            </p>
          )}
        </fieldset>
        {checkCompanion && changed && startsAt && <ConflictSection query={conflicts} name={checkCompanion.display_name} acknowledged={acknowledged} onAcknowledge={setAcknowledged} />}
        <Field id="reschedule-reason" label={t('rescheduleReason')} hint={t('rescheduleReasonHint')} error={errors.reason}>
          {(c) => <Textarea {...c} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />}
        </Field>
        {errors.form && (
          <p role="alert" className="text-sm text-danger">
            {errors.form}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-sm">
          <Button variant="secondary" onClick={onClose}>
            {t('close')}
          </Button>
          <Button type="submit" isLoading={reschedule.isPending} disabled={block === 'hard' || block === 'checking'}>
            {t('rescheduleConfirm')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
