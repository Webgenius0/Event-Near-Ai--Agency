import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { overrideMockSettingsForTests } from '@/mocks/runtime';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { renderWithProviders } from '@/test/render';
import { NotificationBell } from './notifications/notification-bell';
import { timeAgo } from './notifications/notification-panel';
import { NotificationsPage } from './notifications/notifications-page';
import { PaymentDetails } from './payments/payment-details';
import { PaymentsPage } from './payments/payments-page';
import { ReportsPage } from './reports/reports-page';
import { SettingsPage, toE164 } from './settings/settings-page';


describe('G-62–G-67 payments', () => {
  it('Hudson: summary, payment records with payment status, refunds tab handled by the agency', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<PaymentsPage />);
    const row = (await screen.findByRole('link', { name: 'EN-1011' })).closest('tr')!;
    expect(within(row).getByText('Paid')).toBeInTheDocument();
    expect(within(row).queryByText('Released to agency')).not.toBeInTheDocument();
    expect(within(row).getByText('$135.00')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'EN-1031' })).not.toBeInTheDocument(); // Lotus Bridge's payment (ISO-A)

    await user.click(screen.getByRole('tab', { name: 'Summary' }));
    expect(await screen.findByText('Net after refunds')).toBeInTheDocument();
    expect(screen.queryByText('Held by Compeni AI')).not.toBeInTheDocument();
    expect(await screen.findByText('25 payments', { exact: false })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Refunds' }));
    expect(await screen.findByText(/Refunds go back to the family's card from your agency/)).toBeInTheDocument();
    const refund = (await screen.findAllByRole('link', { name: 'EN-1017' }))[0]!.closest('tr')!;
    expect(within(refund).getByText('Booking declined')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /refund/i })).not.toBeInTheDocument();
  });

  it('filters go to the server and an empty result shows the no-match copy', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<PaymentsPage />);
    await screen.findByRole('link', { name: 'EN-1011' });
    await user.type(screen.getByRole('searchbox'), 'EN-9999');
    expect(await screen.findByText('No payments match', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('error state with retry', async () => {
    await signIn(HUDSON_ADMIN);
    overrideMockSettingsForTests({ errorRate: 1 });
    renderWithProviders(<PaymentsPage />);
    expect(await screen.findByText("We couldn't load this page", {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('G-64 / G-65 details: payment status, refunds handled by the agency, transactions, dispute; another agency → Not found', async () => {
    await signIn(HUDSON_ADMIN);
    const { unmount } = renderWithProviders(<PaymentDetails paymentId="7013" />);
    expect(await screen.findByRole('heading', { name: 'Payment for EN-1013' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Payment status' })).toBeInTheDocument();
    expect(screen.getByText('Your agency handles refunds and payment questions for this booking.')).toBeInTheDocument();
    expect(screen.getByText('Transactions')).toBeInTheDocument();
    expect(screen.getByText('Payment received from the family')).toBeInTheDocument();
    expect(screen.getByText('Response needed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open booking' })).toHaveAttribute('href', '/agency/bookings/1013');
    unmount();

    await signIn(LOTUS_ADMIN);
    renderWithProviders(<PaymentDetails paymentId="7013" />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});

describe('ADR-018 agency-collected payments', () => {
  it('payments say the agency is paid directly; no payouts setup and no platform release', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<PaymentsPage />);
    expect((await screen.findAllByText('Paid directly to your agency')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: /Payouts setup/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/held by Compeni AI|Released to/i)).not.toBeInTheDocument();
  });
});

describe('G-69–G-74 reports', () => {
  it('bookings report for the last 30 days with totals; switching type; invalid range hides export', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<ReportsPage />);
    const table = await screen.findByRole('table', { name: 'Bookings report' });
    expect(within(table).getByText(/^Totals/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Payments' }));
    expect(await screen.findByRole('table', { name: 'Payments report' })).toBeInTheDocument();

    const to = screen.getByLabelText('To (ET)');
    await user.clear(to);
    await user.type(to, '2020-01-01');
    expect(await screen.findByText('The end date must be on or after the start date.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
  });
});

describe('G-75 – G-82 agency settings', () => {
  async function openTab(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(await screen.findByRole('tab', { name }));
  }

  it('G-75 profile: header card with status and stats, About and Contact; Edit information opens G-76', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Hudson Care Companions' })).toBeInTheDocument();
    expect(screen.getByText(/^Approved by Compeni AI on /)).toBeInTheDocument();
    for (const label of ['Rating', 'Companions', 'Services', 'Neighborhoods']) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Contact' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(8);
    expect(screen.queryByText(/staff|permission/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit information' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Agency information' })).toBeInTheDocument();
  });

  it('G-76 information: inline validation, then Save changes', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Information');
    const name = await screen.findByLabelText('Agency name');
    await user.clear(name);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter the agency name (120 characters or fewer).')).toBeInTheDocument();
    await user.type(name, 'Hudson Care Companions');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
  });

  it('G-78 contact: phone is checked and sent in E.164', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Contact & address');
    const phone = await screen.findByLabelText('Public phone');
    await user.clear(phone);
    await user.type(phone, '555');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter a US phone number, for example (212) 555-0142.')).toBeInTheDocument();
    await user.clear(phone);
    await user.type(phone, '(212) 555-0188');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
  });

  it('G-78 office address (contract v0.4.0): loads, saves and is returned by the profile', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Contact & address');
    const address = await screen.findByLabelText('Office address');
    expect(address).toHaveValue('2109 Broadway, Suite 4, New York, NY 10023');
    await user.clear(address);
    await user.type(address, '2112 Broadway, Suite 6, New York, NY 10023');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    expect((await agencyRepository.profile()).office_address).toBe('2112 Broadway, Suite 6, New York, NY 10023');
  });

  it('G-79 service areas: neighborhood chips toggle; at least one is required', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Service areas');
    const group = await screen.findByRole('group', { name: 'Manhattan neighborhoods' });
    for (const chip of within(group).getAllByRole('button', { pressed: true })) await user.click(chip);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Choose at least one neighborhood.')).toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: 'Upper West Side' }));
    expect(within(group).getByRole('button', { name: 'Upper West Side' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
  });

  it('G-80 operating hours: a day that ends before it starts is refused', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Operating hours');
    const monday = await screen.findByRole('switch', { name: 'Open on Monday' });
    if (monday.getAttribute('aria-checked') !== 'true') await user.click(monday);
    const end = screen.getByLabelText('Monday · Closes');
    await user.clear(end);
    await user.type(end, '06:00');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Each open day needs an end time after its start time.')).toBeInTheDocument();
  });

  it('G-81 service settings: switches save with Save changes; cancellation policy notice', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Service settings');
    const photos = await screen.findByRole('switch', { name: 'Visit photos' });
    expect(photos).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Cancellation policy')).toBeInTheDocument();
    await user.click(photos);
    expect(photos).toHaveAttribute('aria-checked', 'false');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Service settings saved.')).toBeInTheDocument();
  });

  it('G-77 logo: a PNG uploads, another file type is refused', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup({ applyAccept: false });
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Logo');
    const input = await screen.findByTestId('logo-file');
    await user.upload(input, new File(['%PDF'], 'logo.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('Use a PNG, JPG or WebP image.')).toBeInTheDocument();
    await user.upload(input, new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' }));
    expect(await screen.findByText('Logo updated.')).toBeInTheDocument();
  });

  it('G-82 account: name saves on leave, wrong current password lands on the field, a notification switch saves', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Account');
    const name = await screen.findByLabelText('Name');
    await user.type(name, ' Jr');
    await user.tab();
    expect(await screen.findByText('Account saved.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Change password' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change password' });
    await user.type(within(dialog).getByLabelText('Current password'), 'not-my-password1');
    await user.type(within(dialog).getByLabelText('New password'), 'NewPassword-2027');
    await user.type(within(dialog).getByLabelText('Confirm new password'), 'NewPassword-2027');
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }));
    expect(await within(dialog).findByText('Your current password is not correct.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    const requests = await screen.findByRole('switch', { name: 'New booking requests' });
    const before = requests.getAttribute('aria-checked');
    await user.click(requests);
    expect(await screen.findByText('Notification settings saved.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'New booking requests' })).not.toHaveAttribute('aria-checked', before!));
  });

  it('error state with retry keeps the tabs', async () => {
    await signIn(HUDSON_ADMIN);
    overrideMockSettingsForTests({ errorRate: 1 });
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await openTab(user, 'Contact & address');
    expect(await screen.findByText("We couldn't load this page", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(8);
  });

  it('phone numbers are sent in E.164', () => {
    expect(toE164('(212) 555-0142')).toBe('+12125550142');
    expect(toE164('+1 212 555 0142')).toBe('+12125550142');
  });
});

describe('G-83 notifications', () => {
  it('lists newest first, marks all read, unread filter shows the empty state', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<NotificationsPage />);
    expect(await screen.findByText('Payment held for EN-1001')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByText('All notifications marked as read.')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Unread only' }));
    expect(await screen.findByText('No unread notifications')).toBeInTheDocument();
  });
});

describe('G-83 notification panel (bell)', () => {
  it('opens from the bell, tints unread rows, marks all read, closes on Esc', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<NotificationBell panel outlined />);
    const bell = await screen.findByRole('button', { name: /unread notifications/ });
    await user.click(bell);
    const panel = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(within(panel).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(within(panel).getAllByRole('listitem').length).toBeLessThanOrEqual(5);
    await user.click(within(panel).getByRole('button', { name: 'Mark all as read' }));
    expect(await screen.findByText('All notifications marked as read.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument());
    expect(bell).toHaveFocus();
  });

  it('relative times: minutes, hours, yesterday', () => {
    const t = (key: string, v?: { count: number }) => `${key}:${v?.count ?? ''}`;
    const now = Date.parse('2026-11-17T15:00:00Z');
    expect(timeAgo('2026-11-17T14:42:00Z', 'en', t, now)).toBe('minutesAgo:18');
    expect(timeAgo('2026-11-17T13:00:00Z', 'en', t, now)).toBe('hoursAgo:2');
    expect(timeAgo('2026-11-16T12:00:00Z', 'en', t, now)).toBe('yesterday:');
  });
});
