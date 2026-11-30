/**
 * Booking lists, details and CSV export for the web portals.
 * agency_admin → ISO-A (booking.agency.id = session agency, else 404). super_admin → Platform.
 */
import type { Schema } from '@/lib/api/types';
import { formatCsvDateTimeET, formatCsvMoney } from '@/lib/format';
import { withAllowedActions } from '../allowed-actions';
import { getDb, now } from '../db';
import { forRole, handle, notFound, ok, paginate, parseList, validation } from '../engine';
import type { ListParams, MockContext } from '../engine';
import { getMockSettings } from '../runtime';
import { paymentsCsv } from './agency-payments';

type Booking = Schema<'Booking'>;
const HUDSON_AGENCY_ID = '11';
const SORTS = new Set(['starts_at', '-starts_at', '-created_at']);
const CSV_LIMIT = 10_000;

/** Rows the caller may see at all. The large set belongs to Hudson (fixtures/README.md). */
export function scopedBookings(ctx: MockContext): Booking[] {
  const db = getDb();
  const large = getMockSettings().largeDataset ? db.bookingsLarge : [];
  if (ctx.user!.role === 'super_admin') return [...db.bookings, ...large];
  const agencyId = ctx.user!.agency?.id;
  if (!agencyId) return [];
  return [...db.bookings, ...(agencyId === HUDSON_AGENCY_ID ? large : [])].filter((b) => b.agency.id === agencyId);
}

function filterAndSort(rows: Booking[], params: ListParams): Booking[] | { error: Record<string, string[]> } {
  const f = params.filter;
  if (params.sort && !SORTS.has(params.sort)) return { error: { sort: ['Allowed: starts_at, -starts_at, -created_at.'] } };
  const statuses = f.status?.split(',');
  const payments = f.payment_status?.split(',');
  const from = f.from ? Date.parse(f.from) : null;
  const to = f.to ? Date.parse(f.to) : null;
  if ((f.from && Number.isNaN(from)) || (f.to && Number.isNaN(to))) return { error: { 'filter[from]': ['Use an ISO-8601 date-time.'] } };
  const search = f.search?.trim().toLowerCase();

  const out = rows.filter((b) => {
    if (statuses && !statuses.includes(b.status)) return false;
    if (payments && !payments.includes(b.payment_status)) return false;
    if (f.companion_id && b.companion?.id !== f.companion_id) return false;
    if (f.service_id && b.service.id !== f.service_id) return false;
    if (f.agency_id && b.agency.id !== f.agency_id) return false;
    if (f.unassigned === 'true' && !(b.status === 'confirmed' && b.companion === null)) return false;
    const starts = Date.parse(b.starts_at);
    if (from !== null && starts < from) return false;
    if (to !== null && starts >= to) return false;
    if (search) {
      const haystack = [b.reference, b.family.full_name, b.family.email, b.recipient.full_name, b.companion?.display_name ?? '', b.service.name, b.agency.name].join(' ').toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  const sort = params.sort ?? '-starts_at';
  const key = sort.replace(/^-/, '') as 'starts_at' | 'created_at';
  const dir = sort.startsWith('-') ? -1 : 1;
  return out.sort((a, b) => dir * (Date.parse(a[key]) - Date.parse(b[key])) || a.id.localeCompare(b.id));
}

function list(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const rows = filterAndSort(scopedBookings(ctx), params);
  if ('error' in rows) return validation(ctx.request, rows.error);
  const page = paginate(rows, params);
  return ok(page.data.map((b) => forRole(withAllowedActions(b, ctx.user!.role), ctx.user)), { meta: page.meta });
}

function detail(ctx: MockContext): Response {
  // Missing and other-tenant records look the same: 404 (never reveal that a record exists).
  const booking = scopedBookings(ctx).find((b) => b.id === ctx.params.booking_id);
  if (!booking) return notFound(ctx.request);
  return ok(forRole(withAllowedActions(booking, ctx.user!.role), ctx.user));
}

const csvCell = (v: string): string => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

function exportCsv(ctx: MockContext, allowed: readonly string[]): Response {
  const resource = ctx.params.export_resource ?? '';
  if (!allowed.includes(resource)) return notFound(ctx.request);
  if (ctx.user!.role === 'agency_admin' && (resource === 'payments' || resource === 'refunds')) return paymentsCsv(ctx, resource);
  if (resource !== 'bookings') return notFound(ctx.request); // Other tables arrive with their feature tasks.
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const rows = filterAndSort(scopedBookings(ctx), { ...params, page: 1, perPage: CSV_LIMIT });
  if ('error' in rows) return validation(ctx.request, rows.error);
  const header = ['reference', 'starts_at_et', 'ends_at_et', 'agency', 'service', 'family', 'person_visited', 'companion', 'booking_status', 'payment_status', 'release_status', 'price_usd'];
  const lines = rows.slice(0, CSV_LIMIT).map((b) =>
    [b.reference, formatCsvDateTimeET(b.starts_at), formatCsvDateTimeET(b.ends_at), b.agency.name, b.service.name, b.family.full_name, b.recipient.full_name, b.companion?.display_name ?? '', b.status, b.payment_status, b.release_status, formatCsvMoney(b.price.amount_cents)]
      .map(csvCell)
      .join(','),
  );
  const date = now().toISOString().slice(0, 10);
  return new Response(`﻿${[header.join(','), ...lines].join('\n')}\n`, {
    status: 200,
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${resource}-${date}.csv"` },
  });
}

const AGENCY_EXPORTS = ['bookings', 'payments', 'refunds', 'companions', 'families', 'services', 'reviews'];
const ADMIN_EXPORTS = ['bookings', 'payments', 'refunds', 'disputes', 'companions', 'families', 'reviews', 'agencies', 'audit_logs'];

export const bookingHandlers = [
  handle('agencyListBookings', list),
  handle('agencyGetBooking', detail),
  handle('agencyExportCsv', (ctx) => exportCsv(ctx, AGENCY_EXPORTS)),
  handle('adminListBookings', list),
  handle('adminGetBooking', detail),
  handle('adminExportCsv', (ctx) => exportCsv(ctx, ADMIN_EXPORTS)),
];
