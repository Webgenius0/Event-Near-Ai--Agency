import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PortalShell } from '@/components/shell/portal-shell';
import { overrideMockSettingsForTests } from '@/mocks/runtime';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';
import { routerMock } from '@/test/setup';
import { CompanionProfile } from './companions/companion-profile';
import { CompanionsPage } from './companions/companions-page';
import { FamiliesPage } from './families/families-page';
import { FamilyDetails } from './families/family-details';
import { OverviewPage } from './overview/overview-page';

const HARLEM_ADMIN = 'denise.carter@harlemhearth.example';

describe('G-06 / G-07 overview + Stripe banner', () => {
  it('Hudson: loading skeleton, then the G-06 greeting, KPIs, charts, new requests and activity; Stripe enabled shows no banner', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<OverviewPage />);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Loading…');
    expect(await screen.findByRole('heading', { level: 1, name: 'Good morning, Olivia' })).toBeInTheDocument();
    expect(await screen.findByText('Tuesday, November 17, 2026 · All figures are for Hudson Care Companions only')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^New booking requests\s*3\s*Awaiting your confirmation$/ })).toHaveAttribute('href', '/agency/bookings?view=requests');
    expect(screen.getByRole('link', { name: /Total families/ })).toHaveAttribute('href', '/agency/families');
    expect(screen.getByRole('link', { name: 'Invite companion' })).toHaveAttribute('href', '/agency/companions?invite=1');
    expect(screen.getByRole('link', { name: 'View new requests' })).toHaveAttribute('href', '/agency/bookings?view=requests');
    expect(await screen.findByRole('img', { name: 'Bookings per week, last 7 weeks' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Bookings by status this month' })).toBeInTheDocument();
    const requests = screen.getByRole('table', { name: 'New requests' });
    expect(within(requests).getAllByRole('link', { name: /^#EN-\d{4}$/ }).length).toBeGreaterThan(0);
    expect(within(requests).getAllByText('Pending').length).toBeGreaterThan(0);
    expect(await screen.findByRole('heading', { name: 'Recent activity' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '2 documents to review' })).toHaveAttribute('href', '/agency/companions');
    expect(screen.queryByText('Payouts are not set up')).not.toBeInTheDocument();
    expect(screen.queryByText('Stripe is verifying your details')).not.toBeInTheDocument();
  });

  it('Harlem (new agency): G-07 welcome with the set-up steps, no payout banner (ADR-018)', async () => {
    await signIn(HARLEM_ADMIN);
    renderWithProviders(<OverviewPage />);
    expect(await screen.findByRole('heading', { level: 1, name: /^Welcome to Compeni AI, / })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Get started' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Invite your first companions/ })).toHaveAttribute('href', '/agency/companions?invite=1');
    expect(screen.getByRole('link', { name: /Add services and prices/ })).toHaveAttribute('href', '/agency/services/new');
    expect(screen.getByRole('link', { name: /Set service areas & operating hours/ })).toHaveAttribute('href', '/agency/settings');
    expect(screen.queryByText('Payouts are not set up')).not.toBeInTheDocument();
  });

  it('Lotus Bridge in 简中: no platform payout banner (ADR-018, agencies are paid directly)', async () => {
    await signIn(LOTUS_ADMIN);
    renderWithProviders(<OverviewPage />, { locale: 'zh-Hans' });
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Stripe 正在验证您的信息')).not.toBeInTheDocument();
  });

  it('error state with retry', async () => {
    await signIn(HUDSON_ADMIN);
    overrideMockSettingsForTests({ errorRate: 1 });
    renderWithProviders(<OverviewPage />);
    expect(await screen.findByText("We couldn't load this page", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Try again/ }).length).toBeGreaterThan(0);
  });
});

describe('G-08–G-12, G-20 companions', () => {
  it('lists this agency’s companions in tabs with counts; View opens the profile; search narrows the server query', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<CompanionsPage />);
    expect(await screen.findByRole('link', { name: 'View Mei Lin' })).toHaveAttribute('href', '/agency/companions/141');
    expect(screen.getByRole('tab', { name: /^All \(\d+\)$/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /^Pending invitations \(\d+\)$/ })).toBeInTheDocument();
    const luis = screen.getByText('Luis Ortega').closest('tr')!;
    expect(within(luis).getByText('Suspended')).toBeInTheDocument();
    expect(screen.queryByText('Wen Zhao')).not.toBeInTheDocument(); // Lotus Bridge only
    await user.click(screen.getByRole('tab', { name: /^Suspended/ }));
    expect(await screen.findByText('Luis Ortega')).toBeInTheDocument();
    expect(screen.queryByText('Mei Lin')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /^All/ }));
    await user.type(await screen.findByRole('searchbox'), 'zzz-nobody');
    expect(await screen.findByText('No companions match your search')).toBeInTheDocument();
  });

  it('G-20 empty state for a new agency, with the invite action', async () => {
    await signIn(HARLEM_ADMIN);
    renderWithProviders(<CompanionsPage />);
    expect(await screen.findByText('No companions yet')).toBeInTheDocument();
    await userEvent.setup().click(screen.getAllByRole('button', { name: 'Invite companion' })[1]!);
    expect(await screen.findByRole('dialog', { name: 'Invite a companion' })).toBeInTheDocument();
  });

  it('G-09 → G-10: validation, duplicate (409), then "Invitation sent" toast and the pending invitations list', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<CompanionsPage />);
    await user.click(await screen.findByRole('button', { name: 'Invite companion' }));
    const dialog = await screen.findByRole('dialog', { name: 'Invite a companion' });
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByText('Enter a valid email address.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Email'), 'mei.lin@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByText('This email already has a pending invitation or is already one of your companions.')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Email'));
    await user.type(within(dialog).getByLabelText('Email'), 'samira.haddad@example.com');
    await user.type(within(dialog).getByLabelText('First name'), 'Samira');
    await user.type(within(dialog).getByLabelText('Last name'), 'Haddad');
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await screen.findByText('Invitation sent to samira.haddad@example.com')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Invite a companion' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Pending invitations/ })).toHaveAttribute('aria-selected', 'true');
    const row = (await screen.findByText('Samira Haddad')).closest('li')!;
    expect(within(row).getByText('Invited')).toBeInTheDocument();
  });

  it('G-11 / G-12 resend an expired invitation after confirming, and revoke a pending one', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<CompanionsPage />);
    await user.click(await screen.findByRole('tab', { name: /^Pending invitations/ }));
    await user.click(await screen.findByRole('button', { name: 'Resend invitation to marisol.vega@example.com' }));
    const confirm = await screen.findByRole('dialog', { name: /^Resend invitation to / });
    expect(confirm).toHaveTextContent('A new activation link will be emailed to marisol.vega@example.com.');
    await user.click(within(confirm).getByRole('button', { name: 'Resend invitation' }));
    expect(await screen.findByText('Invitation sent again to marisol.vega@example.com.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Withdraw invitation to jordan.ellis@example.com' }));
    const dialog = await screen.findByRole('dialog', { name: 'Withdraw this invitation?' });
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw invitation' }));
    expect(await screen.findByText('Invitation to jordan.ellis@example.com withdrawn.')).toBeInTheDocument();
    const row = screen.getByText('jordan.ellis@example.com').closest('li')!;
    await waitFor(() => expect(within(row).getByText('Withdrawn')).toBeInTheDocument());
  });
});

describe('G-13–G-19 companion profile', () => {
  it('cross-agency id → Not found page (never reveals the record)', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<CompanionProfile companionId="150" />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByText('Wen Zhao')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back to companions' }));
    expect(routerMock.push).toHaveBeenCalledWith('/agency/companions');
  });

  it('G-13 profile, then G-17 suspend (this agency only) and G-16 reactivate', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<CompanionProfile companionId="141" />);
    expect(await screen.findByRole('heading', { level: 1, name: /^Mei Lin/ })).toBeInTheDocument();
    expect(screen.getByText('Afternoon companionship visit')).toBeInTheDocument();
    expect(screen.getByText(/Chinese/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Service eligibility' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Suspend' }));
    const dialog = await screen.findByRole('dialog', { name: 'Suspend Mei Lin?' });
    expect(dialog).toHaveTextContent('Other agencies are not affected');
    await user.type(within(dialog).getByLabelText('Internal note'), 'Waiting for a renewed CPR certificate');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend companion' }));
    expect(await screen.findByText('Mei Lin is suspended with your agency.')).toBeInTheDocument();
    expect(await screen.findByText('Reason: Waiting for a renewed CPR certificate')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reactivate' }));
    const confirm = await screen.findByRole('dialog', { name: 'Reactivate Mei Lin?' });
    await user.click(within(confirm).getByRole('button', { name: 'Reactivate' }));
    expect(await screen.findByText('Mei Lin is active with your agency again.')).toBeInTheDocument();
  });

  it('G-14 / G-15 documents: reject needs a note, then the row shows the reason and no review buttons', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<CompanionProfile companionId="149" />);
    await user.click(await screen.findByRole('tab', { name: /Documents/ }));
    expect(await screen.findByText('Government photo ID')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reject Government photo ID' }));
    const dialog = await screen.findByRole('dialog', { name: 'Government photo ID' });
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await within(dialog).findByText('Tell the companion why — they will see this reason.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Note to companion (required if rejecting)'), 'The photo is blurry. Please upload a clearer scan.');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await screen.findByText(/The photo is blurry\. Please upload a clearer scan\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve Government photo ID' })).not.toBeInTheDocument();
  });

  it('G-13 request a document', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<CompanionProfile companionId="149" />);
    await user.click(await screen.findByRole('tab', { name: /Documents/ }));
    await user.click(await screen.findByRole('button', { name: 'Request a document' }));
    const dialog = await screen.findByRole('dialog', { name: 'Request a document' });
    await user.type(within(dialog).getByLabelText('Document name'), 'TB test result');
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('TB test result requested.')).toBeInTheDocument();
    expect(await screen.findByText('TB test result')).toBeInTheDocument();
  });

  it('G-18 availability in ET: week calendar with own visit (link), available time, and unavailable without details', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<CompanionProfile companionId="141" initialAvailabilityFrom="2026-11-18" />);
    await user.click(await screen.findByRole('tab', { name: 'Availability' }));
    expect(await screen.findByRole('heading', { name: 'This week' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '3:00 PM – 4:30 PM · Your visit' })).toHaveAttribute('href', '/agency/bookings/1006'); // 20:00Z
    expect(screen.getByLabelText('10:00 AM – 12:00 PM · Unavailable')).toBeInTheDocument(); // Lotus Bridge visit
    expect(screen.getByLabelText('10:00 AM – 6:00 PM · Available')).toBeInTheDocument();
    expect(screen.queryByText(/Dentist/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    expect(await screen.findByText('Sun, Nov 22 – Sat, Nov 28')).toBeInTheDocument();
  });

  it('G-19 booking history only shows this agency’s visits', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<CompanionProfile companionId="141" />);
    await user.click(await screen.findByRole('tab', { name: 'Booking history' }));
    expect(await screen.findByText('#EN-1006')).toBeInTheDocument();
    expect(screen.queryByText('#EN-1033')).not.toBeInTheDocument(); // Lotus Bridge booking
  });
});

describe('G-21–G-26 families', () => {
  it('lists only families who booked this agency, with the isolation banner', async () => {
    await signIn(LOTUS_ADMIN);
    renderWithProviders(<FamiliesPage />);
    expect(await screen.findByRole('link', { name: 'View Xiuying Zhang' })).toHaveAttribute('href', '/agency/families/124');
    expect(screen.getByText('Kevin Lau')).toBeInTheDocument();
    expect(screen.queryByText('Grace Chen')).not.toBeInTheDocument(); // Hudson's family (ADR-018: one agency per family)
    expect(screen.queryByText('Robert Feinberg')).not.toBeInTheDocument();
    expect(screen.getByText('Only your agency can see these records')).toBeInTheDocument();
  });

  it('details: profile, recipient information, booking history and communication of this agency only', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<FamilyDetails familyId="121" />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Grace Chen' })).toBeInTheDocument();
    expect(screen.getByText('Wei Chen')).toBeInTheDocument();
    expect(screen.getAllByText(/Parent/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Recipients' }));
    await user.click(await screen.findByRole('button', { name: /Wei Chen/ }));
    expect(await screen.findByRole('heading', { name: 'Visit address' })).toBeInTheDocument();
    expect(screen.getByText('Shared by the family for your bookings')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Booking history' }));
    expect(await screen.findByText('#EN-1001')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Communication' }));
    expect(await screen.findByText(/^#EN-1001/)).toBeInTheDocument();
    expect(screen.getByText(/We're checking companion availability/)).toBeInTheDocument();
  });

  it('a family of another agency → Not found', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(<FamilyDetails familyId="124" />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByText('Xiuying Zhang')).not.toBeInTheDocument();
  });
});

describe('agency shell', () => {
  it('shows the isolation notice and the built screens in the navigation', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(
      <PortalShell role="agency_admin">
        <p>Agency page body</p>
      </PortalShell>,
    );
    expect(await screen.findByText('Agency page body')).toBeInTheDocument();
    expect(screen.getByText('Only your agency can see these records.')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    for (const name of ['Overview', 'Companions', 'Families', 'Bookings']) expect(within(nav).getByRole('link', { name })).toBeInTheDocument();
  });
});
