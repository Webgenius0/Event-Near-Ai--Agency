/**
 * Contract-driven mock engine shared by every MSW handler.
 *
 * For each request it: matches the operation in API_OPERATIONS (generated from openapi.yaml) →
 * simulates latency / error rate → resolves the mock session → applies x-roles (401 / 403, before any
 * record is loaded) → checks Idempotency-Key on 🔑 operations (replay = first response) → runs the
 * resolver, which applies the operation's x-isolation rule (404 outside the caller's scope).
 */
import { HttpResponse, delay, http } from 'msw';
import type { HttpHandler } from 'msw';
import type { Schema } from '@/lib/api/types';
import { API_BASE_PATH } from '@/types/api.generated';
import { API_OPERATIONS } from '@/types/operations.generated';
import type { ApiOperation } from '@/types/operations.generated';
import { getDb } from './db';
import { serverMessage } from './messages';
import { getMockSettings } from './runtime';

type User = Schema<'User'>;
type ErrorCode = Schema<'ErrorCode'>;

export const SESSION_COOKIE = 'en_mock_session';

/** Mock session = cookie `en_mock_session=mock.<userId>.<nonce>` (stands in for the Sanctum cookie). */
const revoked = new Set<string>();

export function createSessionToken(userId: string): string {
  return `mock.${userId}.${Math.random().toString(36).slice(2, 10)}`;
}

export function revokeSessionToken(token: string): void {
  revoked.add(token);
}

function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function sessionTokenFrom(request: Request, cookies: Record<string, string>): string | null {
  // In a DOM (browser MSW, jsdom tests) document.cookie is the source of truth: MSW's own cookie
  // store would otherwise keep a session alive after the page removed the cookie.
  if (typeof document !== 'undefined') return readCookie(document.cookie, SESSION_COOKIE);
  return readCookie(request.headers.get('cookie'), SESSION_COOKIE) ?? cookies[SESSION_COOKIE] ?? null;
}

export function userForToken(token: string | null): User | null {
  if (!token || revoked.has(token)) return null;
  const m = token.match(/^mock\.(\d+)\.[a-z0-9]+$/);
  if (!m) return null;
  return getDb().users.find((u) => u.id === m[1]) ?? null;
}

/** Set-Cookie for the mock session. In a DOM (browser MSW, jsdom tests) it is also written to document.cookie. */
export function sessionCookieHeader(token: string | null): string {
  const value = token === null ? `${SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax` : `${SESSION_COOKIE}=${token}; Path=/; SameSite=Lax`;
  if (typeof document !== 'undefined') document.cookie = value;
  return value;
}

// ─── Responses ───────────────────────────────────────────────────────────────
export function ok<T>(data: T, init?: { status?: number; meta?: Schema<'PaginationMeta'>; headers?: Record<string, string> }): Response {
  const body = init?.meta ? { data, meta: init.meta } : { data };
  return HttpResponse.json(body, { status: init?.status ?? 200, headers: init?.headers });
}

export function noContent(status: 202 | 204 = 204): Response {
  return new HttpResponse(null, { status });
}

export function fail(
  request: Request,
  status: number,
  code: ErrorCode,
  options?: { errors?: Record<string, string[]>; message?: string; headers?: Record<string, string> },
): Response {
  const body: Schema<'Error'> = { message: options?.message ?? serverMessage(code, request.headers.get('accept-language')), code };
  if (options?.errors) body.errors = options.errors;
  return HttpResponse.json(body, { status, headers: options?.headers });
}

export const notFound = (request: Request): Response => fail(request, 404, 'NOT_FOUND');

export function validation(request: Request, errors: Record<string, string[]>): Response {
  return fail(request, 422, 'VALIDATION_ERROR', { errors });
}

// ─── Lists ───────────────────────────────────────────────────────────────────
export interface ListParams {
  page: number;
  perPage: number;
  sort: string | null;
  filter: Record<string, string>;
}

export function parseList(url: URL): ListParams | { error: Record<string, string[]> } {
  const page = Number(url.searchParams.get('page') ?? '1');
  const perPage = Number(url.searchParams.get('per_page') ?? '20');
  const errors: Record<string, string[]> = {};
  if (!Number.isInteger(page) || page < 1) errors.page = ['The page must be at least 1.'];
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) errors.per_page = ['The per page must be between 1 and 100.'];
  if (Object.keys(errors).length) return { error: errors };
  const filter: Record<string, string> = {};
  for (const [key, value] of url.searchParams) {
    const m = key.match(/^filter\[([a-z_]+)\]$/);
    if (m?.[1] && value !== '') filter[m[1]] = value;
  }
  return { page, perPage, sort: url.searchParams.get('sort'), filter };
}

export function paginate<T>(rows: readonly T[], params: ListParams): { data: T[]; meta: Schema<'PaginationMeta'> } {
  const total = rows.length;
  const lastPage = Math.max(1, Math.ceil(total / params.perPage));
  const start = (params.page - 1) * params.perPage;
  return { data: rows.slice(start, start + params.perPage), meta: { page: params.page, per_page: params.perPage, total, last_page: lastPage } };
}

// ─── Operation matching ──────────────────────────────────────────────────────
const compiled = API_OPERATIONS.map((op) => {
  const names: string[] = [];
  const source = op.path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{([a-z_]+)\}/g, (_m, name: string) => {
    names.push(name);
    return '([^/]+)';
  });
  return { op, names, re: new RegExp(`^${source}$`) };
});

export function matchOperation(method: string, path: string): { op: ApiOperation; params: Record<string, string> } | null {
  for (const c of compiled) {
    if (c.op.method !== method.toUpperCase()) continue;
    const m = path.match(c.re);
    if (m) return { op: c.op, params: Object.fromEntries(c.names.map((n, i) => [n, decodeURIComponent(m[i + 1] ?? '')])) };
  }
  return null;
}

export function operationById(id: string): ApiOperation {
  const op = API_OPERATIONS.find((o) => o.id === id);
  if (!op) throw new Error(`Unknown operationId "${id}" — not in openapi.yaml`);
  return op;
}

// ─── Gate (latency, errors, roles, idempotency) ──────────────────────────────
const NO_RANDOM_FAILURE = new Set(['authLogin', 'authVerifyTwoFactor', 'authLogout', 'meGet', 'configGet']);
const idempotencyStore = new Map<string, { body: string; response: Response }>();

export function resetEngineForTests(): void {
  revoked.clear();
  idempotencyStore.clear();
}

export interface MockContext {
  request: Request;
  url: URL;
  op: ApiOperation;
  params: Record<string, string>;
  /** Null only on public operations. */
  user: User | null;
  token: string | null;
  lang: string | null;
}

export type Resolver = (ctx: MockContext) => Response | Promise<Response>;

async function gate(op: ApiOperation, request: Request, cookies: Record<string, string>, params: Record<string, string>, resolver: Resolver): Promise<Response> {
  const settings = getMockSettings();
  if (settings.latency) await delay(300 + Math.floor(Math.random() * 1200));
  if (settings.errorRate > 0 && !NO_RANDOM_FAILURE.has(op.id) && Math.random() < settings.errorRate) {
    return fail(request, 500, 'SERVER_ERROR');
  }

  const token = sessionTokenFrom(request, cookies);
  const user = userForToken(token);
  const isPublic = op.roles.includes('public');
  if (!isPublic) {
    if (!user) return fail(request, 401, 'UNAUTHENTICATED');
    if (!op.roles.includes(user.role)) return fail(request, 403, 'FORBIDDEN');
    if (user.status === 'suspended') return fail(request, 403, 'FORBIDDEN');
  }

  const ctx: MockContext = { request, url: new URL(request.url), op, params, user, token, lang: request.headers.get('accept-language') };

  if (op.idempotent) {
    const key = request.headers.get('idempotency-key');
    if (!key) return validation(request, { 'Idempotency-Key': ['The Idempotency-Key header is required.'] });
    const body = await request.clone().text();
    const storeKey = `${user?.id ?? 'public'}:${op.id}:${key}`;
    const previous = idempotencyStore.get(storeKey);
    if (previous) return previous.body === body ? previous.response.clone() : fail(request, 409, 'CONFLICT');
    const response = await resolver(ctx);
    if (response.status < 500) idempotencyStore.set(storeKey, { body, response: response.clone() });
    return response;
  }
  return resolver(ctx);
}

/** Registers a handler for one contract operation. Path, method and roles come from openapi.yaml. */
export function handle(operationId: string, resolver: Resolver): HttpHandler {
  const op = operationById(operationId);
  const path = `*${API_BASE_PATH}${op.path.replace(/\{([a-z_]+)\}/g, ':$1')}`;
  const method = op.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
  return http[method](path, ({ request, cookies, params }) =>
    gate(op, request, cookies, Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), resolver),
  );
}

/**
 * Last handler: any /api/v1 call without a dedicated handler still gets the contract's role gate,
 * then 404 (unknown path) or a "not mocked yet" 500 that later feature tasks replace.
 */
export const fallbackHandler: HttpHandler = http.all(`*${API_BASE_PATH}/*`, ({ request, cookies }) => {
  const url = new URL(request.url);
  const path = url.pathname.slice(url.pathname.indexOf(API_BASE_PATH) + API_BASE_PATH.length);
  const match = matchOperation(request.method, path);
  if (!match) return notFound(request);
  return gate(match.op, request, cookies, match.params, (ctx) => {
    if (typeof console !== 'undefined') console.warn(`[mock] ${match.op.id} (${request.method} ${path}) has no handler yet.`);
    return fail(ctx.request, 500, 'SERVER_ERROR', { message: serverMessage('NOT_MOCKED', ctx.lang) });
  });
});

// ─── Role-specific fields ────────────────────────────────────────────────────
/** Strips `stripe` and `stripe_*_id` for every role except super_admin (fixtures/README.md rule 2). */
export function forRole<T>(value: T, user: User | null): T {
  if (user?.role === 'super_admin') return structuredClone(value);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, child] of Object.entries(v)) {
        if (k === 'stripe' || /^stripe_.*_id$/.test(k)) continue;
        out[k] = walk(child);
      }
      return out;
    }
    return v;
  };
  return walk(value) as T;
}
