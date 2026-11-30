import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { agencyRepository } from '@/lib/api/repositories/agency.repository';
import { HUDSON_ADMIN, LOTUS_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';
import { FamiliesPage } from './families/families-page';

/** ADR-018 walkthrough: families join only through their agency's invitation (Phase 1 mock — no email is sent). */
describe('Invite family (ADR-018)', () => {
  it('validates, sends, confirms and lists the family as "Invitation pending"', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<FamiliesPage />);
    await user.click(await screen.findByRole('button', { name: 'Invite family' }));

    const dialog = await screen.findByRole('dialog', { name: 'Invite a family' });
    expect(within(dialog).getByText(/Demo: no email is sent in Phase 1/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByText("Enter the family member's name.")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("Family member's name"), 'Nora Bennett');
    await user.type(within(dialog).getByLabelText('Email'), 'not-an-email');
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByText(/valid email/i)).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Email'));
    await user.type(within(dialog).getByLabelText('Email'), 'nora.bennett@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));

    expect(await screen.findByText('Invitation sent to Nora Bennett (nora.bennett@example.com)')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Invite a family' })).not.toBeInTheDocument());
    const list = await screen.findByRole('list', { name: 'Family invitations' });
    const row = within(list).getByText('Nora Bennett').closest('li')!;
    expect(within(row).getByText('Invitation pending')).toBeInTheDocument();
    expect(within(row).getByText('nora.bennett@example.com')).toBeInTheDocument();
  });

  it('refuses an email that already belongs to a family (one agency per family)', async () => {
    await signIn(LOTUS_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<FamiliesPage />);
    await user.click(await screen.findByRole('button', { name: 'Invite family' }));
    const dialog = await screen.findByRole('dialog', { name: 'Invite a family' });
    await user.type(within(dialog).getByLabelText("Family member's name"), 'Grace Chen');
    await user.type(within(dialog).getByLabelText('Email'), 'grace.chen@example.com'); // Hudson's family
    await user.click(within(dialog).getByRole('button', { name: 'Send invitation' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('This email already has a pending invitation or a family account.');
  });

  it('shows the seeded invitations with their status and can withdraw a pending one', async () => {
    await signIn(HUDSON_ADMIN);
    const user = userEvent.setup();
    renderWithProviders(<FamiliesPage />);
    await user.click(await screen.findByRole('tab', { name: /Invitations/ }));
    const list = await screen.findByRole('list', { name: 'Family invitations' });
    expect(within(within(list).getByText('Helen Park').closest('li')!).getByText('Invitation pending')).toBeInTheDocument();
    expect(within(within(list).getByText('Sophie Laurent').closest('li')!).getByText('Joined')).toBeInTheDocument();
    expect(within(within(list).getByText('Paul Kessler').closest('li')!).getByText('Expired')).toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: 'Withdraw invitation to helen.park@example.com' }));
    await user.click(await screen.findByRole('button', { name: 'Withdraw invitation' }));
    expect(await screen.findByText('Invitation to helen.park@example.com withdrawn')).toBeInTheDocument();
    await waitFor(() => expect(within(within(list).getByText('Helen Park').closest('li')!).getByText('Withdrawn')).toBeInTheDocument());
  });

  it('keeps invitations agency-scoped (ISO-A)', async () => {
    await signIn(LOTUS_ADMIN);
    const page = await agencyRepository.familyInvitations({ perPage: 100 });
    expect(page.data.map((i) => i.full_name)).toEqual(['Mei Wong']);
    await expect(agencyRepository.revokeFamilyInvitation('761')).rejects.toMatchObject({ code: 'NOT_FOUND' }); // Hudson's
  });
});
