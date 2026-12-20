/**
 * booking.allowed_actions per caller, from the transitions in docs/08 §6 (fixtures store `[]`).
 * Agency: confirm / decline only while pending; assign once confirmed; reschedule + cancel until the visit starts.
 * Super Admin has no booking actions in V1. Family / companion rules live in the Flutter mock (TASK-005).
 * There is no "mark completed" action (Q-009) — features.agency_mark_completed is fixed to false.
 */
import type { Schema } from '@/lib/api/types';

type Booking = Schema<'Booking'>;
type Action = Schema<'BookingAction'>;
type Role = Schema<'UserRole'>;

const AGENCY: Partial<Record<Booking['status'], Action[]>> = {
  pending: ['confirm', 'decline', 'reschedule', 'cancel'],
  confirmed: ['assign', 'reschedule', 'cancel'],
  assigned: ['assign', 'reschedule', 'cancel'],
};

const UNPAID: readonly Booking['payment_status'][] = ['requires_payment', 'processing', 'failed', 'refunded'];

/** Cents still refundable: the stored value, else the whole price while the payment is still held. */
export function refundableOf(booking: Booking): number {
  if (typeof booking.refundable_cents === 'number') return booking.refundable_cents;
  return UNPAID.includes(booking.payment_status) ? 0 : booking.price.amount_cents;
}

export function allowedActionsFor(booking: Booking, role: Role): Action[] {
  if (role !== 'agency_admin') return [];
  const actions = [...(AGENCY[booking.status] ?? [])];
  // After the visit started: refund part or all (e.g. the companion was late).
  if ((booking.status === 'in_progress' || booking.status === 'completed') && refundableOf(booking) > 0) actions.push('refund');
  if (booking.conversation_id) actions.push('message');
  return actions;
}

export function withAllowedActions(booking: Booking, role: Role): Booking {
  return { ...booking, refundable_cents: refundableOf(booking), allowed_actions: allowedActionsFor(booking, role) };
}
