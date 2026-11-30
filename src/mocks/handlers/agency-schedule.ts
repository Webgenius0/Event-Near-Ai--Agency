/**
 * Agency calendar (TASK-019, G-50–G-56): `GET /agency/schedule?from=&to=&filter[companion_id]=`.
 * Not paginated; the range is at most 42 days (month view). ISO-A: only this agency's bookings, and the
 * availability of its **active** companions. Another agency's visits and a companion's blocked time appear
 * only as `unavailable` (README §8.17, Proposed) — never with a booking id, family, service or reason.
 */
import type { Schema } from '@/lib/api/types';
import { withAllowedActions } from '../allowed-actions';
import { forRole, handle, notFound, ok } from '../engine';
import type { MockContext } from '../engine';
import { agencyIdOf, availabilityRangesFor, parseRange, relationshipsOf } from './agency';
import { scopedBookings } from './bookings';

type BookingStatus = Schema<'BookingStatus'>;

/** Visits that hold time on the calendar. Declined, cancelled and expired requests are not drawn. */
export const CALENDAR_STATUSES: readonly BookingStatus[] = ['pending', 'confirmed', 'assigned', 'in_progress', 'completed'];

function schedule(ctx: MockContext): Response {
  const range = parseRange(ctx);
  if ('error' in range) return range.error;
  const agencyId = agencyIdOf(ctx);
  const companionId = ctx.url.searchParams.get('filter[companion_id]') || null;
  const active = relationshipsOf(agencyId).filter((r) => r.status === 'active');
  // A companion without a relationship with this agency does not exist for it (ISO-A → 404).
  if (companionId && !relationshipsOf(agencyId).some((r) => r.companion.id === companionId)) return notFound(ctx.request);

  const overlaps = (s: string, e: string) => Date.parse(e) > range.from && Date.parse(s) < range.to;
  const bookings = scopedBookings(ctx)
    .filter((b) => CALENDAR_STATUSES.includes(b.status) && overlaps(b.starts_at, b.ends_at))
    // With a companion filter: their visits, incl. requests where the family asked for them (G-53).
    .filter((b) => !companionId || b.companion?.id === companionId)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id))
    .map((b) => forRole(withAllowedActions(b, ctx.user!.role), ctx.user));

  const companions = companionId ? active.filter((r) => r.companion.id === companionId) : active;
  const availability = companions.flatMap((r) => availabilityRangesFor(agencyId, r.companion.id, range.from, range.to));

  const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return ok({ from: iso(range.from), to: iso(range.to), bookings, availability } satisfies Schema<'AgencySchedule'>);
}

export const agencyScheduleHandlers = [handle('agencyGetSchedule', schedule)];
