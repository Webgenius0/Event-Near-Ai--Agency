import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';

const PENDING = '1001'; // EN-1001 · Hudson · pending · Nov 20 19:00–21:00Z · service 201
const ASSIGNED_MEI = '1006'; // EN-1006 · Hudson · assigned to Mei L. · 90 min
const COMPLETED = '1010';
const MEI = '141'; // also has a Hudson visit (6086) during EN-1001 and a Lotus Bridge visit on Nov 18 15:00–17:00Z
const ROSA = '143';
const WEN = '150'; // Lotus Bridge only
const LOTUS_SERVICE = '211';

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('agency booking actions (docs/08 §6)', () => {
  it('confirm → assign: allowed_actions follow the status, a repeated key replays, a new key on a confirmed booking is 409', async () => {
    await signIn(HUDSON_ADMIN);
    const confirmed = await agencyRepository.confirmBooking(PENDING, 'key-confirm-1');
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.allowed_actions).toEqual(expect.arrayContaining(['assign', 'reschedule', 'cancel']));
    expect(confirmed.allowed_actions).not.toContain('confirm');
    expect((await agencyRepository.confirmBooking(PENDING, 'key-confirm-1')).status).toBe('confirmed'); // replay
    expect((await errorOf(agencyRepository.confirmBooking(PENDING, 'key-confirm-2'))).code).toBe('CONFLICT');

    // Mei already has a Hudson visit at that time → own_booking (with id) → hard → 409 SLOT_UNAVAILABLE.
    const meiConflicts = await agencyRepository.bookingConflicts(PENDING, { companionId: MEI });
    expect(meiConflicts).toEqual([expect.objectContaining({ kind: 'own_booking', booking_id: '6086' })]);
    expect((await errorOf(agencyRepository.assignCompanion(PENDING, { companion_id: MEI, acknowledge_conflicts: true }, 'key-assign-1'))).code).toBe('SLOT_UNAVAILABLE');

    expect(await agencyRepository.bookingConflicts(PENDING, { companionId: ROSA })).toEqual([]);
    const assigned = await agencyRepository.assignCompanion(PENDING, { companion_id: ROSA, acknowledge_conflicts: false }, 'key-assign-2');
    expect(assigned.status).toBe('assigned');
    expect(assigned.companion?.display_name).toBe('Rosa D.');
    expect((await agencyRepository.bookingHistory(PENDING)).map((h) => h.to)).toEqual(['pending', 'confirmed', 'assigned']);
  });

  it('assign needs a companion who is active and eligible for the service (422)', async () => {
    await signIn(HUDSON_ADMIN);
    await agencyRepository.confirmBooking(PENDING, 'k1');
    const notEligible = await errorOf(agencyRepository.assignCompanion(PENDING, { companion_id: '142', acknowledge_conflicts: false }, 'k2')); // Daniel: not on service 201
    expect(notEligible.code).toBe('VALIDATION_ERROR');
    expect(notEligible.fieldErrors.companion_id).toBeDefined();
    expect((await errorOf(agencyRepository.assignCompanion(PENDING, { companion_id: WEN, acknowledge_conflicts: false }, 'k3'))).code).toBe('NOT_FOUND');
  });

  it('decline needs a reason, refunds in full (Proposed); closed bookings cannot be cancelled', async () => {
    await signIn(HUDSON_ADMIN);
    expect((await errorOf(agencyRepository.declineBooking(PENDING, '  ', 'd1'))).fieldErrors.reason).toBeDefined();
    const declined = await agencyRepository.declineBooking(PENDING, 'No companion is free that evening.', 'd2');
    expect(declined).toMatchObject({ status: 'declined', payment_status: 'refunded', status_reason: 'No companion is free that evening.' });
    expect(declined.allowed_actions).toEqual(['message']); // the booking chat stays; no more status actions
    expect((await errorOf(agencyRepository.cancelBooking(COMPLETED, 'Family asked to cancel', 'c1'))).code).toBe('CONFLICT');
  });

  it('reschedule: another agency’s visit is only "unavailable" (no id); outside usual hours must be acknowledged', async () => {
    await signIn(HUDSON_ADMIN);
    const clash = '2026-11-18T15:30:00Z';
    const conflicts = await agencyRepository.bookingConflicts(ASSIGNED_MEI, { companionId: MEI, startsAt: clash, durationMinutes: 90 });
    expect(conflicts).toEqual([{ companion_id: MEI, kind: 'unavailable', starts_at: '2026-11-18T15:00:00Z', ends_at: '2026-11-18T17:00:00Z', booking_id: null }]);
    expect((await errorOf(agencyRepository.rescheduleBooking(ASSIGNED_MEI, { starts_at: clash, reason: null, acknowledge_conflicts: true }, 'r1'))).code).toBe('SLOT_UNAVAILABLE');

    const early = '2026-11-20T13:00:00Z'; // Mei set available time that day from 15:00Z
    const soft = await errorOf(agencyRepository.rescheduleBooking(ASSIGNED_MEI, { starts_at: early, reason: null, acknowledge_conflicts: false }, 'r2'));
    expect(soft.fieldErrors.acknowledge_conflicts).toBeDefined();
    const moved = await agencyRepository.rescheduleBooking(ASSIGNED_MEI, { starts_at: early, reason: 'Family asked for a morning visit', acknowledge_conflicts: true }, 'r3');
    expect(moved).toMatchObject({ status: 'assigned', starts_at: early, ends_at: '2026-11-20T14:30:00Z' });
    const last = (await agencyRepository.bookingHistory(ASSIGNED_MEI)).at(-1);
    expect(last).toMatchObject({ from: 'assigned', to: 'assigned', reason: 'Family asked for a morning visit' });
    expect((await errorOf(agencyRepository.rescheduleBooking(ASSIGNED_MEI, { starts_at: '2026-11-01T13:00:00Z', reason: null, acknowledge_conflicts: true }, 'r4'))).fieldErrors.starts_at).toBeDefined();
  });

  it('ISO-A: another agency’s booking is 404 for reads and every action', async () => {
    await signIn(LOTUS_ADMIN);
    for (const call of [
      agencyRepository.booking(PENDING),
      agencyRepository.bookingHistory(PENDING),
      agencyRepository.bookingConflicts(PENDING, {}),
      agencyRepository.confirmBooking(PENDING, 'x1'),
      agencyRepository.declineBooking(PENDING, 'Not ours', 'x2'),
      agencyRepository.assignCompanion(PENDING, { companion_id: MEI, acknowledge_conflicts: false }, 'x3'),
    ]) {
      expect((await errorOf(call)).code).toBe('NOT_FOUND');
    }
  });
});

describe('agency services (G-27–G-34)', () => {
  it('create validates, then the service is listed; deactivate and eligibility stay in step with the companion', async () => {
    await signIn(HUDSON_ADMIN);
    const invalid = await errorOf(agencyRepository.createService({ name: '', durations_minutes: [20] } as never));
    expect(Object.keys(invalid.fieldErrors).sort()).toEqual(['category', 'description', 'durations_minutes', 'hourly_rate', 'name']);

    const created = await agencyRepository.createService({
      category: 'outings_social',
      name: 'Riverside Park sunset walk',
      description: 'A gentle walk along the Hudson with a stop for tea.',
      hourly_rate: { amount_cents: 4400, currency: 'USD' },
      durations_minutes: [120, 60],
      availability: [{ weekday: 6, start_time: '15:00', end_time: '19:00' }],
    });
    expect(created).toMatchObject({ status: 'active', durations_minutes: [60, 120], eligible_companion_count: 0, eligible_companions: [] });
    const listed = await agencyRepository.services({ perPage: 100, filter: { category: 'outings_social' } });
    expect(listed.data.map((s) => s.name)).toContain('Riverside Park sunset walk');

    const withRosa = await agencyRepository.setServiceCompanions(created.id, [ROSA]);
    expect(withRosa.eligible_companions?.map((c) => c.id)).toEqual([ROSA]);
    expect((await agencyRepository.companion(ROSA)).eligible_services.map((s) => s.id)).toContain(created.id);

    expect((await agencyRepository.updateService(created.id, { status: 'inactive' })).status).toBe('inactive');
    expect((await errorOf(agencyRepository.setServiceCompanions(created.id, [WEN]))).code).toBe('VALIDATION_ERROR');
  });

  it('another agency’s service is 404', async () => {
    await signIn(HUDSON_ADMIN);
    expect((await errorOf(agencyRepository.service(LOTUS_SERVICE))).code).toBe('NOT_FOUND');
    expect((await errorOf(agencyRepository.updateService(LOTUS_SERVICE, { status: 'inactive' }))).code).toBe('NOT_FOUND');
  });

  it('refund after the visit: part, then the rest; too much is 422, nothing left is 409', async () => {
    await signIn(HUDSON_ADMIN);
    const before = await agencyRepository.booking(COMPLETED);
    const total = before.refundable_cents ?? 0;
    expect(total).toBeGreaterThan(0);
    expect(before.allowed_actions).toContain('refund');

    const part = await agencyRepository.refundBooking(COMPLETED, { amount_cents: 1000, note: 'Companion was 40 minutes late' }, 'key-refund-1');
    expect(part.payment_status).toBe('partially_refunded');
    expect(part.refundable_cents).toBe(total - 1000);
    expect(part.status).toBe('completed');

    const tooMuch = await errorOf(agencyRepository.refundBooking(COMPLETED, { amount_cents: total, note: null }, 'key-refund-2'));
    expect(tooMuch.fieldErrors.amount_cents?.[0]).toBeTruthy();

    const rest = await agencyRepository.refundBooking(COMPLETED, { amount_cents: total - 1000, note: null }, 'key-refund-3');
    expect(rest.payment_status).toBe('refunded');
    expect(rest.allowed_actions).not.toContain('refund');
    expect((await errorOf(agencyRepository.refundBooking(COMPLETED, { amount_cents: 1, note: null }, 'key-refund-4'))).code).toBe('CONFLICT');
  });
});
