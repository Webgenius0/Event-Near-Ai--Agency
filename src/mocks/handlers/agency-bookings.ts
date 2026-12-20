/**
 * Agency booking actions (TASK-018, G-35–G-49): status history, conflict check, confirm, decline, assign,
 * reschedule, cancel. Transitions follow docs/08 §6 (anything else → 409). Every action is 🔑 (the engine
 * replays the first response for a repeated Idempotency-Key). ISO-A: another agency's booking → 404.
 *
 * Conflicts (README §8.17): another agency's booking and a companion's blocked time appear only as
 * `unavailable` without a booking id. `own_booking` / `unavailable` are hard (assign → 409
 * SLOT_UNAVAILABLE); `outside_availability` is soft and must be acknowledged.
 */
import type { Schema } from '@/lib/api/types';
import { etDateOf } from '@/lib/format';
import { refundableOf, withAllowedActions } from '../allowed-actions';
import { getDb, nextId, now, nowIso } from '../db';
import { fail, forRole, handle, notFound, ok, validation } from '../engine';
import type { MockContext } from '../engine';
import { zhOrEn } from '../messages';
import { getMockSettings } from '../runtime';
import { agencyIdOf, audit, jsonBody, relationshipsOf } from './agency';
import { scopedBookings } from './bookings';
import { syncConversation } from './conversations';

type Booking = Schema<'Booking'>;
type BookingStatus = Booking['status'];
type Conflict = Schema<'AssignmentConflict'>;

const MINUTE_MS = 60_000;
const COMMITTED: readonly BookingStatus[] = ['confirmed', 'assigned', 'in_progress'];
const OPEN: readonly BookingStatus[] = ['pending', 'confirmed', 'assigned'];
const HARD: readonly Conflict['kind'][] = ['own_booking', 'unavailable'];

const ownBooking = (ctx: MockContext): Booking | undefined => scopedBookings(ctx).find((b) => b.id === ctx.params.booking_id);
const respond = (ctx: MockContext, booking: Booking) => ok(forRole(withAllowedActions(booking, ctx.user!.role), ctx.user));
const trimmed = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Every booking on the platform that can hold a companion's time (incl. the large table set). */
function allBookings(): Booking[] {
  const db = getDb();
  return getMockSettings().largeDataset ? [...db.bookings, ...db.bookingsLarge] : db.bookings;
}

export function conflictsFor(agencyId: string, bookingId: string, companionId: string, startMs: number, endMs: number): Conflict[] {
  const overlaps = (s: string, e: string) => Date.parse(s) < endMs && Date.parse(e) > startMs;
  const out: Conflict[] = [];
  for (const b of allBookings()) {
    if (b.id === bookingId || b.companion?.id !== companionId || !COMMITTED.includes(b.status) || !overlaps(b.starts_at, b.ends_at)) continue;
    const own = b.agency.id === agencyId;
    out.push({ companion_id: companionId, kind: own ? 'own_booking' : 'unavailable', starts_at: b.starts_at, ends_at: b.ends_at, booking_id: own ? b.id : null });
  }
  const blocks = getDb().availabilityBlocks[companionId] ?? [];
  for (const block of blocks) {
    if (block.type === 'blocked' && overlaps(block.starts_at, block.ends_at)) {
      out.push({ companion_id: companionId, kind: 'unavailable', starts_at: block.starts_at, ends_at: block.ends_at, booking_id: null });
    }
  }
  // Soft: the companion set available time that ET day, but this visit is not inside it.
  const day = etDateOf(new Date(startMs));
  const sameDay = blocks.filter((b) => b.type === 'available' && (etDateOf(new Date(b.starts_at)) === day || etDateOf(new Date(b.ends_at)) === day));
  if (sameDay.length && !sameDay.some((b) => Date.parse(b.starts_at) <= startMs && Date.parse(b.ends_at) >= endMs)) {
    out.push({ companion_id: companionId, kind: 'outside_availability', starts_at: iso(startMs), ends_at: iso(endMs), booking_id: null });
  }
  return out.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

function record(ctx: MockContext, booking: Booking, from: BookingStatus, to: BookingStatus, reason: string | null): void {
  const db = getDb();
  const history = (db.statusHistory[booking.id] ??= []);
  const all = Object.values(db.statusHistory).flat();
  history.push({
    id: nextId(all),
    from,
    to,
    actor: { user_id: ctx.user!.id, role: ctx.user!.role, display_name: ctx.user!.full_name },
    reason,
    at: nowIso(),
  });
  booking.status = to;
  booking.updated_at = nowIso();
  // The booking chat follows: status chip, and the assigned companion joins (G-60).
  syncConversation(booking);
}


function statusHistory(ctx: MockContext): Response {
  const booking = ownBooking(ctx);
  if (!booking) return notFound(ctx.request);
  const rows = [...(getDb().statusHistory[booking.id] ?? [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return ok(rows);
}

function checkConflicts(ctx: MockContext): Response {
  const booking = ownBooking(ctx);
  if (!booking) return notFound(ctx.request);
  const q = ctx.url.searchParams;
  const companionId = q.get('companion_id') ?? booking.companion?.id ?? null;
  if (!companionId) return ok([]);
  const agencyId = agencyIdOf(ctx);
  if (!relationshipsOf(agencyId).some((r) => r.companion.id === companionId)) return notFound(ctx.request);
  const startMs = q.get('starts_at') ? Date.parse(q.get('starts_at')!) : Date.parse(booking.starts_at);
  const duration = q.get('duration_minutes') ? Number(q.get('duration_minutes')) : booking.duration_minutes;
  if (Number.isNaN(startMs)) return validation(ctx.request, { starts_at: [zhOrEn(ctx.lang, '请选择有效的开始时间。', 'Choose a valid start time.')] });
  if (!Number.isInteger(duration) || duration < 30) return validation(ctx.request, { duration_minutes: ['The duration must be at least 30 minutes.'] });
  return ok(conflictsFor(agencyId, booking.id, companionId, startMs, startMs + duration * MINUTE_MS));
}

function confirm(ctx: MockContext): Response {
  const booking = ownBooking(ctx);
  if (!booking) return notFound(ctx.request);
  if (booking.status !== 'pending') return fail(ctx.request, 409, 'CONFLICT');
  record(ctx, booking, 'pending', 'confirmed', null);
  booking.confirmed_at = nowIso();
  booking.expires_at = null;
  audit(ctx, 'booking.confirmed', 'booking', booking.id);
  return respond(ctx, booking);
}

async function reasonFrom(ctx: MockContext): Promise<{ reason: string } | { error: Response }> {
  const reason = trimmed((await jsonBody<Schema<'ReasonRequiredRequest'>>(ctx.request)).reason);
  if (!reason) return { error: validation(ctx.request, { reason: [zhOrEn(ctx.lang, '请填写原因，家庭用户会看到这条说明。', 'Enter a reason — the family will see it.')] }) };
  if (reason.length > 500) return { error: validation(ctx.request, { reason: [zhOrEn(ctx.lang, '原因不能超过 500 个字符。', 'Use 500 characters or fewer.')] }) };
  return { reason };
}

async function decline(ctx: MockContext): Promise<Response> {
  const booking = ownBooking(ctx);
  if (!booking) return notFound(ctx.request);
  const body = await reasonFrom(ctx);
  if ('error' in body) return body.error;
  if (booking.status !== 'pending') return fail(ctx.request, 409, 'CONFLICT');
  record(ctx, booking, 'pending', 'declined', body.reason);
  booking.status_reason = body.reason;
  booking.expires_at = null;
  // Proposed (README REQ-F-006.10): a declined request is refunded in full.
  booking.payment_status = 'refunded';
  audit(ctx, 'booking.declined', 'booking', booking.id, { reason: body.reason });
  return respond(ctx, booking);
}

async function cancel(ctx: MockContext): Promise<Response> {
  const booking = ownBooking(ctx);
  if (!booking) return notFound(ctx.request);
  const body = await reasonFrom(ctx);
  if ('error' in body) return body.error;
  if (!OPEN.includes(booking.status)) return fail(ctx.request, 409, 'CONFLICT');
  record(ctx, booking, booking.status, 'cancelled', body.reason);
  booking.status_reason = body.reason;
  booking.cancelled_at = nowIso();
  booking.expires_at = null;
  // The refund amount follows the cancellation policy (TBD); the server decides. The mock refunds in full.
  booking.payment_status = 'refunded';
  audit(ctx, 'booking.cancelled', 'booking', booking.id, { reason: body.reason });
  return respond(ctx, booking);
}

async function refund(ctx: MockContext): Promise<Response> {
  const booking = ownBooking(ctx);
  if (!booking) return notFound(ctx.request);
  const body = await jsonBody<Schema<'BookingRefundRequest'>>(ctx.request);
  if (booking.status !== 'in_progress' && booking.status !== 'completed') return fail(ctx.request, 409, 'CONFLICT');
  const left = refundableOf(booking);
  if (left <= 0) return fail(ctx.request, 409, 'CONFLICT');
  const cents = body.amount_cents;
  if (typeof cents !== 'number' || !Number.isInteger(cents) || cents < 1 || cents > left) {
    const max = (left / 100).toFixed(2);
    return validation(ctx.request, { amount_cents: [zhOrEn(ctx.lang, `请输入 $0.01 至 $${max} 之间的金额。`, `Enter an amount from $0.01 to $${max}.`)] });
  }
  booking.refundable_cents = left - cents;
  booking.payment_status = booking.refundable_cents === 0 ? 'refunded' : 'partially_refunded';
  audit(ctx, 'booking.refunded', 'booking', booking.id, { amount_cents: cents, ...(body.note ? { note: body.note } : {}) });
  return respond(ctx, booking);
}

function slotTaken(ctx: MockContext): Response {
  return fail(ctx.request, 409, 'SLOT_UNAVAILABLE', {
    message: zhOrEn(ctx.lang, '该陪伴员在这个时间不可用，请选择其他陪伴员或时间。', 'This companion is not available at that time. Choose another companion or time.'),
  });
}

const needsAck = (ctx: MockContext) =>
  validation(ctx.request, { acknowledge_conflicts: [zhOrEn(ctx.lang, '请确认您已了解时间冲突。', 'Confirm that you have seen the time conflict.')] });

async function assign(ctx: MockContext): Promise<Response> {
  const booking = ownBooking(ctx);
  if (!booking) return notFound(ctx.request);
  const body = await jsonBody<Schema<'AssignRequest'>>(ctx.request);
  const companionId = trimmed(body.companion_id);
  if (!companionId) return validation(ctx.request, { companion_id: [zhOrEn(ctx.lang, '请选择一位陪伴员。', 'Choose a companion.')] });
  const agencyId = agencyIdOf(ctx);
  const rel = relationshipsOf(agencyId).find((r) => r.companion.id === companionId);
  if (!rel) return notFound(ctx.request);
  if (booking.status !== 'confirmed' && booking.status !== 'assigned') return fail(ctx.request, 409, 'CONFLICT');
  if (booking.status === 'assigned' && booking.companion?.id === companionId) return fail(ctx.request, 409, 'CONFLICT');
  if (rel.status !== 'active' || !rel.eligible_services.some((s) => s.id === booking.service.id)) {
    return validation(ctx.request, { companion_id: [zhOrEn(ctx.lang, '该陪伴员目前不能提供此服务。', "This companion can't do this service right now.")] });
  }
  const conflicts = conflictsFor(agencyId, booking.id, companionId, Date.parse(booking.starts_at), Date.parse(booking.ends_at));
  if (conflicts.some((c) => HARD.includes(c.kind))) return slotTaken(ctx);
  if (conflicts.length && body.acknowledge_conflicts !== true) return needsAck(ctx);
  const from = booking.status;
  booking.companion = { id: rel.companion.id, display_name: rel.companion.display_name, avatar_url: rel.companion.avatar_url };
  booking.assigned_at = nowIso();
  record(ctx, booking, from, 'assigned', null);
  audit(ctx, from === 'assigned' ? 'booking.reassigned' : 'booking.assigned', 'booking', booking.id, { companion_id: companionId });
  return respond(ctx, booking);
}

async function reschedule(ctx: MockContext): Promise<Response> {
  const booking = ownBooking(ctx);
  if (!booking) return notFound(ctx.request);
  const body = await jsonBody<Schema<'RescheduleRequest'>>(ctx.request);
  const startMs = typeof body.starts_at === 'string' ? Date.parse(body.starts_at) : Number.NaN;
  const reason = trimmed(body.reason);
  const errors: Record<string, string[]> = {};
  if (Number.isNaN(startMs)) errors.starts_at = [zhOrEn(ctx.lang, '请选择新的日期和时间。', 'Choose the new date and time.')];
  else if (startMs <= now().getTime()) errors.starts_at = [zhOrEn(ctx.lang, '请选择未来的时间。', 'Choose a time in the future.')];
  else if (startMs === Date.parse(booking.starts_at)) errors.starts_at = [zhOrEn(ctx.lang, '请选择与当前不同的时间。', 'Choose a different time from the current one.')];
  if (reason.length > 500) errors.reason = [zhOrEn(ctx.lang, '原因不能超过 500 个字符。', 'Use 500 characters or fewer.')];
  if (Object.keys(errors).length) return validation(ctx.request, errors);
  if (!OPEN.includes(booking.status)) return fail(ctx.request, 409, 'CONFLICT');
  const endMs = startMs + booking.duration_minutes * MINUTE_MS;
  if (booking.companion && booking.status !== 'pending') {
    const conflicts = conflictsFor(agencyIdOf(ctx), booking.id, booking.companion.id, startMs, endMs);
    if (conflicts.some((c) => HARD.includes(c.kind))) return slotTaken(ctx);
    if (conflicts.length && body.acknowledge_conflicts !== true) return needsAck(ctx);
  }
  const previous = booking.starts_at;
  booking.starts_at = iso(startMs);
  booking.ends_at = iso(endMs);
  // Same duration and price (contract). The history keeps the status and records why.
  record(ctx, booking, booking.status, booking.status, reason || null);
  audit(ctx, 'booking.rescheduled', 'booking', booking.id, { from: previous, to: booking.starts_at, ...(reason ? { reason } : {}) });
  return respond(ctx, booking);
}

export const agencyBookingHandlers = [
  handle('agencyListBookingStatusHistory', statusHistory),
  handle('agencyCheckBookingConflicts', checkConflicts),
  handle('agencyConfirmBooking', confirm),
  handle('agencyDeclineBooking', decline),
  handle('agencyAssignCompanion', assign),
  handle('agencyRescheduleBooking', reschedule),
  handle('agencyCancelBooking', cancel),
  handle('agencyRefundBooking', refund),
];
