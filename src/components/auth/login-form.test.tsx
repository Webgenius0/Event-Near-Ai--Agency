import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { routerMock } from '@/test/setup';
import { DEMO_PASSWORD, FAMILY, HUDSON_ADMIN, SUPER_ADMIN } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';
import { LoginForm } from './login-form';

async function fill(email: string, password: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
  return user;
}

describe('G-01 / S-01 login · S-04 2-step verification', () => {
  it('validates on the client before calling the API', async () => {
    renderWithProviders(<LoginForm />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the 422 field error for a wrong password', async () => {
    renderWithProviders(<LoginForm />);
    await fill(HUDSON_ADMIN, 'not-the-password');
    expect(await screen.findByText('Email or password is incorrect.')).toBeInTheDocument();
  });

  it('agency admin goes to the agency portal', async () => {
    renderWithProviders(<LoginForm />);
    await fill(HUDSON_ADMIN, DEMO_PASSWORD);
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/agency'));
  });

  it('demo login: one click signs the agency admin in (mock builds only)', async () => {
    renderWithProviders(<LoginForm />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Agency admin · Hudson Care Companions' }));
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/agency'));
  });

  it('demo logins list agency admins only (Super Admin is a separate app, ADR-015)', () => {
    renderWithProviders(<LoginForm />);
    expect(screen.queryByRole('button', { name: 'Super Admin · Compeni AI' })).not.toBeInTheDocument();
  });

  it('super admin completes 2-step verification and is turned away from the agency host (G-05)', async () => {
    renderWithProviders(<LoginForm />);
    const user = await fill(SUPER_ADMIN, DEMO_PASSWORD);
    await user.type(await screen.findByLabelText('Verification code'), '246810');
    await user.click(screen.getByRole('button', { name: 'Verify and continue' }));
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/access-restricted'));
  });

  it('family accounts are sent to the app, not into a portal', async () => {
    renderWithProviders(<LoginForm />);
    await fill(FAMILY, DEMO_PASSWORD);
    expect(await screen.findByText(/Families and companions use the Compeni AI app/)).toBeInTheDocument();
    expect(routerMock.replace).not.toHaveBeenCalled();
  });
});
