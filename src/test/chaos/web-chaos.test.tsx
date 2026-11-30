/**
 * TASK-024 chaos pass (web, jsdom + MSW). Evidence for brainstorming NFR-05…NFR-26; the matrix lives
 * in tests/chaos/README.md. Layout checks that need a real browser (200 % text, long names, desktop
 * deep links) are in e2e/chaos.spec.ts.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { BookingDetails } from '@/features/agency/bookings/booking-details';
import { AgencyBookingsPage } from '@/features/agency/bookings/bookings-page';
import { CompanionsPage } from '@/features/agency/companions/companions-page';
import { FamiliesPage } from '@/features/agency/families/families-page';
import { MessagesPage } from '@/features/agency/messages/messages-page';
import { OverviewPage } from '@/features/agency/overview/overview-page';
import { PaymentsPage } from '@/features/agency/payments/payments-page';
import { ServicesPage } from '@/features/agency/services/services-page';
import { messagesFor } from '@/i18n/messages';
import { session } from '@/lib/api/session';
import { getQueryClient } from '@/lib/query-client';
import { getDb } from '@/mocks/db';
import { overrideMockSettingsForTests } from '@/mocks/runtime';
import { server } from '@/mocks/server';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';

/** Counts the requests that reach the mock server (method + path suffix). */
function recordRequests() {
  const seen: { method: string; path: string; key: string | null }[] = [];
  const listener = ({ request }: { request: Request }) => {
    seen.push({ method: request.method, path: new URL(request.url).pathname, key: request.headers.get('Idempotency-Key') });
  };
  server.events.on('request:start', listener);
  return {
    count: (method: string, suffix: string) => seen.filter((r) => r.method === method && r.path.endsWith(suffix)).length,
    keys: (method: string, suffix: string) => new Set(seen.filter((r) => r.method === method && r.path.endsWith(suffix)).map((r) => r.key)),
    stop: () => server.events.removeListener('request:start', listener),
  };
}

/** English UI strings with a different 简中 translation (no placeholders, > 3 chars). */
function englishOnlyStrings(): Set<string> {
  const flat = (obj: unknown, prefix = '', out = new Map<string, string>()) => {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (typeof v === 'string') out.set(`${prefix}${k}`, v);
      else if (v && typeof v === 'object') flat(v, `${prefix}${k}.`, out);
    }
    return out;
  };
  const en = flat(messagesFor('en'));
  const zh = flat(messagesFor('zh-Hans'));
  const endonyms = new Set(['English']);
  const out = new Set<string>();
  for (const [key, value] of en) {
    if (value.length > 3 && !value.includes('{') && !endonyms.has(value) && zh.get(key) && zh.get(key) !== value) out.add(value);
  }
  return out;
}

/** Text of every leaf element on the page (what a user reads), for copy checks. */
function visibleTexts(): string[] {
  return Array.from(document.body.querySelectorAll('*'))
    .filter((el) => el.children.length === 0)
    .map((el) => el.textContent?.trim() ?? '')
    .filter(Boolean);
}

describe('double click (NFR-12)', () => {
  // BUG-004 regression: both clicks of a fast double click used to reach the mutation before React showed
  // the locked button (second request with a rotated key → 409 → false "updated by someone else" alert).
  // `useSingleFlightMutation` now drops the second click.
  it('BUG-004: Confirm request double-clicked → one request, one key, no false conflict alert', async () => {
    await signIn(HUDSON_ADMIN);
    const requests = recordRequests();
    const user = userEvent.setup();
    renderWithProviders(<BookingDetails bookingId="1001" />);
    await user.dblClick(await screen.findByRole('button', { name: 'Confirm request' }));
    expect(await screen.findByText('EN-1001 confirmed. Assign a companion next.')).toBeInTheDocument();
    expect(requests.count('POST', '/agency/bookings/1001/confirm')).toBe(1);
    expect(requests.keys('POST', '/agency/bookings/1001/confirm').size).toBe(1);
    expect(screen.getAllByText('EN-1001 confirmed. Assign a companion next.')).toHaveLength(1);
    expect(screen.queryByText("This booking was just updated by someone else. We've refreshed it.")).not.toBeInTheDocument();
    requests.stop();
  });

  it('Confirm request double-clicked: the server still records exactly one confirm (Idempotency + 409)', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingDetails bookingId="1001" />);
    await user.dblClick(await screen.findByRole('button', { name: 'Confirm request' }));
    expect(await screen.findByText('EN-1001 confirmed. Assign a companion next.')).toBeInTheDocument();
    await waitFor(() => expect(getDb().statusHistory['1001']!.at(-1)?.to).toBe('confirmed'));
    expect(getDb().statusHistory['1001']!.filter((h) => h.to === 'confirmed')).toHaveLength(1);
  });

  it('Decline submitted twice from the dialog → one decline', async () => {
    await signIn(HUDSON_ADMIN);
    const requests = recordRequests();
    const user = userEvent.setup();
    renderWithProviders(<BookingDetails bookingId="1003" />);
    await user.click(await screen.findByRole('button', { name: 'Decline request' }));
    const dialog = await screen.findByRole('dialog', { name: 'Decline request EN-1003' });
    await user.type(within(dialog).getByLabelText('Reason'), 'No companion is free for this errand.');
    await user.dblClick(within(dialog).getByRole('button', { name: 'Decline request' }));
    expect(await screen.findByText('EN-1003 declined. The family receives a full refund.')).toBeInTheDocument();
    expect(requests.count('POST', '/agency/bookings/1003/decline')).toBe(1);
    requests.stop();
  });
});

describe('slow network (300–1500 ms per request)', () => {
  it('the bookings table shows its loading state, then the rows', async () => {
    await signIn(HUDSON_ADMIN);
    overrideMockSettingsForTests({ latency: true });
    renderWithProviders(<AgencyBookingsPage />);
    expect(await screen.findByText('Loading table rows')).toBeInTheDocument();
    expect((await screen.findAllByRole('link', { name: /^EN-\d+$/ }, { timeout: 6000 })).length).toBeGreaterThan(0);
    expect(screen.queryByText('Loading table rows')).not.toBeInTheDocument();
  });

  it('a slow confirm keeps the button locked until the answer arrives', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingDetails bookingId="1001" />);
    const confirm = await screen.findByRole('button', { name: 'Confirm request' });
    overrideMockSettingsForTests({ latency: true });
    const requests = recordRequests();
    await user.click(confirm);
    await waitFor(() => expect(confirm).toBeDisabled());
    await user.click(confirm);
    expect(await screen.findByText('EN-1001 confirmed. Assign a companion next.', undefined, { timeout: 6000 })).toBeInTheDocument();
    expect(requests.count('POST', '/agency/bookings/1001/confirm')).toBe(1);
    requests.stop();
  });
});

describe('logout → login as another account in the same tab (NFR-14)', () => {
  it('Hudson admin → Lotus Bridge admin: the booking Hudson just viewed is "Page not found", not cached', async () => {
    await signIn(HUDSON_ADMIN);
    const first = renderWithProviders(<BookingDetails bookingId="1001" />);
    expect(await screen.findByRole('heading', { name: 'Booking EN-1001' })).toBeInTheDocument();
    first.unmount();

    await session.logout();
    expect(getQueryClient().getQueryCache().getAll()).toHaveLength(0);
    await signIn(LOTUS_ADMIN);
    renderWithProviders(<BookingDetails bookingId="1001" />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByText('Booking EN-1001')).not.toBeInTheDocument();
  });

});

describe('简中 (zh-Hans)', () => {
  // Each page waits for a piece of fixture data (EN names stay EN — only UI strings must be translated).
  const agencyPages: [string, () => React.ReactElement, RegExp][] = [
    ['overview', () => <OverviewPage />, /^#EN-\d{4}$/],
    ['bookings', () => <AgencyBookingsPage />, /^EN-\d{4}$/],
    ['booking details', () => <BookingDetails bookingId="1001" />, /EN-1001/],
    ['services', () => <ServicesPage />, /^Afternoon companionship visit$/],
    ['companions', () => <CompanionsPage />, /^Mei Lin$/],
    ['messages', () => <MessagesPage />, /EN-\d{4}/],
    ['payments', () => <PaymentsPage />, /^EN-\d{4}$/],
  ];

  it.each(agencyPages)('agency %s: no English UI string left', async (_name, page, data) => {
    await signIn(HUDSON_ADMIN);
    const english = englishOnlyStrings();
    renderWithProviders(page(), { locale: 'zh-Hans' });
    expect((await screen.findAllByText(data)).length).toBeGreaterThan(0);
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
    expect(visibleTexts().filter((t) => english.has(t))).toEqual([]);
  });


  it('agency families: recipients one per line (G-21), and no English ", " in 简中 (BUG-010)', async () => {
    await signIn(HUDSON_ADMIN); // Grace Chen's family: visits for Wei Chen and Grace Chen
    renderWithProviders(<FamiliesPage />, { locale: 'zh-Hans' });
    expect((await screen.findAllByText('Wei Chen')).length).toBeGreaterThan(0);
    expect(visibleTexts().filter((t) => /[A-Za-z], [A-Z]/.test(t))).toEqual([]);
  });

  it('agency families: English shows each recipient with the relationship', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<FamiliesPage />, { locale: 'en' });
    const row = (await screen.findByText('grace.chen@example.com')).closest('tr')!;
    expect(within(row).getByText('Wei Chen')).toBeInTheDocument();
    expect(within(row).getByText('Parent')).toBeInTheDocument();
  });
});
