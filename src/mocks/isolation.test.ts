import { describe, expect, it } from 'vitest';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { bookingsRepository } from '@/lib/api/repositories/bookings.repository';
import { HUDSON_ADMIN, LOTUS_ADMIN, SUPER_ADMIN, signIn } from '@/test/accounts';
import { overrideMockSettingsForTests } from './runtime';

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).status).toBe(status);
  expect((error as ApiError).code).toBe(code);
}

describe('mock tenant isolation (ISO-A) and role gate', () => {
  it('agency A gets 404 for a booking of agency B — same answer as a missing record', async () => {
    await signIn(HUDSON_ADMIN); // agency 11
    await expectError(bookingsRepository.get('agency', '1031'), 404, 'NOT_FOUND'); // Lotus Bridge (12)
    await expectError(bookingsRepository.get('agency', '999999'), 404, 'NOT_FOUND');
    const own = await bookingsRepository.get('agency', '1001');
    expect(own.agency.id).toBe('11');
  });

  it('and the other way round', async () => {
    await signIn(LOTUS_ADMIN);
    await expectError(bookingsRepository.get('agency', '1001'), 404, 'NOT_FOUND');
    expect((await bookingsRepository.get('agency', '1031')).agency.id).toBe('12');
  });

  it('agency lists contain only the session agency, even when filtering by another agency id', async () => {
    await signIn(LOTUS_ADMIN);
    const page = await bookingsRepository.list('agency', { perPage: 100, filter: { agency_id: '11' } });
    expect(page.meta.total).toBe(0);
    const all = await bookingsRepository.list('agency', { perPage: 100 });
    expect(all.meta.total).toBe(10);
    expect(all.data.every((b) => b.agency.id === '12')).toBe(true);
  });

  it('Hudson sees its core bookings plus the 1,200-row table set', async () => {
    await signIn(HUDSON_ADMIN);
    expect((await bookingsRepository.list('agency', { perPage: 20 })).meta).toMatchObject({ total: 1225, last_page: 62 });
    overrideMockSettingsForTests({ largeDataset: false });
    expect((await bookingsRepository.list('agency', { perPage: 20 })).meta.total).toBe(25);
  });

  it('computes allowed_actions per caller from the state machine (no "mark completed")', async () => {
    await signIn(HUDSON_ADMIN);
    expect((await bookingsRepository.get('agency', '1001')).allowed_actions).toEqual(['confirm', 'decline', 'reschedule', 'cancel', 'message']);
    expect((await bookingsRepository.get('agency', '1004')).allowed_actions).toEqual(['assign', 'reschedule', 'cancel', 'message']);
    // A completed visit with a held payment: refund (e.g. the companion was late) + the chat.
    expect((await bookingsRepository.get('agency', '1009')).allowed_actions).toEqual(['refund', 'message']);
    await signIn(SUPER_ADMIN);
    expect((await bookingsRepository.get('admin', '1001')).allowed_actions).toEqual([]);
  });

  it('wrong role → 403 before any record is loaded', async () => {
    await signIn(HUDSON_ADMIN);
    await expectError(bookingsRepository.list('admin', {}), 403, 'FORBIDDEN');
    await signIn(SUPER_ADMIN);
    await expectError(bookingsRepository.list('agency', {}), 403, 'FORBIDDEN');
    // Operations without a dedicated handler still get the contract role gate (fallback handler).
    await expectError(apiClient.get('/agency/overview'), 403, 'FORBIDDEN');
  });

  it('super_admin sees every agency', async () => {
    await signIn(SUPER_ADMIN);
    const page = await bookingsRepository.list('admin', { perPage: 100, filter: { agency_id: '12' } });
    expect(page.meta.total).toBe(10);
  });

  it('no session → 401 UNAUTHENTICATED', async () => {
    await expectError(bookingsRepository.list('agency', {}), 401, 'UNAUTHENTICATED');
  });

  it('🔑 operations require an Idempotency-Key', async () => {
    await signIn(HUDSON_ADMIN);
    const error = await apiClient.post('/agency/bookings/1001/decline', { reason: 'Fully booked that day' }).catch((e: unknown) => e);
    expect((error as ApiError).code).toBe('VALIDATION_ERROR');
    expect((error as ApiError).fieldErrors['Idempotency-Key']).toBeDefined();
  });

  it('validates pagination and sort like the API', async () => {
    await signIn(HUDSON_ADMIN);
    await expectError(bookingsRepository.list('agency', { perPage: 500 }), 422, 'VALIDATION_ERROR');
    await expectError(bookingsRepository.list('agency', { sort: 'price' }), 422, 'VALIDATION_ERROR');
  });

  it('wrong password is a 422 on email; super_admin needs the 2-step code', async () => {
    const { session } = await import('@/lib/api/session');
    const error = (await session.login(HUDSON_ADMIN, 'wrong-password').catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(422);
    expect(error.fieldErrors.email?.[0]).toBe('Email or password is incorrect.');
    const challenge = await session.login(SUPER_ADMIN, 'EverNear-demo-2026');
    expect(challenge.kind).toBe('two_factor');
    if (challenge.kind !== 'two_factor') return;
    await expectError(session.verifyTwoFactor(challenge.challengeId, '000000'), 422, 'VALIDATION_ERROR');
    expect((await session.verifyTwoFactor(challenge.challengeId, '246810')).role).toBe('super_admin');
  });
});
