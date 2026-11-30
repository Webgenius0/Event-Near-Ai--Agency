import type { ApiErrorBody, ErrorCode } from './types';

/**
 * Every failed call becomes an ApiError with a contract ErrorCode (docs/08 §3).
 * `network` is client-side only (no response) and maps to the "No connection" copy.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | 'NETWORK_ERROR';
  readonly fieldErrors: Record<string, string[]>;
  readonly retryAfterSeconds: number | null;

  constructor(init: {
    status: number;
    code: ErrorCode | 'NETWORK_ERROR';
    message: string;
    fieldErrors?: Record<string, string[]>;
    retryAfterSeconds?: number | null;
  }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.fieldErrors = init.fieldErrors ?? {};
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
  }

  static fromBody(status: number, body: Partial<ApiErrorBody> | null, retryAfter: string | null): ApiError {
    const fallback: ErrorCode = status === 401 ? 'UNAUTHENTICATED' : status === 403 ? 'FORBIDDEN' : status === 404 ? 'NOT_FOUND' : status === 409 ? 'CONFLICT' : status === 422 ? 'VALIDATION_ERROR' : status === 429 ? 'RATE_LIMITED' : 'SERVER_ERROR';
    const seconds = retryAfter ? Number.parseInt(retryAfter, 10) : NaN;
    return new ApiError({
      status,
      code: body?.code ?? fallback,
      message: body?.message ?? `HTTP ${status}`,
      fieldErrors: body?.errors ?? {},
      retryAfterSeconds: Number.isFinite(seconds) ? seconds : null,
    });
  }

  static network(cause: unknown): ApiError {
    const err = new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Network request failed' });
    (err as { cause?: unknown }).cause = cause;
    return err;
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

/** i18n key for the user-facing message of an error (never show a raw 5xx message). */
export function errorMessageKey(error: unknown): string {
  if (!isApiError(error)) return 'errors.SERVER_ERROR';
  return `errors.${error.code}`;
}
