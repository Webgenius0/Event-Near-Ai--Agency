import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { setClientClockForTests } from '@/lib/clock';
import { overrideMockSettingsForTests } from '@/mocks/runtime';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';
import { routerMock } from '@/test/setup';
import { BookingDetails } from './bookings/booking-details';
import { AgencyBookingsPage } from './bookings/bookings-page';
import { isOverdueFinish, waitingMinutes } from './bookings/timing';
import { ServiceDetails } from './services/service-details';
import { ServiceForm } from './services/service-form';
import { ServicesPage } from './services/services-page';

const HARLEM_ADMIN = 'denise.carter@harlemhearth.example';

describe('G-27 / G-32 services list and categories', () => {
  it('lists every service of this agency with status; a category card filters the server query', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<ServicesPage />);
    expect(await screen.findByRole('link', { name: 'Afternoon companionship visit' })).toHaveAttribute('href', '/agency/services/201');
    const inactive = screen.getByRole('link', { name: 'Video calls & smartphone help' }).closest('tr')!;
    expect(within(inactive).getByText('Inactive')).toBeInTheDocument();
    expect(screen.queryByText('Mandarin & Cantonese conversation visit')).not.toBeInTheDocument(); // Lotus Bridge only

    const outings = await screen.findByRole('button', { name: /Outings & Social Companionship.*2 services/ });
    await user.click(outings);
    expect(outings).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Afternoon companionship visit' })).not.toBeInTheDocument());
    expect(screen.getByRole('link', { name: 'Central Park walk & museum outing' })).toBeInTheDocument();
  });

  it('new agency: empty state with "Add your first service"', async () => {
    await signIn(HARLEM_ADMIN);
    renderWithProviders(<ServicesPage />);
    expect(await screen.findByText('No services yet')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add your first service' }));
    expect(routerMock.push).toHaveBeenCalledWith('/agency/services/new');
  });

  it('error state with retry', async () => {
    await signIn(HUDSON_ADMIN);
    overrideMockSettingsForTests({ errorRate: 1 });
    renderWithProviders(<ServicesPage />);
    expect((await screen.findAllByText("We couldn't load this page", {}, { timeout: 5000 })).length).toBeGreaterThan(0);
  });

  it('简中: labels from the lexicon', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<ServicesPage />, { locale: 'zh-Hans' });
    expect(await screen.findByRole('link', { name: 'Video calls & smartphone help' })).toBeInTheDocument();
    expect(screen.getAllByText('已下架').length).toBeGreaterThan(0);
    expect(screen.getAllByText('外出与社交陪伴').length).toBeGreaterThan(0);
  });
});

describe('G-28 / G-31 service form', () => {
  it('shows inline errors, then creates the service and opens it', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<ServiceForm />);
    await user.click(screen.getByRole('button', { name: 'Add service' }));
    expect(await screen.findByText('Choose a category.')).toBeInTheDocument();
    expect(screen.getByText('Enter the service name.')).toBeInTheDocument();
    expect(screen.getByText('Describe what this service includes.')).toBeInTheDocument();
    expect(screen.getByText('Enter a price in dollars, for example 42 or 42.50.')).toBeInTheDocument();
    expect(screen.getByText('Choose at least one visit length.')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /Outings & Social Companionship/ }));
    await user.type(screen.getByLabelText('Service name'), 'Riverside Park sunset walk');
    await user.type(screen.getByLabelText("What's included"), 'A gentle walk along the Hudson with a stop for tea.');
    await user.type(screen.getByLabelText('Hourly price (USD)'), '44.50');
    await user.click(screen.getByRole('checkbox', { name: '2 h' }));
    await user.click(screen.getByRole('radio', { name: 'Set hours for this service' }));
    await user.click(screen.getByRole('button', { name: 'Add service' }));
    expect(await screen.findByText('Choose at least one day.')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Saturday' }));
    await user.click(screen.getByRole('button', { name: 'Add service' }));

    expect(await screen.findByText('Riverside Park sunset walk added.')).toBeInTheDocument();
    expect(routerMock.push).toHaveBeenCalledWith(expect.stringMatching(/^\/agency\/services\/\d+$/));
  });

  it('edit keeps existing values and says that a new price applies to new bookings only', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    const { agencyRepository } = await import('@/lib/api/repositories/agency.repository');
    renderWithProviders(<ServiceForm service={await agencyRepository.service('201')} />);
    expect(screen.getByLabelText('Hourly price (USD)')).toHaveValue('42.00');
    expect(screen.getByText('A new price applies to new bookings only. Existing bookings keep their price.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Hourly price (USD)'));
    await user.type(screen.getByLabelText('Hourly price (USD)'), '46');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Afternoon companionship visit saved.')).toBeInTheDocument();
    expect((await agencyRepository.service('201')).hourly_rate.amount_cents).toBe(4600);
  });
});

describe('G-29 / G-30 / G-33 / G-34 service details', () => {
  it('deactivates after confirmation and updates the eligible companions', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<ServiceDetails serviceId="201" />);
    expect(await screen.findByRole('heading', { name: 'Companions (4)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mei L.' })).toHaveAttribute('href', '/agency/companions/141');

    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog', { name: 'Deactivate Afternoon companionship visit?' });
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText('Afternoon companionship visit is inactive. Families can no longer book it.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Activate' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Choose companions' }));
    const choose = await screen.findByRole('dialog', { name: 'Companions for Afternoon companionship visit' });
    await user.click(await within(choose).findByRole('checkbox', { name: /Naomi Feldman/ }));
    await user.click(within(choose).getByRole('button', { name: 'Save companions' }));
    expect(await screen.findByRole('heading', { name: 'Companions (3)' })).toBeInTheDocument();
  });

  it('another agency’s service → Not found', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<ServiceDetails serviceId="211" />);
    expect(await screen.findByRole('heading', { name: "Page not found" })).toBeInTheDocument();
  });
});

describe('G-35 / G-36 / G-48 bookings list', () => {
  it('new requests show how long the family has waited (NFR-23); quick view shows status and actions', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<AgencyBookingsPage />);
    const requests = await screen.findByRole('tab', { name: /New requests/ });
    await user.click(requests);
    const row = (await screen.findByRole('link', { name: 'EN-1001' })).closest('tr')!;
    expect(within(row).getByText('Waiting 48 min')).toBeInTheDocument();
    expect(routerMock.replace).toHaveBeenCalledWith('/agency/bookings?view=requests');

    await user.click(within(row).getByRole('button', { name: 'Quick view of EN-1001' }));
    const drawer = await screen.findByRole('dialog', { name: 'Booking at a glance' });
    expect(await within(drawer).findByText('Paid')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Confirm request' })).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: 'Open booking details' })).toHaveAttribute('href', '/agency/bookings/1001');
  });

  it('overdue finish badge on a visit still in progress after its end (NFR-20)', async () => {
    expect(isOverdueFinish({ status: 'in_progress', ends_at: '2026-11-17T15:30:00Z' }, Date.parse('2026-11-17T15:31:00Z'))).toBe(true);
    expect(isOverdueFinish({ status: 'assigned', ends_at: '2026-11-17T15:30:00Z' }, Date.parse('2026-11-17T16:00:00Z'))).toBe(false);
    expect(waitingMinutes({ status: 'confirmed', created_at: '2026-11-17T13:00:00Z' }, Date.parse('2026-11-17T14:00:00Z'))).toBeNull();

    setClientClockForTests(() => Date.parse('2026-11-17T16:00:00Z'));
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<AgencyBookingsPage />);
    await user.type(await screen.findByRole('searchbox'), 'EN-1009');
    const row = (await screen.findByRole('link', { name: 'EN-1009' }, { timeout: 3000 })).closest('tr')!;
    expect(within(row).getByText('Overdue finish')).toBeInTheDocument();
  });

  it('G-37 needs a companion: only confirmed visits with nobody assigned, opened from the URL', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<AgencyBookingsPage />);
    await user.click(await screen.findByRole('tab', { name: /Needs a companion/ }));
    expect(routerMock.replace).toHaveBeenCalledWith('/agency/bookings?view=unassigned');
    const table = await screen.findByRole('table');
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBeGreaterThan(1));
    const rows = within(table).getAllByRole('row').slice(1);
    for (const row of rows) {
      expect(within(row).getByText('Not assigned yet')).toBeInTheDocument();
      expect(within(row).getByText('Confirmed')).toBeInTheDocument();
    }
  });

  it('G-47 filters: booking status goes to the server and every row matches; clearing brings all back', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<AgencyBookingsPage />);
    const table = await screen.findByRole('table');
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBeGreaterThan(2));
    const before = within(table).getAllByRole('row').length;

    await user.selectOptions(screen.getByLabelText('Booking status'), 'completed');
    await waitFor(() => {
      const rows = within(table).getAllByRole('row').slice(1);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(within(row).getByText('Completed')).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText('Booking status'), '');
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBe(before));
  });
});

describe('G-38–G-46 / G-49 booking details and actions', () => {
  it('confirm → assign with conflict check; booking and payment status side by side (no platform release)', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingDetails bookingId="1001" />);
    expect(await screen.findByRole('heading', { name: 'Booking EN-1001' })).toBeInTheDocument();
    expect(screen.getByText('Booking status')).toBeInTheDocument();
    expect(screen.getByText('Paid')).toBeInTheDocument();
    expect(screen.queryByText('Not eligible yet')).not.toBeInTheDocument();
    expect(screen.getByText('Waiting 48 min')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm request' }));
    expect(await screen.findByText('EN-1001 confirmed. Assign a companion next.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Assign companion' }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign a companion to EN-1001' });

    await user.click(await within(dialog).findByRole('radio', { name: /Mei Lin/ }));
    expect(await within(dialog).findByText('Mei Lin is not available at this time. Choose another companion or time.')).toBeInTheDocument();
    expect(within(dialog).getByText('Already booked with your agency')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Assign companion' })).toBeDisabled();

    await user.click(within(dialog).getByRole('radio', { name: /Rosa Delgado/ }));
    expect(await within(dialog).findByText('Rosa Delgado is free at this time.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Assign companion' }));
    expect(await screen.findByText('Rosa D. assigned to EN-1001.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Change companion' })).toBeInTheDocument();
    expect(screen.getAllByText('Companion assigned').length).toBeGreaterThan(0);
  });

  it('decline shows the policy text only and needs a reason', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingDetails bookingId="1003" />);
    await user.click(await screen.findByRole('button', { name: 'Decline request' }));
    const dialog = await screen.findByRole('dialog', { name: 'Decline request EN-1003' });
    expect(within(dialog).getByText('Decline this request? The family receives a full refund.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Decline request' }));
    expect(await within(dialog).findByText('Enter a reason — the family will see it.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason'), 'No companion is free for this errand.');
    await user.click(within(dialog).getByRole('button', { name: 'Decline request' }));
    expect(await screen.findByText('EN-1003 declined. The family receives a full refund.')).toBeInTheDocument();
    expect(await screen.findByText('Reason for declining')).toBeInTheDocument();
  });

  it('cancel shows the cancellation policy line; reschedule into another agency’s visit is blocked', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<BookingDetails bookingId="1006" />);
    await user.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    const cancel = await screen.findByRole('dialog', { name: 'Cancel booking EN-1006' });
    expect(within(cancel).getByText('Cancel this booking? Any refund follows the cancellation and refund policy.')).toBeInTheDocument();
    await user.click(within(cancel).getByRole('button', { name: 'Keep booking' }));

    await user.click(screen.getByRole('button', { name: 'Reschedule' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reschedule EN-1006' });
    const date = within(dialog).getByLabelText('New date');
    const time = within(dialog).getByLabelText('New start time');
    await user.clear(date);
    await user.type(date, '2026-11-18');
    await user.clear(time);
    await user.type(time, '10:30');
    expect(await within(dialog).findByText('Mei L. is not available at this time. Choose another companion or time.')).toBeInTheDocument();
    expect(within(dialog).getByText('Not available at this time')).toBeInTheDocument();
    expect(within(dialog).queryByText(/Lotus/)).not.toBeInTheDocument();
  });

  it('another agency’s booking → Not found (never "forbidden")', async () => {
    await signIn(LOTUS_ADMIN);
    renderWithProviders(<BookingDetails bookingId="1001" />);
    expect(await screen.findByRole('heading', { name: "Page not found" })).toBeInTheDocument();
  });
});

describe('G-90 tablet bookings table', () => {
  it('Service, Companion, Payment and Price show only from 1280 px; Reference, Visit time, Person visited and Status always', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<AgencyBookingsPage />);
    const table = await screen.findByRole('table');
    await within(table).findAllByRole('link', { name: /^EN-/ });
    const header = (name: string) => within(table).getByRole('columnheader', { name: new RegExp(`^${name}`) });
    for (const name of ['Service', 'Companion', 'Payment', 'Price']) expect(header(name)).toHaveClass('hidden', 'xl:table-cell');
    for (const name of ['Reference', 'Visit time', 'Person visited', 'Booking status']) expect(header(name)).not.toHaveClass('hidden');
  });
});
