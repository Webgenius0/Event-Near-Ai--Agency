/**
 * Agency services (TASK-018, G-27–G-34): list, create, details with eligible companions, edit,
 * activate / deactivate (PATCH status) and companion eligibility, kept in step on both sides
 * (service.eligible_companions ↔ relationship.eligible_services). ISO-A: other agencies' services → 404.
 */
import type { Schema } from '@/lib/api/types';
import { SERVICE_CATEGORY_VALUES, SERVICE_STATUS_VALUES } from '@/types/api.generated';
import { getDb, nextId, nowIso } from '../db';
import { handle, notFound, ok, paginate, parseList, validation } from '../engine';
import type { MockContext } from '../engine';
import { zhOrEn } from '../messages';
import { agencyIdOf, audit, jsonBody, relationshipsOf } from './agency';

type Service = Schema<'Service'>;
type ServiceInput = Schema<'ServiceInput'>;
type WeeklyTimeRange = Schema<'WeeklyTimeRange'>;

const LOCAL_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const servicesOf = (agencyId: string): Service[] => getDb().services.filter((s) => s.agency.id === agencyId);
const ownService = (ctx: MockContext): Service | undefined => servicesOf(agencyIdOf(ctx)).find((s) => s.id === ctx.params.service_id);

/** Detail view: eligible companions are listed (list rows carry only the count). */
function withCompanions(service: Service): Service {
  const companions = relationshipsOf(service.agency.id)
    .filter((r) => r.eligible_services.some((s) => s.id === service.id))
    .map((r) => ({ id: r.companion.id, display_name: r.companion.display_name, avatar_url: r.companion.avatar_url }))
    .sort((a, b) => a.display_name.localeCompare(b.display_name));
  return { ...service, eligible_companions: companions, eligible_companion_count: companions.length };
}

function listRow(service: Service): Service {
  const row = withCompanions(service);
  delete row.eligible_companions;
  return row;
}

function list(ctx: MockContext): Response {
  const params = parseList(ctx.url);
  if ('error' in params) return validation(ctx.request, params.error);
  const search = params.filter.search?.trim().toLowerCase();
  const rows = servicesOf(agencyIdOf(ctx)).filter((s) => {
    if (params.filter.category && s.category !== params.filter.category) return false;
    if (params.filter.status && s.status !== params.filter.status) return false;
    if (search && ![s.name, s.description].join(' ').toLowerCase().includes(search)) return false;
    return true;
  });
  // Active services first, then by name (the operation has no sort parameter).
  rows.sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || a.name.localeCompare(b.name));
  const page = paginate(rows, params);
  return ok(page.data.map(listRow), { meta: page.meta });
}

/** Validates a ServiceInput; `partial` = PATCH (only the fields sent). */
function check(ctx: MockContext, body: Partial<ServiceInput>, partial: boolean): Record<string, string[]> {
  const t = (zh: string, en: string) => [zhOrEn(ctx.lang, zh, en)];
  const errors: Record<string, string[]> = {};
  const has = (k: keyof ServiceInput) => !partial || k in body;
  if (has('category') && !SERVICE_CATEGORY_VALUES.includes(body.category as never)) errors.category = t('请选择服务类别。', 'Choose a category.');
  if (has('name')) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) errors.name = t('请输入服务名称。', 'Enter the service name.');
    else if (name.length > 120) errors.name = t('请不要超过 120 个字符。', 'Use 120 characters or fewer.');
  }
  if (has('description')) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!description) errors.description = t('请描述此服务包含的内容。', 'Describe what this service includes.');
    else if (description.length > 2000) errors.description = t('请不要超过 2000 个字符。', 'Use 2000 characters or fewer.');
  }
  if (has('hourly_rate')) {
    const cents = body.hourly_rate?.amount_cents;
    if (!Number.isInteger(cents) || (cents as number) <= 0 || body.hourly_rate?.currency !== 'USD') errors.hourly_rate = t('请输入每小时价格（美元）。', 'Enter the hourly price in USD.');
  }
  if (has('durations_minutes')) {
    const d = body.durations_minutes;
    const valid = Array.isArray(d) && d.length > 0 && new Set(d).size === d.length && d.every((m) => Number.isInteger(m) && m >= 30 && m % 15 === 0);
    if (!valid) errors.durations_minutes = t('请至少选择一个时长（30 分钟起，以 15 分钟为单位）。', 'Choose at least one length (30 minutes or more, in 15-minute steps).');
  }
  if (partial && 'status' in body && !SERVICE_STATUS_VALUES.includes(body.status as never)) errors.status = t('状态无效。', 'Choose active or inactive.');
  if (has('availability') && body.availability !== undefined && body.availability !== null) {
    const ranges = body.availability as WeeklyTimeRange[];
    const valid =
      Array.isArray(ranges) &&
      ranges.length > 0 &&
      ranges.every((r) => Number.isInteger(r.weekday) && r.weekday >= 1 && r.weekday <= 7 && LOCAL_TIME_RE.test(r.start_time) && LOCAL_TIME_RE.test(r.end_time) && r.start_time < r.end_time);
    if (!valid) errors.availability = t('请为每个选中的日期设置开始和结束时间，结束须晚于开始。', 'Set a start and end time for each day you pick. The end must be after the start.');
  }
  return errors;
}

async function create(ctx: MockContext): Promise<Response> {
  const body = await jsonBody<ServiceInput>(ctx.request);
  const errors = check(ctx, body, false);
  if (Object.keys(errors).length) return validation(ctx.request, errors);
  const db = getDb();
  const agency = db.agencies.find((a) => a.id === agencyIdOf(ctx))!;
  const at = nowIso();
  const service: Service = {
    id: nextId(db.services),
    agency: { id: agency.id, name: agency.name, logo_url: agency.logo_url },
    category: body.category!,
    name: body.name!.trim(),
    description: body.description!.trim(),
    hourly_rate: { amount_cents: body.hourly_rate!.amount_cents, currency: 'USD' },
    durations_minutes: [...body.durations_minutes!].sort((a, b) => a - b),
    status: body.status ?? 'active',
    availability: body.availability ?? null,
    eligible_companion_count: 0,
    created_at: at,
    updated_at: at,
  };
  db.services.push(service);
  audit(ctx, 'service.created', 'service', service.id);
  return ok(withCompanions(service), { status: 201 });
}

function get(ctx: MockContext): Response {
  const service = ownService(ctx);
  return service ? ok(withCompanions(service)) : notFound(ctx.request);
}

async function update(ctx: MockContext): Promise<Response> {
  const service = ownService(ctx);
  if (!service) return notFound(ctx.request);
  const body = await jsonBody<ServiceInput>(ctx.request);
  const errors = check(ctx, body, true);
  if (Object.keys(errors).length) return validation(ctx.request, errors);
  const before = service.status;
  if (body.category) service.category = body.category;
  if (typeof body.name === 'string') service.name = body.name.trim();
  if (typeof body.description === 'string') service.description = body.description.trim();
  // Existing bookings keep their price (the booking stores its own `price`).
  if (body.hourly_rate) service.hourly_rate = { amount_cents: body.hourly_rate.amount_cents, currency: 'USD' };
  if (body.durations_minutes) service.durations_minutes = [...body.durations_minutes].sort((a, b) => a - b);
  if (body.status) service.status = body.status;
  if ('availability' in body) service.availability = body.availability ?? null;
  service.updated_at = nowIso();
  // Bookings and relationships show the service name too.
  for (const r of relationshipsOf(service.agency.id)) for (const s of r.eligible_services) if (s.id === service.id) Object.assign(s, { name: service.name, category: service.category });
  const action = body.status && body.status !== before ? (body.status === 'active' ? 'service.activated' : 'service.deactivated') : 'service.updated';
  audit(ctx, action, 'service', service.id);
  return ok(withCompanions(service));
}

function summaryOf(service: Service): Schema<'ServiceSummary'> {
  return { id: service.id, name: service.name, category: service.category };
}

async function setCompanions(ctx: MockContext): Promise<Response> {
  const service = ownService(ctx);
  if (!service) return notFound(ctx.request);
  const body = await jsonBody<Schema<'CompanionIdsRequest'>>(ctx.request);
  const ids = body.companion_ids;
  const relationships = relationshipsOf(service.agency.id);
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some((id) => !relationships.some((r) => r.companion.id === id))) {
    return validation(ctx.request, { companion_ids: [zhOrEn(ctx.lang, '请只选择本机构的陪伴员。', 'Choose companions of your agency only.')] });
  }
  for (const rel of relationships) {
    const eligible = ids.includes(rel.companion.id);
    const listed = rel.eligible_services.some((s) => s.id === service.id);
    if (eligible && !listed) rel.eligible_services.push(summaryOf(service));
    if (!eligible && listed) rel.eligible_services = rel.eligible_services.filter((s) => s.id !== service.id);
  }
  service.updated_at = nowIso();
  audit(ctx, 'service.companions_updated', 'service', service.id, { companion_ids: ids });
  return ok(withCompanions(service));
}

async function setCompanionServices(ctx: MockContext): Promise<Response> {
  const agencyId = agencyIdOf(ctx);
  const rel = relationshipsOf(agencyId).find((r) => r.companion.id === ctx.params.companion_id);
  if (!rel) return notFound(ctx.request);
  const body = await jsonBody<Schema<'ServiceIdsRequest'>>(ctx.request);
  const ids = body.service_ids;
  const services = servicesOf(agencyId);
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some((id) => !services.some((s) => s.id === id))) {
    return validation(ctx.request, { service_ids: [zhOrEn(ctx.lang, '请只选择本机构的服务。', 'Choose services of your agency only.')] });
  }
  rel.eligible_services = services.filter((s) => ids.includes(s.id)).map(summaryOf);
  audit(ctx, 'agency_companion.services_updated', 'companion', rel.companion.id, { service_ids: ids });
  return ok(rel);
}

export const agencyServiceHandlers = [
  handle('agencyListServices', list),
  handle('agencyCreateService', create),
  handle('agencyGetService', get),
  handle('agencyUpdateService', update),
  handle('agencySetServiceCompanions', setCompanions),
  handle('agencySetCompanionServices', setCompanionServices),
];
