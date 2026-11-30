import { env } from '@/config/env';
import { ApiError } from './errors';
import type { Envelope, ListQuery, Page } from './types';

/**
 * The only HTTP client. Same code for DATA_SOURCE=mock (MSW intercepts /api/v1) and DATA_SOURCE=api.
 * - Web never reads a token: the session is a cookie (`credentials: 'include'`), see session.ts.
 * - 401 → the registered handler wipes the session and goes to login (docs/08 §3).
 */
type UnauthenticatedHandler = () => void;
let onUnauthenticated: UnauthenticatedHandler | null = null;
let currentLanguage = 'en';

export function setUnauthenticatedHandler(handler: UnauthenticatedHandler | null): void {
  onUnauthenticated = handler;
}

/** Sent as Accept-Language so the server localises `message` and notification text. */
export function setRequestLanguage(language: string): void {
  currentLanguage = language;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: ListQuery | Record<string, string | number | boolean | undefined>;
  /** Required on 🔑 operations (one UUID per draft / per attempt). */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export function buildQueryString(query: RequestOptions['query']): string {
  if (!query) return '';
  const params = new URLSearchParams();
  const q = query as ListQuery & Record<string, unknown>;
  const isList = 'page' in q || 'perPage' in q || 'sort' in q || 'filter' in q;
  if (isList) {
    if (q.page) params.set('page', String(q.page));
    if (q.perPage) params.set('per_page', String(q.perPage));
    if (q.sort) params.set('sort', q.sort);
    for (const [key, value] of Object.entries(q.filter ?? {})) {
      if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) continue;
      params.set(`filter[${key}]`, Array.isArray(value) ? value.join(',') : String(value));
    }
  } else {
    for (const [key, value] of Object.entries(q)) {
      if (value !== undefined && value !== '') params.set(key, String(value));
    }
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export function apiUrl(path: string, query?: RequestOptions['query']): string {
  // Same-origin base (`/api/v1`) is made absolute so fetch also works outside a browser (tests, SSR).
  const base = env.apiBaseUrl.startsWith('/') && typeof location !== 'undefined' ? `${location.origin}${env.apiBaseUrl}` : env.apiBaseUrl;
  return `${base}/${path.replace(/^\//, '')}${buildQueryString(query)}`;
}

async function send(path: string, options: RequestOptions, accept: string): Promise<Response> {
  const headers: Record<string, string> = { Accept: accept, 'Accept-Language': currentLanguage };
  // FormData (chat images) sets its own multipart boundary; everything else is JSON.
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  let response: Response;
  try {
    response = await fetch(apiUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
      credentials: 'include',
      signal: options.signal,
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw ApiError.network(cause);
  }

  if (!response.ok) {
    let body: Record<string, unknown> | null = null;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      body = null;
    }
    const error = ApiError.fromBody(response.status, body, response.headers.get('Retry-After'));
    if (error.code === 'UNAUTHENTICATED') onUnauthenticated?.();
    throw error;
  }
  return response;
}

async function requestEnvelope<T>(path: string, options: RequestOptions = {}): Promise<Envelope<T>> {
  const response = await send(path, options, 'application/json');
  if (response.status === 204 || response.status === 202) return { data: undefined as T };
  return (await response.json()) as Envelope<T>;
}

export const apiClient = {
  /** Returns `data` of a `{ data }` envelope. */
  async get<T>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await requestEnvelope<T>(path, { ...options, method: 'GET' })).data;
  },
  /** Returns `{ data, meta }` of a paginated list. */
  async page<T>(path: string, query: ListQuery, signal?: AbortSignal): Promise<Page<T>> {
    const env = await requestEnvelope<T[]>(path, { method: 'GET', query, signal });
    if (!env.meta) throw new ApiError({ status: 500, code: 'SERVER_ERROR', message: 'Missing pagination meta' });
    return { data: env.data, meta: env.meta };
  },
  async post<T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await requestEnvelope<T>(path, { ...options, method: 'POST', body })).data;
  },
  async patch<T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await requestEnvelope<T>(path, { ...options, method: 'PATCH', body })).data;
  },
  async put<T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await requestEnvelope<T>(path, { ...options, method: 'PUT', body })).data;
  },
  async delete<T = void>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> {
    return (await requestEnvelope<T>(path, { ...options, method: 'DELETE' })).data;
  },
  /** CSV export endpoints (`text/csv`, Content-Disposition filename). */
  async file(path: string, query: RequestOptions['query']): Promise<{ blob: Blob; filename: string }> {
    const response = await send(path, { method: 'GET', query }, 'text/csv');
    const disposition = response.headers.get('Content-Disposition') ?? '';
    const match = disposition.match(/filename="?([^";]+)"?/);
    return { blob: await response.blob(), filename: match?.[1] ?? 'export.csv' };
  },
};

/** UUID v4 for Idempotency-Key headers. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}
