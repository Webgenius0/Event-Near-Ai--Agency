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

export function allowedActionsFor(booking: Booking, role: Role): Action[] {
  if (role !== 'agency_admin') return [];
  const actions = [...(AGENCY[booking.status] ?? [])];
  if (booking.conversation_id) actions.push('message');
  return actions;
}

export function withAllowedActions(booking: Booking, role: Role): Booking {
  return { ...booking, allowed_actions: allowedActionsFor(booking, role) };
}
