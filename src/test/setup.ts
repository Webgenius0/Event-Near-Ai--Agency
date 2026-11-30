import '@testing-library/jest-dom/vitest';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { setClientClockForTests } from '@/lib/clock';
import { resetQueryClientForTests } from '@/lib/query-client';
import { ANCHOR_NOW, configureMockClock, resetDb } from '@/mocks/db';
import { resetEngineForTests } from '@/mocks/engine';
import { resetAuthHandlersForTests } from '@/mocks/handlers/auth';
import { overrideMockSettingsForTests } from '@/mocks/runtime';
import { server } from '@/mocks/server';
import { useSessionStore } from '@/stores/session.store';
import { useToastStore } from '@/components/ui/toast';

// next/navigation is not available outside the Next runtime.
export const routerMock = { replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => routerMock,
  usePathname: () => '/agency/bookings',
  useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn(),
}));

function clearCookies() {
  if (typeof document === 'undefined') return;
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0]?.trim();
    if (name) document.cookie = `${name}=; Path=/; Max-Age=0`;
  }
}

// jsdom's FormData / File / Blob are not understood by Node's fetch (a multipart body would never be sent).
// The chat upload (G-58) needs real multipart bodies, so tests use Node's own classes; they have the same API.
const NodeFormData = (await new Response(new URLSearchParams('probe=1')).formData()).constructor as typeof FormData;
Object.assign(globalThis, { FormData: NodeFormData, File: NodeFile, Blob: NodeBlob });

beforeAll(() => {
  configureMockClock({ shift: false }); // fixtures stay on the anchor day (17 Nov 2026)
  server.listen({ onUnhandledRequest: 'error' });
});

beforeEach(() => {
  overrideMockSettingsForTests({ latency: false, errorRate: 0, largeDataset: true });
  setClientClockForTests(() => Date.parse(ANCHOR_NOW));
  resetDb();
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetEngineForTests();
  resetAuthHandlersForTests();
  resetQueryClientForTests();
  useSessionStore.getState().clear();
  useToastStore.setState({ toasts: [] });
  clearCookies();
  vi.clearAllMocks();
});

afterAll(() => server.close());
