import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { session } from '@/lib/api/session';
import { HUDSON_ADMIN, SUPER_ADMIN } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';
import { ForgotPasswordForm } from './forgot-password-form';
import { ResetPasswordForm } from './reset-password-form';

async function fill(password: string, confirmation: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('New password'), password);
  await user.type(screen.getByLabelText('Confirm password'), confirmation);
  await user.click(screen.getByRole('button', { name: 'Save new password' }));
}

describe('G-02–G-04 / S-02–S-04 password reset (one form for both portals)', () => {
  it('forgot (demo build) links to the reset screen with the email', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordForm initialEmail={HUDSON_ADMIN} />);
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('link', { name: 'Open the demo reset link' })).toHaveAttribute(
      'href',
      `/reset-password?token=demo-reset-token&email=${encodeURIComponent(HUDSON_ADMIN)}`,
    );
  });

  it('validates on the client, then saves and shows G-04 success; the new password works', async () => {
    renderWithProviders(<ResetPasswordForm token="demo-reset-token" email={HUDSON_ADMIN} />);
    await fill('short', 'other');
    expect(await screen.findByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    await userEvent.setup().clear(screen.getByLabelText('New password'));
    await userEvent.setup().clear(screen.getByLabelText('Confirm password'));
    await fill('NewVisits2026', 'NewVisits2026');
    expect(await screen.findByRole('heading', { name: 'Password updated' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect((await session.login(HUDSON_ADMIN, 'NewVisits2026')).kind).toBe('session');
  });

  it('an expired or used link (server 422 on token) offers a new link', async () => {
    renderWithProviders(<ResetPasswordForm token="old-token" email={HUDSON_ADMIN} />);
    await fill('NewVisits2026', 'NewVisits2026');
    expect(await screen.findByRole('heading', { name: 'This reset link has expired' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', `/forgot-password?email=${encodeURIComponent(HUDSON_ADMIN)}`);
  });

  it('S-02–S-04 Super Admin: same forgot → reset → success; the new password still asks for the 2-step code', async () => {
    renderWithProviders(<ForgotPasswordForm initialEmail={SUPER_ADMIN} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('link', { name: 'Open the demo reset link' })).toHaveAttribute(
      'href',
      `/reset-password?token=demo-reset-token&email=${encodeURIComponent(SUPER_ADMIN)}`,
    );
    cleanup();
    renderWithProviders(<ResetPasswordForm token="demo-reset-token" email={SUPER_ADMIN} />);
    await fill('NewVisits2026', 'NewVisits2026');
    expect(await screen.findByRole('heading', { name: 'Password updated' })).toBeInTheDocument();
    expect((await session.login(SUPER_ADMIN, 'NewVisits2026')).kind).toBe('two_factor');
  });

  it('a link without token or email is invalid straight away', () => {
    renderWithProviders(<ResetPasswordForm token={null} email={null} />);
    expect(screen.getByRole('heading', { name: 'This reset link has expired' })).toBeInTheDocument();
  });
});
