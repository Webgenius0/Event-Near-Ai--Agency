/**
 * Agency payments, payouts setup, reports, profile, settings and notifications (TASK-020, G-62–G-83).
 * ISO-A everywhere: payment.agency.id = session agency (else 404); aggregates and reports use the
 * session agency's rows only. Notifications are ISO-S (the caller's own). Refunds are issued by EverNear,
 * never by the agency — there is no refund action on this surface (REQ-F-008.6).
 */
import type { Schema } from '@/lib/api/types';
import { formatCsvDateTimeET, formatCsvMoney } from '@/lib/format';
import serviceAreasJson from '../fixtures/service-areas.json';
import { getDb, now, nowIso } from '../db';
import { fail, handle, noContent, notFound, ok, paginate, parseList, validation } from '../engine';
import type { ListParams, MockContext } from '../engine';
import { zhOrEn } from '../messages';
import { agencyIdOf, audit, jsonBody } from './agency';
import { scopedBookings } from './bookings';

type Payment = Schema<'Payment'>;
type Refund = Schema<'Refund'>;
type Money = Schema<'Money'>;
type ReportType = Schema<'AgencyReportType'>;

const PAYMENT_SORTS = new Set(['-paid_at', 'paid_at', '-amount']);
const usd = (amount_cents: number): Money => ({ amount_cents, currency: 'USD' });
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Agency view of a payment: Stripe ids are platform-only (fixtures/README.md rule 2). */
export function forAgency(p: Payment): Payment {
  const out: Payment = structuredClone(p);
  delete out.stripe;
  out.refunds = out.refunds.map((r) => {
    const copy = { ...r };
    delete copy.stripe_refund_id;
    return copy;
  });
  out.disputes = out.disputes.map((d) => {
    const copy = { ...d };
    delete copy.stripe_dispute_id;
    return copy;
  });
  if (out.release) {
    const release = { ...out.release } as Record<string, unknown>;
    delete release.stripe_transfer_id;
    out.release = release as unknown as Payment['release'];
  }
  return out;
}

export const paymentsOf = (agencyId: string): Payment[] => getDb().payments.filter((p) => p.agency.id === agencyId);

export function range(params: ListParams): { from: number | null; to: number | null } | { error: Record<string, string[]> } {
  const from = params.filter.from ? Date.parse(params.filter.from) : null;
  const to = params.filter.to ? Date.parse(params.filter.to) : null;
  if ((from !== null && Number.isNaN(from)) || (to !== null && Number.isNaN(to))) return { error: { 'filter[from]': ['Use an ISO-8601 date-time.'] } };
  return { from, to };
}

export const inRange = (iso: string | null, r: { from: number | null; to: number | null }) => {
  if (!iso) return r.from === null && r.to === null;
  const t = Date.parse(iso);
  return (r.from === null || t >= r.from) && (r.to === null || t < r.to);
};

function filteredPayments(ctx: MockContext, params: ListParams): Payment[] | { error: Record<string, string[]> } {
  return filterPaymentRows(paymentsOf(agencyIdOf(ctx)), params);
}

/** Search, status / release filters, paid-at range and sort — shared by the agency and the platform lists. */
export function filterPaymentRows(source: Payment[], params: ListParams): Payment[] | { error: Record<string, string[]> } {
  if (params.sort && !PAYMENT_SORTS.has(params.sort)) return { error: { sort: ['Allowed: -paid_at, paid_at, -amount.'] } };
  const r = range(params);
  if ('error' in r) return r;
  const f = params.filter;
  const statuses = f.payment_status?.split(',');
  const releases = f.release_status?.split(',');
  const search = f.search?.trim().toLowerCase();
  const rows = source.filter((p) => {
    if (statuses && !statuses.includes(p.status)) return false;
    if (releases && !releases.includes(p.release_status)) return false;
    if (!inRange(p.paid_at, r)) return false;
    if (search && ![p.booking_reference, p.family.full_name, p.family.email].join(' ').toLowerCase().includes(search)) return false;
    return true;
  });
  const sort = params.sort ?? '-paid_at';
  return rows.sort((a, b) => {
    if (sort === '-amount') return b.amount.amount_cents - a.amount.amount_cents || a.id.localeCompare(b.id);
    const dir = sort === 'paid_at' ? 1 : -1;
    return dir * (Date.parse(a.paid_at ?? '1970-01-01T00:00:00Z') - Date.parse(b.paid_at ?? '1970-01-01T00:00:00Z')) || a.id.localeCompare(b.id);
  });
}

function listPayments(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const rows = filteredPayments(ctx, params);
  if ('error' in rows) return validation(ctx.request, rows.error);
  const page = paginate(rows, params);
  return ok(page.data.map(forAgency), { meta: page.meta });
}

function getPayment(ctx: MockContext): Response {
  const payment = paymentsOf(agencyIdOf(ctx)).find((p) => p.id === ctx.params.payment_id);
  return payment ? ok(forAgency(payment)) : notFound(ctx.request);
}

export function refundsOf(agencyId: string): Refund[] {
  return paymentsOf(agencyId)
    .flatMap((p) => p.refunds)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id));
}

function filteredRefunds(ctx: MockContext, params: ListParams): Refund[] | { error: Record<string, string[]> } {
  const r = range(params);
  if ('error' in r) return r;
  return refundsOf(agencyIdOf(ctx)).filter((x) => inRange(x.created_at, r));
}

function listRefunds(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const rows = filteredRefunds(ctx, params);
  if ('error' in rows) return validation(ctx.request, rows.error);
  const page = paginate(rows, params);
  return ok(
    page.data.map((x) => {
      const copy = { ...x };
      delete copy.stripe_refund_id;
      return copy;
    }),
    { meta: page.meta },
  );
}

/**
 * Totals for payments paid in the period. held = paid_held + release_pending + disputed (still in
 * EverNear's balance); released = release amounts; refunded = refunded amounts; disputed = open disputes.
 */
function financialSummary(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const r = range(params);
  if ('error' in r) return validation(ctx.request, r.error);
  return ok(summarize(paymentsOf(agencyIdOf(ctx)), params, r));
}

/** Totals for the payments paid in range `r` (agency: own payments; platform: all or one agency). */
export function summarize(source: Payment[], params: ListParams, r: { from: number | null; to: number | null }): Schema<'FinancialSummary'> {
  const rows = source.filter((p) => inRange(p.paid_at, r));
  const held = rows.filter((p) => ['paid_held', 'release_pending', 'disputed'].includes(p.status));
  return {
    from: params.filter.from ?? rows.map((p) => p.paid_at ?? '').filter(Boolean).sort()[0] ?? nowIso(),
    to: params.filter.to ?? nowIso(),
    collected: usd(sum(rows.map((p) => p.amount.amount_cents))),
    held: usd(sum(held.map((p) => p.amount.amount_cents - p.refunded_amount.amount_cents))),
    released: usd(sum(rows.map((p) => (p.release?.status === 'released' || p.release?.status === 'reversed' ? p.release.amount.amount_cents - (p.release.reversed_amount?.amount_cents ?? 0) : 0)))),
    refunded: usd(sum(rows.map((p) => p.refunded_amount.amount_cents))),
    disputed: usd(sum(rows.flatMap((p) => p.disputes.filter((d) => d.status === 'needs_response' || d.status === 'under_review').map((d) => d.amount.amount_cents)))),
    payment_count: rows.length,
    release_pending_count: rows.filter((p) => p.release_status === 'pending').length,
  };
}

// ─── G-68 Stripe payouts setup ───────────────────────────────────────────────
/** Mock onboarding link: a local page path instead of Stripe's hosted onboarding (single use, short-lived). */
function onboardingLink(ctx: MockContext): Response {
  const account = getDb().stripeAccounts[agencyIdOf(ctx)];
  if (account?.status === 'enabled') {
    return fail(ctx.request, 409, 'CONFLICT', { message: zhOrEn(ctx.lang, '您的 Stripe 账户已开通收款。', 'Payouts are already enabled on your Stripe account.') });
  }
  audit(ctx, 'stripe.onboarding_link_created', 'agency', agencyIdOf(ctx));
  return ok<Schema<'StripeOnboardingLink'>>(
    { url: `/agency/payouts?stripe_return=demo`, expires_at: new Date(now().getTime() + 5 * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z') },
    { status: 201 },
  );
}

// ─── G-69–G-74 reports ───────────────────────────────────────────────────────
const REPORT_TYPES: readonly ReportType[] = ['bookings', 'payments', 'companions', 'services', 'families', 'reviews'];
type Column = Schema<'Report'>['columns'][number];

export function buildReport(ctx: MockContext, type: ReportType, r: { from: number | null; to: number | null }): Schema<'Report'> {
  const agencyId = agencyIdOf(ctx);
  const bookings = scopedBookings(ctx).filter((b) => inRange(b.starts_at, r));
  const payments = paymentsOf(agencyId).filter((p) => inRange(p.paid_at, r));
  const done = (s: string) => s === 'completed';
  const paid = (b: (typeof bookings)[number]) => !['refunded', 'failed', 'requires_payment'].includes(b.payment_status);
  let columns: Column[] = [];
  let rows: Record<string, unknown>[] = [];
  let totals: Record<string, unknown> = {};
  switch (type) {
    case 'bookings':
      columns = [
        { key: 'reference', kind: 'text' },
        { key: 'starts_at', kind: 'datetime' },
        { key: 'service', kind: 'text' },
        { key: 'family', kind: 'text' },
        { key: 'companion', kind: 'text' },
        { key: 'status', kind: 'text' },
        { key: 'price', kind: 'money_cents' },
      ];
      rows = [...bookings]
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
        .map((b) => ({ reference: b.reference, starts_at: b.starts_at, service: b.service.name, family: b.family.full_name, companion: b.companion?.display_name ?? '', status: b.status, price: b.price.amount_cents }));
      totals = { reference: rows.length, price: sum(bookings.map((b) => b.price.amount_cents)) };
      break;
    case 'payments':
      columns = [
        { key: 'booking_reference', kind: 'text' },
        { key: 'paid_at', kind: 'datetime' },
        { key: 'family', kind: 'text' },
        { key: 'amount', kind: 'money_cents' },
        { key: 'refunded', kind: 'money_cents' },
        { key: 'status', kind: 'text' },
        { key: 'release_status', kind: 'text' },
      ];
      rows = payments.map((p) => ({ booking_reference: p.booking_reference, paid_at: p.paid_at, family: p.family.full_name, amount: p.amount.amount_cents, refunded: p.refunded_amount.amount_cents, status: p.status, release_status: p.release_status }));
      totals = { booking_reference: rows.length, amount: sum(payments.map((p) => p.amount.amount_cents)), refunded: sum(payments.map((p) => p.refunded_amount.amount_cents)) };
      break;
    case 'companions': {
      columns = [
        { key: 'companion', kind: 'text' },
        { key: 'visits', kind: 'integer' },
        { key: 'completed', kind: 'integer' },
        { key: 'hours', kind: 'integer' },
        { key: 'rating', kind: 'rating' },
      ];
      const byCompanion = new Map<string, typeof bookings>();
      for (const b of bookings) if (b.companion) byCompanion.set(b.companion.display_name, [...(byCompanion.get(b.companion.display_name) ?? []), b]);
      const rel = getDb().agencyCompanions[agencyId] ?? [];
      rows = [...byCompanion.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, list]) => ({
          companion: name,
          visits: list.length,
          completed: list.filter((b) => done(b.status)).length,
          hours: Math.round(sum(list.filter((b) => done(b.status)).map((b) => b.duration_minutes)) / 60),
          rating: rel.find((x) => x.companion.display_name === name)?.rating?.average ?? null,
        }));
      totals = { companion: rows.length, visits: sum(rows.map((x) => x.visits as number)), completed: sum(rows.map((x) => x.completed as number)), hours: sum(rows.map((x) => x.hours as number)) };
      break;
    }
    case 'services': {
      columns = [
        { key: 'service', kind: 'text' },
        { key: 'bookings', kind: 'integer' },
        { key: 'completed', kind: 'integer' },
        { key: 'revenue', kind: 'money_cents' },
      ];
      const byService = new Map<string, typeof bookings>();
      for (const b of bookings) byService.set(b.service.name, [...(byService.get(b.service.name) ?? []), b]);
      rows = [...byService.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, list]) => ({ service: name, bookings: list.length, completed: list.filter((b) => done(b.status)).length, revenue: sum(list.filter(paid).map((b) => b.price.amount_cents)) }));
      totals = { service: rows.length, bookings: bookings.length, completed: sum(rows.map((x) => x.completed as number)), revenue: sum(rows.map((x) => x.revenue as number)) };
      break;
    }
    case 'families': {
      columns = [
        { key: 'family', kind: 'text' },
        { key: 'bookings', kind: 'integer' },
        { key: 'last_visit', kind: 'date' },
        { key: 'paid', kind: 'money_cents' },
      ];
      const byFamily = new Map<string, typeof bookings>();
      for (const b of bookings) byFamily.set(b.family.full_name, [...(byFamily.get(b.family.full_name) ?? []), b]);
      rows = [...byFamily.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, list]) => ({
          family: name,
          bookings: list.length,
          last_visit: list.map((b) => b.starts_at).sort().at(-1) ?? null,
          paid: sum(list.filter(paid).map((b) => b.price.amount_cents)),
        }));
      totals = { family: rows.length, bookings: bookings.length, paid: sum(rows.map((x) => x.paid as number)) };
      break;
    }
    case 'reviews': {
      columns = [
        { key: 'created_at', kind: 'date' },
        { key: 'family', kind: 'text' },
        { key: 'companion', kind: 'text' },
        { key: 'agency_rating', kind: 'rating' },
        { key: 'companion_rating', kind: 'rating' },
        { key: 'text', kind: 'text' },
      ];
      const reviews = getDb().reviews.filter((x) => x.agency.id === agencyId && x.status === 'published' && inRange(x.created_at, r));
      rows = reviews
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .map((x) => ({ created_at: x.created_at, family: x.family_display_name, companion: x.companion?.display_name ?? '', agency_rating: x.agency_rating, companion_rating: x.companion_rating, text: x.text ?? '' }));
      totals = { created_at: rows.length, agency_rating: rows.length ? Math.round((sum(reviews.map((x) => x.agency_rating)) / rows.length) * 10) / 10 : null };
      break;
    }
  }
  return {
    type,
    from: r.from === null ? '' : new Date(r.from).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    to: r.to === null ? nowIso() : new Date(r.to).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    columns,
    rows,
    totals,
  };
}

const csvCell = (v: string): string => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function csvValue(kind: Column['kind'], v: unknown): string {
  if (v === null || v === undefined) return '';
  if (kind === 'money_cents') return formatCsvMoney(Number(v));
  if (kind === 'datetime') return formatCsvDateTimeET(String(v));
  if (kind === 'date') return formatCsvDateTimeET(String(v)).slice(0, 10);
  return String(v);
}

function report(ctx: MockContext): Response {
  const type = ctx.params.report_type as ReportType;
  if (!REPORT_TYPES.includes(type)) return notFound(ctx.request);
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const r = range(params);
  if ('error' in r) return validation(ctx.request, r.error);
  const data = buildReport(ctx, type, r);
  if ((ctx.request.headers.get('Accept') ?? '').includes('text/csv')) {
    const header = data.columns.map((c) => (c.kind === 'money_cents' ? `${c.key}_usd` : c.kind === 'datetime' ? `${c.key}_et` : c.key));
    const lines = data.rows.map((row) => data.columns.map((c) => csvCell(csvValue(c.kind, row[c.key]))).join(','));
    return new Response(`﻿${[header.join(','), ...lines].join('\n')}\n`, {
      status: 200,
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="report-${type}-${now().toISOString().slice(0, 10)}.csv"` },
    });
  }
  return ok(data);
}

/** CSV for the payments and refunds tables (same filters as the lists). */
export function paymentsCsv(ctx: MockContext, resource: 'payments' | 'refunds'): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  let header: string[];
  let lines: string[];
  if (resource === 'payments') {
    const rows = filteredPayments(ctx, params);
    if ('error' in rows) return validation(ctx.request, rows.error);
    header = ['booking_reference', 'paid_at_et', 'family', 'amount_usd', 'refunded_usd', 'payment_status', 'release_status'];
    lines = rows.map((p) =>
      [p.booking_reference, p.paid_at ? formatCsvDateTimeET(p.paid_at) : '', p.family.full_name, formatCsvMoney(p.amount.amount_cents), formatCsvMoney(p.refunded_amount.amount_cents), p.status, p.release_status].map(csvCell).join(','),
    );
  } else {
    const rows = filteredRefunds(ctx, params);
    if ('error' in rows) return validation(ctx.request, rows.error);
    header = ['booking_reference', 'created_at_et', 'amount_usd', 'reason', 'status'];
    lines = rows.map((x) => [x.booking_reference, formatCsvDateTimeET(x.created_at), formatCsvMoney(x.amount.amount_cents), x.reason, x.status].map(csvCell).join(','));
  }
  return new Response(`﻿${[header.join(','), ...lines].join('\n')}\n`, {
    status: 200,
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${resource}-${now().toISOString().slice(0, 10)}.csv"` },
  });
}

// ─── G-75–G-82 profile & settings ────────────────────────────────────────────
const ZIP_RE = /^\d{5}$/;
const PHONE_RE = /^\+1[2-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const ownAgency = (ctx: MockContext) => getDb().agencies.find((a) => a.id === agencyIdOf(ctx));

function getProfile(ctx: MockContext): Response {
  const agency = ownAgency(ctx);
  return agency ? ok(agency) : notFound(ctx.request);
}

async function updateProfile(ctx: MockContext): Promise<Response> {
  const agency = ownAgency(ctx);
  if (!agency) return notFound(ctx.request);
  const body = await jsonBody<Schema<'AgencyProfileUpdate'>>(ctx.request);
  const t = (zh: string, en: string) => [zhOrEn(ctx.lang, zh, en)];
  const errors: Record<string, string[]> = {};
  if ('name' in body) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 120) errors.name = t('请输入机构名称（不超过 120 个字符）。', 'Enter the agency name (120 characters or fewer).');
  }
  if ('about' in body && (typeof body.about !== 'string' || body.about.trim().length === 0 || body.about.length > 2000)) {
    errors.about = t('请介绍您的机构（不超过 2000 个字符）。', 'Describe your agency (2000 characters or fewer).');
  }
  if ('phone' in body && body.phone !== null && !PHONE_RE.test(String(body.phone))) errors.phone = t('请输入美国电话号码，例如 (212) 555-0142。', 'Enter a US phone number, for example (212) 555-0142.');
  if ('email' in body && body.email !== null && !EMAIL_RE.test(String(body.email))) errors.email = t('请输入有效的电子邮箱地址。', 'Enter a valid email address.');
  if ('office_address' in body && body.office_address !== null && (typeof body.office_address !== 'string' || body.office_address.length > 200)) {
    errors.office_address = t('地址不能超过 200 个字符。', 'Use 200 characters or fewer for the address.');
  }
  if ('service_area_label' in body && (typeof body.service_area_label !== 'string' || !body.service_area_label.trim())) errors.service_area_label = t('请输入服务区域名称。', 'Enter the name of your service area.');
  if ('service_area_zip_codes' in body) {
    const zips = body.service_area_zip_codes;
    if (!Array.isArray(zips) || zips.length === 0 || !zips.every((z) => ZIP_RE.test(z))) errors.service_area_zip_codes = t('请输入至少一个 5 位邮编。', 'Enter at least one 5-digit ZIP code.');
    else if (zips.some((z) => !getDbZips().has(z))) errors.service_area_zip_codes = t('EverNear 目前仅服务曼哈顿的邮编。', 'EverNear serves Manhattan ZIP codes only for now.');
  }
  if ('operating_hours' in body) {
    const hours = body.operating_hours;
    const valid = Array.isArray(hours) && hours.every((h) => Number.isInteger(h.weekday) && h.weekday >= 1 && h.weekday <= 7 && TIME_RE.test(h.start_time) && TIME_RE.test(h.end_time) && h.start_time < h.end_time);
    if (!valid) errors.operating_hours = t('结束时间必须晚于开始时间。', 'Each day needs an end time after its start time.');
  }
  if (Object.keys(errors).length) return validation(ctx.request, errors);
  const changed = Object.keys(body);
  Object.assign(agency, body, body.name ? { name: body.name.trim() } : {});
  audit(ctx, 'agency.profile_updated', 'agency', agency.id, { fields: changed });
  return ok(agency);
}

/** G-77: multipart `image` (ImageUpload); limits from app-config `chat_image`. The browser shows the new logo from memory. */
async function uploadLogo(ctx: MockContext): Promise<Response> {
  const agency = ownAgency(ctx);
  if (!agency) return notFound(ctx.request);
  const form = await ctx.request.formData().catch(() => null);
  const file = form?.get('image');
  const limits = getDb().appConfig.chat_image;
  if (!file || typeof file === 'string') return validation(ctx.request, { image: [zhOrEn(ctx.lang, '请选择一张图片。', 'Choose an image.')] });
  if (!limits.allowed_mime.includes(file.type as (typeof limits.allowed_mime)[number])) {
    return validation(ctx.request, { image: [zhOrEn(ctx.lang, '请使用 JPG、PNG、HEIC 或 WebP 图片。', 'Use a JPG, PNG, HEIC or WebP image.')] });
  }
  if (file.size > limits.max_mb * 1024 * 1024) return validation(ctx.request, { image: [zhOrEn(ctx.lang, `图片不能超过 ${limits.max_mb} MB。`, `Use an image of ${limits.max_mb} MB or less.`)] });
  agency.logo_url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : `https://media.mock.invalid/logos/${agency.id}-${Date.now()}.png`;
  audit(ctx, 'agency.logo_updated', 'agency', agency.id, {});
  return ok(agency);
}

/** Manhattan ZIP codes EverNear serves (fixtures `service-areas.json`). */
const MANHATTAN_ZIPS = new Set(serviceAreasJson.manhattan_zip_codes.map((z) => z.zip_code));
const getDbZips = () => MANHATTAN_ZIPS;

const DEFAULT_SETTINGS: Schema<'AgencySettings'> = { visit_photos_enabled: false, visit_notes_enabled: false, default_companion_preference: 'agency_choice' };

function getSettings(ctx: MockContext): Response {
  return ok(getDb().agencySettings[agencyIdOf(ctx)] ?? DEFAULT_SETTINGS);
}

async function updateSettings(ctx: MockContext): Promise<Response> {
  const body = await jsonBody<Schema<'AgencySettingsUpdate'>>(ctx.request);
  const errors: Record<string, string[]> = {};
  for (const k of ['visit_photos_enabled', 'visit_notes_enabled'] as const) if (k in body && typeof body[k] !== 'boolean') errors[k] = ['Use true or false.'];
  if ('default_companion_preference' in body && !['agency_choice', 'specific_companion'].includes(String(body.default_companion_preference))) {
    errors.default_companion_preference = ['Allowed: agency_choice, specific_companion.'];
  }
  if (Object.keys(errors).length) return validation(ctx.request, errors);
  const db = getDb();
  const id = agencyIdOf(ctx);
  db.agencySettings[id] = { ...(db.agencySettings[id] ?? DEFAULT_SETTINGS), ...body };
  audit(ctx, 'agency.settings_updated', 'agency', id, { ...body });
  return ok(db.agencySettings[id]);
}

// ─── G-83 notifications (ISO-S) ──────────────────────────────────────────────
const mine = (ctx: MockContext) => (getDb().notifications[ctx.user!.id] ??= []);

function listNotifications(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const all = mine(ctx);
  const unreadOnly = ctx.url.searchParams.get('filter[unread]') === 'true';
  const rows = all.filter((n) => !unreadOnly || n.read_at === null).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const page = paginate(rows, params);
  return ok(page.data, { meta: { ...page.meta, unread_count: all.filter((n) => n.read_at === null).length } as Schema<'PaginationMeta'> });
}

function markRead(ctx: MockContext): Response {
  const n = mine(ctx).find((x) => x.id === ctx.params.notification_id);
  if (!n) return notFound(ctx.request);
  n.read_at ??= nowIso();
  return noContent();
}

function markAllRead(ctx: MockContext): Response {
  const at = nowIso();
  for (const n of mine(ctx)) n.read_at ??= at;
  return noContent();
}

export const agencyPaymentHandlers = [
  handle('agencyListPayments', listPayments),
  handle('agencyGetPayment', getPayment),
  handle('agencyListRefunds', listRefunds),
  handle('agencyGetFinancialSummary', financialSummary),
  handle('agencyCreateStripeOnboardingLink', onboardingLink),
  handle('agencyGetReport', report),
  handle('agencyGetProfile', getProfile),
  handle('agencyUpdateProfile', updateProfile),
  handle('agencyUploadLogo', uploadLogo),
  handle('agencyGetSettings', getSettings),
  handle('agencyUpdateSettings', updateSettings),
  handle('notificationsList', listNotifications),
  handle('notificationsMarkRead', markRead),
  handle('notificationsMarkAllRead', markAllRead),
];
