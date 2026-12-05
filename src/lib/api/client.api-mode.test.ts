import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TASK-093: DATA_SOURCE=api uses the Sanctum SPA cookie session. Writes carry X-XSRF-TOKEN from the XSRF-TOKEN
 * cookie, fetched from /sanctum/csrf-cookie first when missing; reads never fetch it.
 */
vi.mock('@/config/env', () => ({
  env: { dataSource: 'api', apiBaseUrl: '/api/v1', appEnv: 'development', mockTimeShift: false },
  isNonProduction: true,
}));

const { apiClient } = await import('./client');

type Call = { url: string; method: string; headers: Record<string, string> };
let calls: Call[];

function clearXsrf() {
  document.cookie = 'XSRF-TOKEN=; Path=/; Max-Age=0';
}

beforeEach(() => {
  calls = [];
  clearXsrf();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = String(input);
      calls.push({ url, method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string> });
      // The csrf endpoint sets the cookie (URL-encoded, as Laravel does).
      if (url.endsWith('/sanctum/csrf-cookie')) {
        document.cookie = `XSRF-TOKEN=${encodeURIComponent('eyJpdiI6IjEyMyJ9==')}; Path=/`;
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ data: { ok: true } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearXsrf();
});

describe('apiClient in api mode', () => {
  it('fetches the CSRF cookie before the first write and sends the decoded token', async () => {
    await apiClient.post('/agency/bookings/1001/confirm', undefined, { idempotencyKey: 'k-1' });
    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual(['GET /sanctum/csrf-cookie', 'POST /api/v1/agency/bookings/1001/confirm']);
    expect(calls[1]?.headers['X-XSRF-TOKEN']).toBe('eyJpdiI6IjEyMyJ9==');
  });

  it('reuses an existing XSRF-TOKEN cookie on later writes', async () => {
    document.cookie = `XSRF-TOKEN=${encodeURIComponent('existing-token')}; Path=/`;
    await apiClient.patch('/agency/profile', { name: 'Hudson Care Companions' });
    await apiClient.delete('/agency/invitations/5');
    expect(calls.map((c) => c.method)).toEqual(['PATCH', 'DELETE']);
    expect(calls.every((c) => c.headers['X-XSRF-TOKEN'] === 'existing-token')).toBe(true);
  });

  it('never fetches the cookie or sends the header on reads', async () => {
    await apiClient.get('/me');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.headers['X-XSRF-TOKEN']).toBeUndefined();
  });
});

describe('apiClient on 429 RATE_LIMITED (BUG-172)', () => {
  const limited = (retryAfter: string) =>
    new Response(JSON.stringify({ code: 'RATE_LIMITED', message: 'Too many requests.' }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': retryAfter } });
  const ok = () => new Response(JSON.stringify({ data: { ok: true } }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  function answer(...responses: Array<() => Response>) {
    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init: RequestInit = {}) => {
        const url = String(input);
        if (url.endsWith('/sanctum/csrf-cookie')) {
          document.cookie = 'XSRF-TOKEN=t; Path=/';
          return new Response(null, { status: 204 });
        }
        seen.push(init.method ?? 'GET');
        return (responses.shift() ?? ok)();
      }),
    );
    return seen;
  }

  it('waits for Retry-After and sends a read once more instead of failing', async () => {
    const seen = answer(() => limited('0'), ok);
    await expect(apiClient.get('/agency/families/5')).resolves.toEqual({ ok: true });
    expect(seen).toEqual(['GET', 'GET']);
  });

  it('surfaces a second 429 (one retry only)', async () => {
    const seen = answer(() => limited('0'), () => limited('0'));
    await expect(apiClient.get('/app-config')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(seen).toHaveLength(2);
  });

  it('does not wait when Retry-After is longer than the cap', async () => {
    const seen = answer(() => limited('45'));
    await expect(apiClient.get('/notifications')).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfterSeconds: 45 });
    expect(seen).toHaveLength(1);
  });

  it('never repeats a write', async () => {
    const seen = answer(() => limited('0'));
    await expect(apiClient.post('/agency/bookings/1001/confirm', undefined, { idempotencyKey: 'k-2' })).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(seen).toEqual(['POST']);
  });

  it('stops waiting when the request is aborted', async () => {
    answer(() => limited('5'));
    const controller = new AbortController();
    const pending = apiClient.get('/conversations', { signal: controller.signal });
    await new Promise((r) => setTimeout(r, 0));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
