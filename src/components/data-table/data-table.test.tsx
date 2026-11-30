import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { BookingsTable } from '@/components/bookings/bookings-table';
import { server } from '@/mocks/server';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';

const tableRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);

describe('DataTable on the bookings list', () => {
  it('shows a loading skeleton, then server-paginates 1,000+ fixture rows', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingsTable surface="agency" />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading table rows');
    expect(await screen.findByText('1–20 of 1,225')).toBeInTheDocument();
    expect(tableRows()).toHaveLength(20);
    expect(screen.getByText('Page 1 of 62')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('21–40 of 1,225')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Last page' }));
    expect(await screen.findByText('1,221–1,225 of 1,225')).toBeInTheDocument();
    expect(tableRows()).toHaveLength(5);

    await user.selectOptions(screen.getByLabelText('Rows per page'), '100');
    expect(await screen.findByText('1–100 of 1,225')).toBeInTheDocument();
    expect(tableRows()).toHaveLength(100);
  });

  it('filters on the server and shows the no-match state with Clear filters', async () => {
    await signIn(LOTUS_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingsTable surface="agency" />);
    expect(await screen.findByText('1–10 of 10')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Booking status'), 'pending');
    expect(await screen.findByText('1–1 of 1')).toBeInTheDocument();
    expect(within(tableRows()[0]!).getByText('Pending')).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox'), 'nobody-matches-this');
    expect(await screen.findByText('No bookings match these filters')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);
    expect(await screen.findByText('1–10 of 10')).toBeInTheDocument();
  });

  it('filters by an ET date range', async () => {
    await signIn(LOTUS_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingsTable surface="agency" />);
    await screen.findByText('1–10 of 10');
    // Lotus visits on Thu 19 Nov 2026 (ET): EN-1031 at 10:00 AM ET.
    await user.type(screen.getByLabelText('From'), '2026-11-19');
    await user.type(screen.getByLabelText('To'), '2026-11-19');
    expect(await screen.findByText('1–1 of 1')).toBeInTheDocument();
    expect(screen.getByText('EN-1031')).toBeInTheDocument();
  });

  it('sorts by visit time on the server', async () => {
    await signIn(LOTUS_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingsTable surface="agency" />);
    await screen.findByText('1–10 of 10');
    const header = screen.getByRole('columnheader', { name: /Visit time/ });
    expect(header).toHaveAttribute('aria-sort', 'descending');
    await user.click(within(header).getByRole('button'));
    await waitFor(() => expect(header).toHaveAttribute('aria-sort', 'ascending'));
    await waitFor(() => expect(within(tableRows()[0]!).getByText('EN-1036')).toBeInTheDocument()); // earliest Lotus visit
  });

  it('shows the error state with a working retry', async () => {
    await signIn(HUDSON_ADMIN);
    let calls = 0;
    server.use(
      http.get('*/api/v1/agency/bookings', () => {
        calls += 1;
        return calls <= 2 ? HttpResponse.json({ message: 'boom', code: 'SERVER_ERROR' }, { status: 500 }) : undefined;
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<BookingsTable surface="agency" />);
    expect(await screen.findByText("We couldn't load this page", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText('Something went wrong on our side. Please try again.')).toBeInTheDocument();
    expect(screen.queryByText('boom')).not.toBeInTheDocument(); // never a raw 5xx message
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('1–20 of 1,225')).toBeInTheDocument();
  });

  it('shows the empty state when the agency has no bookings', async () => {
    await signIn('denise.carter@harlemhearth.example'); // Harlem Hearth: new agency
    renderWithProviders(<BookingsTable surface="agency" />);
    expect(await screen.findByText('No bookings yet')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('exports the filtered table as CSV', async () => {
    await signIn(LOTUS_ADMIN);
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:csv');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const user = userEvent.setup();
    renderWithProviders(<BookingsTable surface="agency" />);
    await screen.findByText('1–10 of 10');
    await user.selectOptions(screen.getByLabelText('Booking status'), 'pending');
    await screen.findByText('1–1 of 1');
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const blob = createObjectURL.mock.calls[0]![0];
    const csv = await blob.text();
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain('reference,starts_at_et');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('EN-1031');
    expect(lines[1]).toContain('2026-11-19 10:00 -05:00');
  });

  it('renders 简中 labels', async () => {
    await signIn(LOTUS_ADMIN);
    renderWithProviders(<BookingsTable surface="agency" />, { locale: 'zh-Hans' });
    expect(await screen.findByText('第 1–10 条，共 10 条')).toBeInTheDocument();
    expect(screen.getAllByText('待确认').length).toBeGreaterThan(0);
  });
});
