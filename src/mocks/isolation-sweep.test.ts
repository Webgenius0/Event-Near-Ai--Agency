import { describe, expect, it } from 'vitest';
import { apiUrl, newIdempotencyKey } from '@/lib/api/client';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';
import { AGENCY_REPORT_TYPE_VALUES, EXPORT_RESOURCE_VALUES } from '@/types/api.generated';
import { API_OPERATIONS } from '@/types/operations.generated';
import type { ApiOperation } from '@/types/operations.generated';
import bookingsFixture from './fixtures/bookings.json';
import companionsFixture from './fixtures/companions.json';
import documentsFixture from './fixtures/documents.json';
import invitationsFixture from './fixtures/invitations.json';
import messagingFixture from './fixtures/messaging.json';
import paymentsFixture from './fixtures/payments.json';
import servicesFixture from './fixtures/services.json';

/**
 * TASK-023 / README §12.1 — isolation for EVERY agency-scoped operation, driven by the contract
 * (operations.generated.ts `x-isolation`), not by a hand-picked list. For both demo agencies:
 *  1. every ISO-A / ISO-P operation with a record in its path answers the other agency's record exactly like a
 *     record that does not exist (404 NOT_FOUND — never 200, never 403, nothing that reveals it exists);
 *  2. the same operation still works on the agency's own record (so the 404 is isolation, not a dead route);
 *  3. no ISO-A read (lists, reports, exports, own records) contains anything of the other agency.
 * Record ids come from the fixtures, so new fixtures are covered without editing this file.
 */
type AgencyId = '11' | '12';
type Ref = { id: string; agency?: { id: string } };

const MISSING = '999999';
const TENANT_PARAMS = ['booking_id', 'payment_id', 'service_id', 'family_id', 'companion_id', 'document_id', 'invitation_id', 'conversation_id', 'attachment_id'] as const;
type TenantParam = (typeof TENANT_PARAMS)[number];

const bookings = (bookingsFixture as unknown as { bookings: (Ref & { reference: string; family: { id: string; full_name: string } })[] }).bookings;
const agencyCompanions = (companionsFixture as unknown as { agency_companions: Record<string, { companion: { id: string } }[]> }).agency_companions;
const documents = (documentsFixture as unknown as { documents: (Ref & { companion: { id: string } })[] }).documents;
const invitations = (invitationsFixture as unknown as { invitations: Ref[] }).invitations;
const messaging = messagingFixture as unknown as { conversations: Ref[]; messages: Record<string, { attachments?: { id: string }[] }[]> };
const conversations = messaging.conversations;
/** Chat photos with the agency of their conversation. */
const attachments = Object.entries(messaging.messages).flatMap(([conversationId, rows]) =>
  rows.flatMap((m) => (m.attachments ?? []).map((a) => ({ id: a.id, agency: conversations.find((c) => c.id === conversationId)?.agency }))),
);
const payments = (paymentsFixture as unknown as { payments: Ref[] }).payments;
const services = (servicesFixture as unknown as { services: (Ref & { agency_id?: string })[] }).services;

const agencyOf = (r: Ref & { agency_id?: string }) => r.agency?.id ?? r.agency_id;
const companionsOf = (a: AgencyId) => new Set((agencyCompanions[a] ?? []).map((r) => r.companion.id));
const familiesOf = (a: AgencyId) => new Set(bookings.filter((b) => agencyOf(b) === a).map((b) => b.family.id));
const other = (a: AgencyId): AgencyId => (a === '11' ? '12' : '11');

/** A record of agency [a] that agency [other(a)] has no relationship with (shared companions / families excluded). */
function onlyOf(a: AgencyId): Record<TenantParam, string> {
  const pick = <T extends Ref>(rows: T[], test: (r: T) => boolean, what: string) => {
    const row = rows.find(test);
    if (!row) throw new Error(`fixtures: no ${what} only for agency ${a}`);
    return row.id;
  };
  const theirCompanions = companionsOf(other(a));
  const theirFamilies = familiesOf(other(a));
  const shared = [...companionsOf(a)].find((id) => theirCompanions.has(id));
  return {
    booking_id: pick(bookings, (b) => agencyOf(b) === a, 'booking'),
    payment_id: pick(payments, (p) => agencyOf(p) === a, 'payment'),
    service_id: pick(services, (s) => agencyOf(s) === a, 'service'),
    family_id: [...familiesOf(a)].find((id) => !theirFamilies.has(id)) ?? '',
    companion_id: [...companionsOf(a)].find((id) => !theirCompanions.has(id)) ?? '',
    // Hardest case: a document of a companion BOTH agencies work with (README §12.2) — still only its own agency.
    document_id: pick(documents, (d) => agencyOf(d) === a && (shared === undefined || d.companion.id === shared), 'document'),
    invitation_id: pick(invitations, (i) => agencyOf(i) === a, 'invitation'),
    conversation_id: pick(conversations, (c) => agencyOf(c) === a, 'conversation'),
    attachment_id: pick(attachments, (x) => agencyOf(x) === a, 'chat photo'),
  };
}

/** In the contract but not called by any Phase 1 web screen, so not mocked yet (the fallback answers 500 NOT_MOCKED). */
const NOT_MOCKED_ON_WEB = ['agencyListReviews'];
/** Operations with required query parameters (contract RangeFrom / RangeTo, at most 42 days). */
const REQUIRED_QUERY: Record<string, string> = {
  agencyGetCompanionAvailability: 'from=2026-11-15T05:00:00Z&to=2026-11-22T05:00:00Z',
  agencyGetSchedule: 'from=2026-11-15T05:00:00Z&to=2026-11-22T05:00:00Z',
};

const paramsOf = (op: ApiOperation) => [...op.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
const contractScoped = API_OPERATIONS.filter((op) => (op.isolation === 'ISO-A' || op.isolation === 'ISO-P') && op.roles.includes('agency_admin'));
const scoped = contractScoped.filter((op) => !NOT_MOCKED_ON_WEB.includes(op.id));
const withRecord = scoped.filter((op) => paramsOf(op).some((p) => (TENANT_PARAMS as readonly string[]).includes(p)));

function fill(op: ApiOperation, ids: Partial<Record<string, string>>) {
  const path = op.path.replace(/\{(\w+)\}/g, (_, p: string) => encodeURIComponent(ids[p] ?? MISSING));
  return REQUIRED_QUERY[op.id] ? `${path}?${REQUIRED_QUERY[op.id]}` : path;
}

async function call(op: ApiOperation, path: string) {
  const write = op.method !== 'GET';
  const response = await fetch(apiUrl(path), {
    method: op.method,
    credentials: 'include',
    headers: { Accept: 'application/json', ...(write && { 'Content-Type': 'application/json' }), ...(op.idempotent && { 'Idempotency-Key': newIdempotencyKey() }) },
    body: write ? '{}' : undefined,
  });
  const text = await response.text();
  let code: string | undefined;
  try {
    code = (JSON.parse(text) as { code?: string }).code;
  } catch {
    code = undefined;
  }
  return { status: response.status, code, text };
}

describe('contract-driven tenant isolation sweep (README §12.1)', () => {
  it('covers every agency-scoped operation of the contract', () => {
    expect(scoped.length).toBeGreaterThanOrEqual(48);
    // Every record parameter of an agency-scoped path is one this sweep knows how to fill.
    const unknown = withRecord.flatMap(paramsOf).filter((p) => !(TENANT_PARAMS as readonly string[]).includes(p) && p !== 'report_type' && p !== 'export_resource');
    expect(unknown).toEqual([]);
    expect(Object.keys(REQUIRED_QUERY).every((id) => API_OPERATIONS.some((op) => op.id === id))).toBe(true);
  });

  it('operations left out are exactly the ones no web screen calls yet (mock one → remove it here)', async () => {
    await signIn(HUDSON_ADMIN);
    for (const id of NOT_MOCKED_ON_WEB) {
      const op = contractScoped.find((o) => o.id === id)!;
      expect((await call(op, fill(op, {}))).status, `${id} is mocked now — add it to the sweep`).toBe(500);
    }
  });

  for (const [email, me] of [
    [LOTUS_ADMIN, '12'],
    [HUDSON_ADMIN, '11'],
  ] as const) {
    const theirs = onlyOf(other(me));
    const mine = onlyOf(me);

    it(`agency ${me}: the other agency's records answer exactly like missing ones on all ${withRecord.length} record operations`, async () => {
      await signIn(email);
      const leaks: string[] = [];
      for (const op of withRecord) {
        const params = paramsOf(op);
        const foreign = await call(op, fill(op, { ...mine, ...Object.fromEntries(params.filter((p) => p in theirs).map((p) => [p, theirs[p as TenantParam]])) }));
        const missing = await call(op, fill(op, { ...mine, ...Object.fromEntries(params.filter((p) => p in theirs).map((p) => [p, MISSING])) }));
        if (foreign.status !== 404 || foreign.code !== 'NOT_FOUND') leaks.push(`${op.method} ${op.path}: ${foreign.status} ${foreign.code ?? ''} (expected 404 NOT_FOUND)`);
        else if (foreign.text !== missing.text) leaks.push(`${op.method} ${op.path}: body differs from a missing record`);
      }
      expect(leaks).toEqual([]);
    });

    it(`agency ${me}: the same GET operations work on its own records (the 404s above are isolation, not dead routes)`, async () => {
      await signIn(email);
      const broken: string[] = [];
      for (const op of withRecord.filter((o) => o.method === 'GET')) {
        const own = await call(op, fill(op, mine));
        if (own.status !== 200) broken.push(`${op.method} ${op.path}: ${own.status} ${own.code ?? ''}`);
      }
      expect(broken).toEqual([]);
    });

    it(`agency ${me}: no read of any agency-scoped operation contains the other agency's data`, async () => {
      await signIn(email);
      const otherAgency = other(me);
      const canaries = [
        `"agency":{"id":"${otherAgency}"`,
        `"agency_id":"${otherAgency}"`,
        ...bookings.filter((b) => agencyOf(b) === otherAgency).map((b) => `"${b.reference}"`),
      ];
      const leaks: string[] = [];
      const exported: string[] = [];
      let ownSeen = 0; // the same patterns DO find this agency's own data, so a miss above is real
      const ownCanary = `"agency":{"id":"${me}"`;
      for (const op of scoped.filter((o) => o.method === 'GET')) {
        const paths =
          op.path.includes('{report_type}') ? AGENCY_REPORT_TYPE_VALUES.map((t) => op.path.replace('{report_type}', t))
          : op.path.includes('{export_resource}') ? EXPORT_RESOURCE_VALUES.map((r) => op.path.replace('{export_resource}', r))
          : [fill(op, mine)];
        for (const path of paths) {
          const { status, text } = await call(op, `${path}${path.includes('?') ? '&' : '?'}per_page=100`);
          // Exports an agency may not run (agencies, audit_logs, …) answer 404; every other read must answer.
          if (status !== 200 && !(op.path.includes('{export_resource}') && status === 404)) leaks.push(`${path}: ${status} (a read must answer, or the check proves nothing)`);
          if (op.path.includes('{export_resource}') && status === 200) exported.push(path.split('/').pop()!.split('?')[0]!);
          const compact = text.replace(/\s/g, '');
          if (compact.includes(ownCanary)) ownSeen++;
          const hit = canaries.find((c) => compact.includes(c));
          if (hit) leaks.push(`${path}: contains ${hit}`);
        }
      }
      expect(leaks).toEqual([]);
      expect(ownSeen).toBeGreaterThan(5);
      expect(exported).toEqual(expect.arrayContaining(['bookings', 'payments']));
      expect(exported).not.toContain('agencies');
      expect(exported).not.toContain('audit_logs');
    });
  }
});
