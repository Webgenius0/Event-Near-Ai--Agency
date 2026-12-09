/**
 * Agency Dashboard surface (TASK-017): overview, Stripe status, companions, documents, invitations, families.
 * Every resolver applies ISO-A: only the session agency's rows; anything else → 404 (never "forbidden").
 * Other agencies' bookings and a companion's blocked time appear only as `unavailable` (REQ-F-002.4).
 */
import type { Schema } from '@/lib/api/types';
import { getDb, nextId, now, nowIso } from '../db';
import { fail, forRole, handle, noContent, notFound, ok, paginate, parseList, validation } from '../engine';
import type { MockContext } from '../engine';
import { zhOrEn } from '../messages';

type AgencyCompanion = Schema<'AgencyCompanion'>;
type CompanionDocument = Schema<'CompanionDocument'>;
type Invitation = Schema<'Invitation'>;
type FamilyInvitation = Schema<'FamilyInvitation'>;
type Booking = Schema<'Booking'>;

const DAY_MS = 86_400_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Mock-only invitation lifetime (the real window is TBD, README §8.8). Matches the fixtures (7 days). */
const MOCK_INVITATION_DAYS = 7;
const MAX_AVAILABILITY_DAYS = 42;

export const agencyIdOf = (ctx: MockContext): string => ctx.user!.agency?.id ?? '';
export const relationshipsOf = (agencyId: string): AgencyCompanion[] => (getDb().agencyCompanions[agencyId] ??= []);
const relationship = (ctx: MockContext): AgencyCompanion | undefined =>
  relationshipsOf(agencyIdOf(ctx)).find((r) => r.companion.id === ctx.params.companion_id);
const agencyBookings = (agencyId: string): Booking[] => getDb().bookings.filter((b) => b.agency.id === agencyId);

export async function jsonBody<T>(request: Request): Promise<Partial<T>> {
  return ((await request.json().catch(() => ({}))) ?? {}) as Partial<T>;
}

export function audit(ctx: MockContext, action: string, targetType: string, targetId: string, metadata: Record<string, unknown> = {}): void {
  const db = getDb();
  db.auditLogs.unshift({
    id: nextId(db.auditLogs),
    actor: { user_id: ctx.user!.id, role: ctx.user!.role, display_name: ctx.user!.full_name },
    action,
    target_type: targetType,
    target_id: targetId,
    agency_id: agencyIdOf(ctx) || null,
    ip: '198.51.100.17',
    metadata,
    created_at: nowIso(),
  } as Schema<'AuditLog'>);
}

/** Keeps the Super Admin view (all associations) in step with an agency-side status change. */
function syncPlatformCompanion(agencyId: string, rel: AgencyCompanion): void {
  const platform = getDb().companions.find((c) => c.id === rel.companion.id);
  const link = platform?.agencies.find((a) => a.agency.id === agencyId);
  if (link) link.status = rel.status;
}

function recountDocuments(agencyId: string, companionId: string): void {
  const rel = relationshipsOf(agencyId).find((r) => r.companion.id === companionId);
  if (!rel) return;
  const counts = { missing: 0, under_review: 0, approved: 0, rejected: 0, expired: 0 };
  for (const d of getDb().documents) if (d.agency.id === agencyId && d.companion.id === companionId) counts[d.status] += 1;
  rel.documents = counts;
}

// ─── Overview (G-06, G-07) ──────────────────────────────────────────────────
function overview(ctx: MockContext): Response {
  const db = getDb();
  const agencyId = agencyIdOf(ctx);
  const bookings = agencyBookings(agencyId);
  const relationships = relationshipsOf(agencyId);
  const services = db.services.filter((s) => s.agency.id === agencyId);
  const agency = db.agencies.find((a) => a.id === agencyId);
  const stripe = db.stripeAccounts[agencyId];
  const nowMs = now().getTime();
  const from = ctx.url.searchParams.get('filter[from]') ?? new Date(nowMs - 30 * DAY_MS).toISOString();
  const to = ctx.url.searchParams.get('filter[to]') ?? new Date(nowMs).toISOString();
  const inPeriod = (iso: string) => Date.parse(iso) >= Date.parse(from) && Date.parse(iso) < Date.parse(to);
  const sum = (rows: Booking[]) => rows.reduce((total, b) => total + b.price.amount_cents, 0);
  const upcoming = bookings.filter((b) => ['pending', 'confirmed', 'assigned'].includes(b.status) && Date.parse(b.starts_at) >= nowMs);
  const data: Schema<'AgencyOverview'> = {
    is_new_agency: bookings.length === 0 && relationships.length === 0 && services.length === 0,
    from,
    to,
    kpis: {
      pending_requests: bookings.filter((b) => b.status === 'pending').length,
      upcoming_visits: upcoming.length,
      active_companions: relationships.filter((r) => r.status === 'active').length,
      families: (db.agencyFamilies[agencyId] ?? []).length,
      completed_visits: bookings.filter((b) => b.status === 'completed' && inPeriod(b.starts_at)).length,
      average_rating: agency?.rating.average ?? null,
      held_amount: { amount_cents: sum(bookings.filter((b) => b.payment_status === 'paid_held' || b.payment_status === 'release_pending')), currency: 'USD' },
      released_amount: { amount_cents: sum(bookings.filter((b) => b.payment_status === 'released')), currency: 'USD' },
    },
    attention: {
      documents_to_review: db.documents.filter((d) => d.agency.id === agencyId && d.status === 'under_review').length,
      unassigned_bookings: bookings.filter((b) => b.status === 'confirmed' && b.companion === null).length,
      open_issues: bookings.reduce((n, b) => n + (b.open_issue_count ?? 0), 0),
      stripe_action_required: stripe ? stripe.status !== 'enabled' : true,
    },
    setup_checklist: {
      profile_complete: Boolean(agency?.about && agency.phone && agency.email),
      has_active_service: services.some((s) => s.status === 'active'),
      has_active_companion: relationships.some((r) => r.status === 'active'),
      payouts_enabled: stripe?.payouts_enabled ?? false,
    },
  };
  return ok(data);
}

function stripeAccount(ctx: MockContext): Response {
  const account = getDb().stripeAccounts[agencyIdOf(ctx)] ?? {
    status: 'not_started',
    charges_enabled: false,
    payouts_enabled: false,
    requirements_due: [],
    disabled_reason: null,
    updated_at: null,
  };
  return ok(account);
}

// ─── Companions (G-08–G-20) ──────────────────────────────────────────────────
const COMPANION_SORTS = new Set(['name', '-activated_at', '-upcoming_booking_count']);

function listCompanions(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  if (params.sort && !COMPANION_SORTS.has(params.sort)) return validation(ctx.request, { sort: ['Allowed: name, -activated_at, -upcoming_booking_count.'] });
  const search = params.filter.search?.trim().toLowerCase();
  const statuses = params.filter.status?.split(',');
  const rows = relationshipsOf(agencyIdOf(ctx)).filter((r) => {
    if (statuses && !statuses.includes(r.status)) return false;
    if (params.filter.service_id && !r.eligible_services.some((s) => s.id === params.filter.service_id)) return false;
    if (search && ![r.companion.full_name, r.companion.email, r.companion.display_name].join(' ').toLowerCase().includes(search)) return false;
    return true;
  });
  const sort = params.sort ?? 'name';
  rows.sort((a, b) => {
    if (sort === '-activated_at') return Date.parse(b.activated_at ?? '1970-01-01') - Date.parse(a.activated_at ?? '1970-01-01');
    if (sort === '-upcoming_booking_count') return b.upcoming_booking_count - a.upcoming_booking_count;
    return a.companion.full_name.localeCompare(b.companion.full_name);
  });
  const page = paginate(rows, params);
  return ok(page.data, { meta: page.meta });
}

function getCompanion(ctx: MockContext): Response {
  const rel = relationship(ctx);
  return rel ? ok(rel) : notFound(ctx.request);
}

function activateCompanion(ctx: MockContext): Response {
  const rel = relationship(ctx);
  if (!rel) return notFound(ctx.request);
  // Invited companions become active only by accepting; an active one has nothing to change.
  if (rel.status === 'active' || rel.status === 'invited') return fail(ctx.request, 409, 'CONFLICT');
  rel.status = 'active';
  rel.status_reason = null;
  rel.activated_at ??= nowIso();
  syncPlatformCompanion(agencyIdOf(ctx), rel);
  audit(ctx, 'agency_companion.activated', 'companion', rel.companion.id);
  return ok(rel);
}

async function suspendCompanion(ctx: MockContext): Promise<Response> {
  const rel = relationship(ctx);
  if (!rel) return notFound(ctx.request);
  const body = await jsonBody<Schema<'ReasonRequest'>>(ctx.request);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (reason.length > 500) return validation(ctx.request, { reason: [zhOrEn(ctx.lang, '原因不能超过 500 个字符。', 'Use 500 characters or fewer.')] });
  if (rel.status !== 'active') return fail(ctx.request, 409, 'CONFLICT');
  rel.status = 'suspended';
  rel.status_reason = reason || null;
  syncPlatformCompanion(agencyIdOf(ctx), rel);
  audit(ctx, 'agency_companion.suspended', 'companion', rel.companion.id, reason ? { reason } : {});
  return ok(rel);
}

/** DELETE …/{companion_id} — no history and no other agency, else 409 (same rule as the API). */
function deleteCompanion(ctx: MockContext): Response {
  const rel = relationship(ctx);
  if (!rel) return notFound(ctx.request);
  const agencyId = agencyIdOf(ctx);
  const elsewhere = Object.entries(getDb().agencyCompanions).some(([id, rels]) => id !== agencyId && rels.some((r) => r.companion.id === rel.companion.id && r.status !== 'inactive'));
  if (elsewhere) return fail(ctx.request, 409, 'CONFLICT', { message: zhOrEn(ctx.lang, '该陪伴员同时为其他机构服务，无法删除其账户。请改为暂停。', 'This companion also works with another agency, so their account can’t be deleted. Suspend them instead.') });
  if (rel.completed_booking_count > 0 || rel.upcoming_booking_count > 0) return fail(ctx.request, 409, 'CONFLICT', { message: zhOrEn(ctx.lang, '该陪伴员已有预约或其他记录，无法删除其账户。请改为暂停。', 'This companion has bookings or other history, so their account can’t be deleted. Suspend them instead.') });
  const list = relationshipsOf(agencyId);
  list.splice(list.indexOf(rel), 1);
  audit(ctx, 'agency_companion.deleted', 'companion', rel.companion.id, {});
  return noContent();
}

function availability(ctx: MockContext): Response {
  const rel = relationship(ctx);
  if (!rel) return notFound(ctx.request);
  const range = parseRange(ctx);
  if ('error' in range) return range.error;
  return ok(availabilityRangesFor(agencyIdOf(ctx), rel.companion.id, range.from, range.to));
}

/** `?from=&to=` (UTC instants) of a bounded, unpaginated range: at most 42 days (docs/08 §2). */
export function parseRange(ctx: MockContext): { from: number; to: number } | { error: Response } {
  const from = Date.parse(ctx.url.searchParams.get('from') ?? '');
  const to = Date.parse(ctx.url.searchParams.get('to') ?? '');
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) {
    return { error: validation(ctx.request, { from: [zhOrEn(ctx.lang, '请选择有效的日期范围。', 'Choose a valid date range.')] }) };
  }
  // 42 ET calendar days: a range across the November DST change is one hour longer than 42 × 24 h.
  if (to - from > MAX_AVAILABILITY_DAYS * DAY_MS + 3_600_000) {
    return { error: validation(ctx.request, { to: [zhOrEn(ctx.lang, '日期范围最多 42 天。', 'The range can be at most 42 days.')] }) };
  }
  return { from, to };
}

/**
 * A companion's time as one agency sees it (G-17, G-50–G-56): available blocks, this agency's visits as
 * `booked` (with booking id), and everything else — blocked time, other agencies' visits — only as
 * `unavailable` with no reason, family or booking (README §8.17, Proposed).
 */
export function availabilityRangesFor(agencyId: string, companionId: string, from: number, to: number): Schema<'AvailabilityRange'>[] {
  const db = getDb();
  const overlaps = (s: string, e: string) => Date.parse(e) > from && Date.parse(s) < to;
  const ranges: Schema<'AvailabilityRange'>[] = [];
  for (const block of db.availabilityBlocks[companionId] ?? []) {
    if (!overlaps(block.starts_at, block.ends_at)) continue;
    // A blocked block never says why (the note stays with the companion).
    ranges.push({ companion_id: companionId, starts_at: block.starts_at, ends_at: block.ends_at, state: block.type === 'available' ? 'available' : 'unavailable', booking_id: null });
  }
  for (const b of db.bookings) {
    if (b.companion?.id !== companionId || !overlaps(b.starts_at, b.ends_at)) continue;
    if (!['confirmed', 'assigned', 'in_progress'].includes(b.status)) continue;
    const own = b.agency.id === agencyId;
    ranges.push({ companion_id: companionId, starts_at: b.starts_at, ends_at: b.ends_at, state: own ? 'booked' : 'unavailable', booking_id: own ? b.id : null });
  }
  return ranges.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

function companionDocuments(ctx: MockContext): Response {
  const rel = relationship(ctx);
  if (!rel) return notFound(ctx.request);
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const statuses = params.filter.status?.split(',');
  const rows = getDb().documents.filter(
    (d) => d.agency.id === agencyIdOf(ctx) && d.companion.id === rel.companion.id && (!statuses || statuses.includes(d.status)),
  );
  const order: Record<string, number> = { under_review: 0, rejected: 1, missing: 2, expired: 3, approved: 4 };
  rows.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.type_label.localeCompare(b.type_label));
  const page = paginate(rows, params);
  return ok(page.data.map((d) => forRole(d, ctx.user)), { meta: page.meta });
}

async function requestDocument(ctx: MockContext): Promise<Response> {
  const rel = relationship(ctx);
  if (!rel) return notFound(ctx.request);
  const body = await jsonBody<Schema<'DocumentRequestCreate'>>(ctx.request);
  const errors: Record<string, string[]> = {};
  if (!body.type || !/^[a-z][a-z0-9_]{1,59}$/.test(body.type)) errors.type = [zhOrEn(ctx.lang, '请选择文件类型。', 'Choose a document type.')];
  if (!body.type_label?.trim()) errors.type_label = [zhOrEn(ctx.lang, '请输入文件名称。', 'Enter the document name.')];
  if (Object.keys(errors).length) return validation(ctx.request, errors);
  const db = getDb();
  const agency = db.agencies.find((a) => a.id === agencyIdOf(ctx))!;
  const doc: CompanionDocument = {
    id: nextId(db.documents),
    agency: { id: agency.id, name: agency.name, logo_url: agency.logo_url },
    companion: { id: rel.companion.id, display_name: rel.companion.display_name, avatar_url: rel.companion.avatar_url },
    type: body.type!,
    type_label: body.type_label!.trim(),
    required: body.required ?? true,
    status: 'missing',
    file: null,
    rejection_reason: null,
    expires_at: null,
    submitted_at: null,
    reviewed_at: null,
    created_at: nowIso(),
  };
  db.documents.push(doc);
  recountDocuments(agency.id, rel.companion.id);
  return ok(doc, { status: 201 });
}

function companionBookings(ctx: MockContext): Response {
  const rel = relationship(ctx);
  if (!rel) return notFound(ctx.request);
  return bookingPage(ctx, (b) => b.companion?.id === rel.companion.id);
}

function bookingPage(ctx: MockContext, match: (b: Booking) => boolean): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const statuses = params.filter.status?.split(',');
  const rows = agencyBookings(agencyIdOf(ctx))
    .filter((b) => match(b) && (!statuses || statuses.includes(b.status)))
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const page = paginate(rows, params);
  return ok(page.data.map((b) => forRole({ ...b, allowed_actions: [] }, ctx.user)), { meta: page.meta });
}

async function reviewDocument(ctx: MockContext, decision: 'approve' | 'reject'): Promise<Response> {
  const doc = getDb().documents.find((d) => d.id === ctx.params.document_id && d.agency.id === agencyIdOf(ctx));
  if (!doc) return notFound(ctx.request);
  let reason = '';
  if (decision === 'reject') {
    const body = await jsonBody<Schema<'ReasonRequiredRequest'>>(ctx.request);
    reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason) return validation(ctx.request, { reason: [zhOrEn(ctx.lang, '请说明拒绝原因，陪伴员会看到这条说明。', 'Tell the companion why — they will see this reason.')] });
    if (reason.length > 500) return validation(ctx.request, { reason: [zhOrEn(ctx.lang, '原因不能超过 500 个字符。', 'Use 500 characters or fewer.')] });
  }
  if (doc.status !== 'under_review') return fail(ctx.request, 409, 'CONFLICT');
  doc.status = decision === 'approve' ? 'approved' : 'rejected';
  doc.rejection_reason = decision === 'reject' ? reason : null;
  doc.reviewed_at = nowIso();
  recountDocuments(doc.agency.id, doc.companion.id);
  audit(ctx, decision === 'approve' ? 'document.approved' : 'document.rejected', 'document', doc.id, reason ? { reason } : {});
  return ok(forRole(doc, ctx.user));
}

// ─── Invitations (G-09–G-11) ─────────────────────────────────────────────────
function listInvitations(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const statuses = params.filter.status?.split(',');
  const rows = getDb()
    .invitations.filter((i) => i.agency.id === agencyIdOf(ctx) && (!statuses || statuses.includes(i.status)))
    .sort((a, b) => Date.parse(b.invited_at) - Date.parse(a.invited_at));
  const page = paginate(rows, params);
  return ok(page.data, { meta: page.meta });
}

function expiryFromNow(): string {
  return new Date(now().getTime() + MOCK_INVITATION_DAYS * DAY_MS).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

async function invite(ctx: MockContext): Promise<Response> {
  const body = await jsonBody<Schema<'InvitationCreateRequest'>>(ctx.request);
  const email = (body.email ?? '').trim().toLowerCase();
  const errors: Record<string, string[]> = {};
  if (!EMAIL_RE.test(email)) errors.email = [zhOrEn(ctx.lang, '请输入有效的电子邮箱地址。', 'Enter a valid email address.')];
  if ((body.full_name ?? '').length > 120) errors.full_name = [zhOrEn(ctx.lang, '请不要超过 120 个字符。', 'Use 120 characters or fewer.')];
  if ((body.message ?? '').length > 500) errors.message = [zhOrEn(ctx.lang, '留言不能超过 500 个字符。', 'Use 500 characters or fewer.')];
  if (Object.keys(errors).length) return validation(ctx.request, errors);

  const db = getDb();
  const agencyId = agencyIdOf(ctx);
  const relationships = relationshipsOf(agencyId);
  const pending = db.invitations.some((i) => i.agency.id === agencyId && i.email.toLowerCase() === email && i.status === 'pending');
  const linked = relationships.some((r) => r.companion.email.toLowerCase() === email && r.status !== 'inactive');
  if (pending || linked) {
    return fail(ctx.request, 409, 'CONFLICT', {
      message: zhOrEn(ctx.lang, '该邮箱已有待处理的邀请，或已是本机构的陪伴员。', 'This email already has a pending invitation or is already one of your companions.'),
    });
  }
  const account = db.users.find((u) => u.email.toLowerCase() === email && u.role === 'companion');
  const agency = db.agencies.find((a) => a.id === agencyId)!;
  const invitation: Invitation = {
    id: nextId(db.invitations),
    agency: { id: agency.id, name: agency.name, logo_url: agency.logo_url },
    email,
    full_name: body.full_name?.trim() || null,
    // An existing companion gets the invitation in the app (C-59). The response never says which agency they work with.
    existing_account: Boolean(account),
    status: 'pending',
    invited_at: nowIso(),
    expires_at: expiryFromNow(),
    responded_at: null,
  };
  db.invitations.push(invitation);
  audit(ctx, 'invitation.sent', 'invitation', invitation.id);
  return ok(invitation, { status: 201 });
}

function resendInvitation(ctx: MockContext): Response {
  const invitation = getDb().invitations.find((i) => i.id === ctx.params.invitation_id && i.agency.id === agencyIdOf(ctx));
  if (!invitation) return notFound(ctx.request);
  if (invitation.status !== 'pending' && invitation.status !== 'expired') return fail(ctx.request, 409, 'CONFLICT');
  invitation.status = 'pending';
  invitation.invited_at = nowIso();
  invitation.expires_at = expiryFromNow();
  audit(ctx, 'invitation.resent', 'invitation', invitation.id);
  return ok(invitation);
}

function revokeInvitation(ctx: MockContext): Response {
  const invitation = getDb().invitations.find((i) => i.id === ctx.params.invitation_id && i.agency.id === agencyIdOf(ctx));
  if (!invitation) return notFound(ctx.request);
  if (invitation.status !== 'pending') return fail(ctx.request, 409, 'CONFLICT');
  invitation.status = 'revoked';
  invitation.responded_at = nowIso();
  audit(ctx, 'invitation.revoked', 'invitation', invitation.id);
  return ok(invitation);
}

// ─── Family invitations (ADR-018, proposed — Phase 1 demo, no email is sent) ───
const familyInvitationsOf = (agencyId: string) => (getDb().familyInvitations[agencyId] ??= []);

function listFamilyInvitations(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const statuses = params.filter.status?.split(',');
  const rows = familyInvitationsOf(agencyIdOf(ctx))
    .filter((i) => !statuses || statuses.includes(i.status))
    .sort((a, b) => Date.parse(b.invited_at) - Date.parse(a.invited_at));
  const page = paginate(rows, params);
  return ok(page.data, { meta: page.meta });
}

async function inviteFamily(ctx: MockContext): Promise<Response> {
  const body = await jsonBody<Schema<'FamilyInvitationCreateRequest'>>(ctx.request);
  const fullName = (body.full_name ?? '').trim();
  const email = (body.email ?? '').trim().toLowerCase();
  const errors: Record<string, string[]> = {};
  if (!fullName) errors.full_name = [zhOrEn(ctx.lang, '请输入家庭联系人姓名。', 'Enter the family member’s name.')];
  else if (fullName.length > 120) errors.full_name = [zhOrEn(ctx.lang, '请不要超过 120 个字符。', 'Use 120 characters or fewer.')];
  if (!EMAIL_RE.test(email)) errors.email = [zhOrEn(ctx.lang, '请输入有效的电子邮箱地址。', 'Enter a valid email address.')];
  if ((body.message ?? '').length > 500) errors.message = [zhOrEn(ctx.lang, '留言不能超过 500 个字符。', 'Use 500 characters or fewer.')];
  if (Object.keys(errors).length) return validation(ctx.request, errors);

  const db = getDb();
  const agencyId = agencyIdOf(ctx);
  // One agency per family: an existing family account (any agency) or a pending invitation here → 409, never naming the agency.
  const pending = familyInvitationsOf(agencyId).some((i) => i.email.toLowerCase() === email && i.status === 'pending');
  const existing = db.users.some((u) => u.email.toLowerCase() === email && u.role === 'family');
  if (pending || existing) {
    return fail(ctx.request, 409, 'CONFLICT', {
      message: zhOrEn(ctx.lang, '该邮箱已有待处理的邀请，或已有家庭账户。', 'This email already has a pending invitation or a family account.'),
    });
  }
  const agency = db.agencies.find((a) => a.id === agencyId)!;
  const all = Object.values(db.familyInvitations).flat();
  const invitation: FamilyInvitation = {
    id: nextId(all),
    agency: { id: agency.id, name: agency.name, logo_url: agency.logo_url },
    full_name: fullName,
    email,
    status: 'pending',
    invited_at: nowIso(),
    expires_at: expiryFromNow(),
    responded_at: null,
  };
  familyInvitationsOf(agencyId).push(invitation);
  audit(ctx, 'family_invitation.sent', 'family_invitation', invitation.id);
  return ok(invitation, { status: 201 });
}

function findFamilyInvitation(ctx: MockContext) {
  return familyInvitationsOf(agencyIdOf(ctx)).find((i) => i.id === ctx.params.invitation_id);
}

function resendFamilyInvitation(ctx: MockContext): Response {
  const invitation = findFamilyInvitation(ctx);
  if (!invitation) return notFound(ctx.request);
  if (invitation.status !== 'pending' && invitation.status !== 'expired') return fail(ctx.request, 409, 'CONFLICT');
  invitation.status = 'pending';
  invitation.invited_at = nowIso();
  invitation.expires_at = expiryFromNow();
  audit(ctx, 'family_invitation.resent', 'family_invitation', invitation.id);
  return ok(invitation);
}

function revokeFamilyInvitation(ctx: MockContext): Response {
  const invitation = findFamilyInvitation(ctx);
  if (!invitation) return notFound(ctx.request);
  if (invitation.status !== 'pending') return fail(ctx.request, 409, 'CONFLICT');
  invitation.status = 'revoked';
  invitation.responded_at = nowIso();
  audit(ctx, 'family_invitation.revoked', 'family_invitation', invitation.id);
  return ok(invitation);
}

// ─── Families (G-21–G-26) ────────────────────────────────────────────────────
const FAMILY_SORTS = new Set(['name', '-first_booking_at', '-booking_count']);
const familiesOf = (agencyId: string) => getDb().agencyFamilies[agencyId] ?? [];

function listFamilies(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  if (params.sort && !FAMILY_SORTS.has(params.sort)) return validation(ctx.request, { sort: ['Allowed: name, -first_booking_at, -booking_count.'] });
  const search = params.filter.search?.trim().toLowerCase();
  const rows = familiesOf(agencyIdOf(ctx)).filter(
    (f) => !search || [f.family.full_name, f.family.email ?? '', ...f.recipients.map((r) => r.full_name)].join(' ').toLowerCase().includes(search),
  );
  const sort = params.sort ?? 'name';
  rows.sort((a, b) => {
    if (sort === '-first_booking_at') return Date.parse(b.first_booking_at) - Date.parse(a.first_booking_at);
    if (sort === '-booking_count') return b.booking_count - a.booking_count;
    return a.family.full_name.localeCompare(b.family.full_name);
  });
  const page = paginate(rows, params);
  return ok(page.data, { meta: page.meta });
}

const familyRow = (ctx: MockContext) => familiesOf(agencyIdOf(ctx)).find((f) => f.family.id === ctx.params.family_id);

function getFamily(ctx: MockContext): Response {
  const row = familyRow(ctx);
  return row ? ok(row) : notFound(ctx.request);
}

function familyBookings(ctx: MockContext): Response {
  const row = familyRow(ctx);
  if (!row) return notFound(ctx.request);
  return bookingPage(ctx, (b) => b.family.id === row.family.id);
}

export const agencyHandlers = [
  handle('agencyGetOverview', overview),
  handle('agencyGetStripeAccount', stripeAccount),
  handle('agencyListCompanions', listCompanions),
  handle('agencyGetCompanion', getCompanion),
  handle('agencyActivateCompanion', activateCompanion),
  handle('agencySuspendCompanion', suspendCompanion),
  handle('agencyDeleteCompanion', deleteCompanion),
  handle('agencyGetCompanionAvailability', availability),
  handle('agencyListCompanionDocuments', companionDocuments),
  handle('agencyRequestCompanionDocument', requestDocument),
  handle('agencyListCompanionBookings', companionBookings),
  handle('agencyApproveDocument', (ctx) => reviewDocument(ctx, 'approve')),
  handle('agencyRejectDocument', (ctx) => reviewDocument(ctx, 'reject')),
  handle('agencyListInvitations', listInvitations),
  handle('agencyInviteCompanion', invite),
  handle('agencyResendInvitation', resendInvitation),
  handle('agencyRevokeInvitation', revokeInvitation),
  handle('agencyListFamilyInvitations', listFamilyInvitations),
  handle('agencyInviteFamily', inviteFamily),
  handle('agencyResendFamilyInvitation', resendFamilyInvitation),
  handle('agencyRevokeFamilyInvitation', revokeFamilyInvitation),
  handle('agencyListFamilies', listFamilies),
  handle('agencyGetFamily', getFamily),
  handle('agencyListFamilyBookings', familyBookings),
];
