import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { notificationsRepository } from '@/lib/api/repositories/notifications.repository';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('agency payments, reports, settings mock (ISO-A, TASK-020)', () => {
  it('payments and refunds are the session agency only; another agency’s payment is 404; no Stripe ids', async () => {
    await signIn(HUDSON_ADMIN);
    const page = await agencyRepository.payments({ page: 1, perPage: 100 });
    expect(page.meta.total).toBe(25);
    expect(page.data.every((p) => p.agency.id === '11')).toBe(true);
    expect(page.data.some((p) => 'stripe' in p)).toBe(false);
    expect((await errorOf(agencyRepository.payment('7026'))).status).toBe(404); // Lotus Bridge's
    const refunds = await agencyRepository.refunds({ page: 1, perPage: 100 });
    expect(refunds.data.every((r) => r.agency.id === '11' && !('stripe_refund_id' in r))).toBe(true);

    await signIn(LOTUS_ADMIN);
    expect((await agencyRepository.payments({ page: 1, perPage: 100 })).data.every((p) => p.agency.id === '12')).toBe(true);
  });

  it('financial summary adds up the agency’s own payments', async () => {
    await signIn(HUDSON_ADMIN);
    const all = (await agencyRepository.payments({ page: 1, perPage: 100 })).data;
    const summary = await agencyRepository.financialSummary({});
    expect(summary.payment_count).toBe(all.length);
    expect(summary.collected.amount_cents).toBe(all.reduce((s, p) => s + p.amount.amount_cents, 0));
    expect(summary.refunded.amount_cents).toBe(all.reduce((s, p) => s + p.refunded_amount.amount_cents, 0));
  });

  it('filters and sort are applied on the server; a bad sort is 422', async () => {
    await signIn(HUDSON_ADMIN);
    const held = await agencyRepository.payments({ page: 1, perPage: 100, filter: { payment_status: 'paid_held' } });
    expect(held.data.length).toBe(10);
    const byAmount = await agencyRepository.payments({ page: 1, perPage: 100, sort: '-amount' });
    const amounts = byAmount.data.map((p) => p.amount.amount_cents);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    expect((await errorOf(agencyRepository.payments({ page: 1, perPage: 20, sort: 'amount' }))).status).toBe(422);
  });

  it('CSV exports: payments, refunds and every report type (ET times, USD amounts)', async () => {
    await signIn(HUDSON_ADMIN);
    const payments = await (await agencyRepository.exportCsv('payments', {})).blob.text();
    expect(payments.split('\n')[0]).toContain('booking_reference,paid_at_et,family,amount_usd');
    expect(payments).toContain('EN-1011');
    expect(payments).not.toContain('EN-1031');
    const refunds = await (await agencyRepository.exportCsv('refunds', {})).blob.text();
    expect(refunds).toContain('booking_declined');
    for (const type of ['bookings', 'payments', 'companions', 'services', 'families', 'reviews'] as const) {
      const report = await agencyRepository.report(type, {});
      expect(report.type).toBe(type);
      expect(report.columns.length).toBeGreaterThan(2);
      const csv = await (await agencyRepository.reportCsv(type, {})).blob.text();
      expect(csv.split('\n').filter(Boolean).length).toBe(report.rows.length + 1);
    }
  });

  it('Stripe onboarding link: available until payouts are enabled', async () => {
    await signIn(HUDSON_ADMIN); // enabled
    expect((await errorOf(agencyRepository.stripeOnboardingLink())).status).toBe(409);
    await signIn(LOTUS_ADMIN); // pending verification
    expect((await agencyRepository.stripeOnboardingLink()).url).toBe('/agency/payouts?stripe_return=demo');
  });

  it('profile and settings: validation (422) and per-agency updates', async () => {
    await signIn(HUDSON_ADMIN);
    const error = await errorOf(agencyRepository.updateProfile({ service_area_zip_codes: ['11201'], phone: '555' }));
    expect(error.status).toBe(422);
    expect(Object.keys(error.fieldErrors).sort()).toEqual(['phone', 'service_area_zip_codes']);
    const updated = await agencyRepository.updateSettings({ visit_photos_enabled: false });
    expect(updated.visit_photos_enabled).toBe(false);
    expect((await agencyRepository.settings()).visit_notes_enabled).toBe(true);
    await signIn(LOTUS_ADMIN);
    expect((await agencyRepository.profile()).id).toBe('12');
  });

  it('notifications are the caller’s own; read-all clears the unread count', async () => {
    await signIn(HUDSON_ADMIN);
    const before = await notificationsRepository.list({ page: 1, perPage: 20 });
    expect(before.unreadCount).toBe(4);
    await notificationsRepository.markAllRead();
    expect((await notificationsRepository.list({ page: 1, perPage: 20 })).unreadCount).toBe(0);
    await signIn(LOTUS_ADMIN);
    expect((await notificationsRepository.list({ page: 1, perPage: 20 })).data.every((n) => n.title !== 'Payment held for EN-1001')).toBe(true);
  });
});
