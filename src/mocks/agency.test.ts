import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/errors';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';

const HARLEM_ADMIN = 'denise.carter@harlemhearth.example'; // agency 13, nothing set up
const MEI = '141'; // shared: active with Hudson (11) and Lotus Bridge (12)
const WEN = '150'; // Lotus Bridge only
const GRACE = '121'; // family of both agencies
const XIUYING = '124'; // family of Lotus Bridge only

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe('agency surface (ISO-A)', () => {
  it('suspending a shared companion in agency A leaves agency B unchanged', async () => {
    await signIn(HUDSON_ADMIN);
    const suspended = await agencyRepository.suspendCompanion(MEI, 'Paused while we re-check references');
    expect(suspended.status).toBe('suspended');
    expect((await agencyRepository.companion(MEI)).status_reason).toBe('Paused while we re-check references');

    await signIn(LOTUS_ADMIN);
    const atLotus = await agencyRepository.companion(MEI);
    expect(atLotus.status).toBe('active');
    expect(atLotus.status_reason).toBeNull();

    await signIn(HUDSON_ADMIN);
    expect((await agencyRepository.activateCompanion(MEI)).status).toBe('active');
  });

  it('another agency’s companion, family, document and invitation are 404 — like a missing record', async () => {
    await signIn(HUDSON_ADMIN);
    for (const call of [
      agencyRepository.companion(WEN),
      agencyRepository.companion('999999'),
      agencyRepository.suspendCompanion(WEN, null),
      agencyRepository.documents(WEN, { perPage: 20 }),
      agencyRepository.family(XIUYING),
      agencyRepository.familyBookings(XIUYING, { perPage: 20 }),
      agencyRepository.approveDocument('604'), // Lotus Bridge's request to Mei
      agencyRepository.resendInvitation('705'), // Lotus Bridge's invitation
    ]) {
      expect((await errorOf(call)).code).toBe('NOT_FOUND');
    }
  });

  it('lists only the session agency’s rows', async () => {
    await signIn(LOTUS_ADMIN);
    const companions = await agencyRepository.companions({ perPage: 100 });
    expect(companions.data.map((c) => c.companion.id).sort()).toEqual(['141', '142', '143', '150', '151', '152']); // 143 Rosa: invited
    const families = await agencyRepository.families({ perPage: 100 });
    // ADR-018: one agency per family — Grace Chen belongs to Hudson only; Kevin Lau (129) is a Lotus Bridge family.
    expect(families.data.map((f) => f.family.id).sort()).toEqual(['124', '129']);
    expect(families.data.map((f) => f.family.id)).not.toContain(GRACE);
    const kevin = await agencyRepository.familyBookings('129', { perPage: 100 });
    expect(kevin.data.length).toBeGreaterThan(0);
    expect(kevin.data.every((b) => b.agency.id === '12')).toBe(true);
    expect(kevin.meta.total).toBe(4); // the 4 Lan Lau visits that used to sit on Grace's account
    const invitations = await agencyRepository.invitations({ perPage: 100 });
    expect(invitations.data.every((i) => i.agency.id === '12')).toBe(true);
    // Mei's documents at Lotus Bridge are not the ones Hudson requested.
    const docs = await agencyRepository.documents(MEI, { perPage: 100 });
    expect(docs.data.every((d) => d.agency.id === '12')).toBe(true);
    const conversations = await agencyRepository.familyConversations('129', { perPage: 100 });
    expect(conversations.data.every((c) => c.agency.id === '12')).toBe(true);
  });

  it('availability: another agency’s visit is only "unavailable", without a booking id or reason', async () => {
    await signIn(HUDSON_ADMIN);
    const ranges = await agencyRepository.availability(MEI, '2026-11-18T05:00:00Z', '2026-11-21T05:00:00Z');
    const own = ranges.find((r) => r.booking_id === '1006');
    expect(own?.state).toBe('booked');
    const lotusVisit = ranges.find((r) => r.starts_at === '2026-11-18T15:00:00Z'); // Lotus Bridge booking 1033
    expect(lotusVisit).toMatchObject({ state: 'unavailable', booking_id: null });
    expect(ranges.find((r) => r.starts_at === '2026-11-19T14:00:00Z')).toMatchObject({ state: 'unavailable', booking_id: null });
    expect(JSON.stringify(ranges)).not.toContain('Dentist');
    expect((await errorOf(agencyRepository.availability(MEI, '2026-11-01T00:00:00Z', '2026-12-31T00:00:00Z'))).code).toBe('VALIDATION_ERROR');
  });

  it('document review: reject needs a reason; only documents under review can change', async () => {
    await signIn(HUDSON_ADMIN);
    expect((await errorOf(agencyRepository.rejectDocument('627', '  '))).fieldErrors.reason).toBeDefined();
    const rejected = await agencyRepository.rejectDocument('627', 'The photo is blurry — please upload a clearer scan.');
    expect(rejected).toMatchObject({ status: 'rejected', rejection_reason: 'The photo is blurry — please upload a clearer scan.' });
    expect((await errorOf(agencyRepository.approveDocument('627'))).code).toBe('CONFLICT');
    expect((await agencyRepository.approveDocument('621')).status).toBe('approved');
    const priya = await agencyRepository.companion('149');
    expect(priya.documents).toMatchObject({ under_review: 0, rejected: 1, missing: 2 });
    const requested = await agencyRepository.requestDocument('149', { type: 'tb_test', type_label: 'TB test result', required: true });
    expect(requested).toMatchObject({ status: 'missing', agency: { id: '11' } });
  });

  it('invitations: new email, existing companion account, duplicates, resend and withdraw', async () => {
    await signIn(HUDSON_ADMIN);
    const fresh = await agencyRepository.invite({ email: 'samira.haddad@example.com', full_name: 'Samira Haddad' });
    expect(fresh).toMatchObject({ status: 'pending', existing_account: false });
    // Wen works only with Lotus Bridge: Hudson learns just that she will see it in the app.
    const existing = await agencyRepository.invite({ email: 'wen.zhao@example.com' });
    expect(existing.existing_account).toBe(true);
    expect(Object.keys(existing)).not.toContain('agencies');
    expect((await errorOf(agencyRepository.invite({ email: 'samira.haddad@example.com' }))).code).toBe('CONFLICT');
    expect((await errorOf(agencyRepository.invite({ email: 'mei.lin@example.com' }))).code).toBe('CONFLICT'); // already active here
    expect((await agencyRepository.resendInvitation('703')).status).toBe('pending'); // expired → sent again
    expect((await agencyRepository.revokeInvitation(fresh.id)).status).toBe('revoked');
    expect((await errorOf(agencyRepository.revokeInvitation(fresh.id))).code).toBe('CONFLICT');
  });

  it('overview: KPIs from the agency’s own rows; a new agency gets the G-07 state', async () => {
    await signIn(HUDSON_ADMIN);
    const hudson = await agencyRepository.overview();
    expect(hudson.is_new_agency).toBe(false);
    expect(hudson.kpis.families).toBe(4);
    expect(hudson.attention.documents_to_review).toBe(2);
    expect(hudson.attention.stripe_action_required).toBe(false);
    await signIn(HARLEM_ADMIN);
    const harlem = await agencyRepository.overview();
    expect(harlem.is_new_agency).toBe(true);
    expect(harlem.setup_checklist).toMatchObject({ has_active_service: false, has_active_companion: false, payouts_enabled: false });
    expect((await agencyRepository.stripeAccount()).status).toBe('not_started');
  });
});
