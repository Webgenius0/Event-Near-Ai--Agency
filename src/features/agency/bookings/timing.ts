import type { Booking } from '@/lib/api/types';

/**
 * Time-relative booking flags (pure, so tests can pass any "now").
 * NFR-23: a new request shows how long the family has been waiting (the expiry window is TBD).
 * NFR-20: a visit still in progress after its scheduled end shows "Overdue finish". Who may complete it
 * instead is open (Q-009), so the badge has no action.
 */
export function waitingMinutes(booking: Pick<Booking, 'status' | 'created_at'>, nowMs: number): number | null {
  if (booking.status !== 'pending') return null;
  return Math.max(0, Math.floor((nowMs - Date.parse(booking.created_at)) / 60_000));
}

export function isOverdueFinish(booking: Pick<Booking, 'status' | 'ends_at'>, nowMs: number): boolean {
  return booking.status === 'in_progress' && nowMs > Date.parse(booking.ends_at);
}
