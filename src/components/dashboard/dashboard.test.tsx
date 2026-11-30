// TASK-044 — shared dashboard pieces + the Agency Dashboard shell (G-06 / G-08 / G-89 / G-92).
import * as React from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AgencyShell, activeNavEntry } from '@/features/agency/components/agency-shell';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { User } from '@/lib/api/types';
import { HUDSON_ADMIN, signIn } from '@/test/accounts';
import { renderWithProviders } from '@/test/render';
import { routerMock } from '@/test/setup';
import { Pagination, UnderlineTabs, initialsOf, pageList } from '.';

describe('initialsOf', () => {
  it('takes the first letters of the first two words', () => {
    expect(initialsOf('Jordan Rivera')).toBe('JR');
    expect(initialsOf('Hudson Care Companions')).toBe('HC');
    expect(initialsOf('  mei ')).toBe('M');
  });
});

describe('pageList', () => {
  it('keeps first, last and the pages around the current one', () => {
    expect(pageList(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageList(1, 9)).toEqual([1, 2, 3, 'gap', 9]);
    expect(pageList(5, 9)).toEqual([1, 'gap', 4, 5, 6, 'gap', 9]);
    expect(pageList(1, 1)).toEqual([1]);
  });
});

describe('Pagination (G-08 footer)', () => {
  it('shows the range, marks the current page and moves pages', async () => {
    const onPage = vi.fn();
    renderWithProviders(<Pagination page={1} perPage={5} total={18} onPage={onPage} />);
    expect(screen.getByText('Showing 1–5 of 18')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPage).toHaveBeenCalledWith(2);
  });
});

describe('UnderlineTabs (G-08 "All (18)")', () => {
  it('shows counts and moves with the arrow keys', async () => {
    function Harness() {
      const [v, setV] = React.useState('all');
      return <UnderlineTabs label="Companion views" value={v} onChange={setV} items={[{ id: 'all', label: 'All', count: 18 }, { id: 'active', label: 'Active', count: 15 }]} />;
    }
    renderWithProviders(<Harness />);
    const all = screen.getByRole('tab', { name: 'All (18)' });
    expect(all).toHaveAttribute('aria-selected', 'true');
    all.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Active (15)' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('agency nav', () => {
  it('lights up Payments & Refunds on payment pages and Overview only on its exact path', () => {
    // ADR-018: no Payouts page any more (agencies are paid directly).
    expect(activeNavEntry('/agency/payments/7001')?.labelKey).toBe('paymentsRefunds');
    expect(activeNavEntry('/agency')?.labelKey).toBe('overview');
    expect(activeNavEntry('/agency/companions/141')?.labelKey).toBe('companions');
  });
});

describe('AgencyShell', () => {
  it('shows the Figma sidebar, top bar and the page for the signed-in agency admin', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(
      <AgencyShell>
        <p>Page body</p>
      </AgencyShell>,
    );
    expect(await screen.findByText('Page body')).toBeInTheDocument();
    // Two sidebars are mounted (≥ 1280 full, 1024 – 1279 rail); check the full one.
    const navs = screen.getAllByRole('navigation', { name: 'Main navigation' });
    const full = navs[navs.length - 1]!;
    const labels = within(full)
      .getAllByRole('link')
      .map((a) => a.textContent?.trim());
    expect(labels).toEqual(['Overview', 'Bookings', 'Schedule', 'Companions', 'Families', 'Services', expect.stringMatching(/^Messages/), 'Payments & Refunds', 'Reports', 'Agency Settings']);
    expect(within(full).getByRole('link', { name: 'Bookings' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByText('Hudson Care Companions').length).toBeGreaterThan(0);
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent('Bookings');
    expect(screen.getByRole('button', { name: /Account menu/ })).toHaveTextContent('Agency Admin');
  });

  it('searches bookings from the top bar', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(
      <AgencyShell>
        <p>Page body</p>
      </AgencyShell>,
    );
    await screen.findByText('Page body');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'Ana Lopez{Enter}');
    expect(routerMock.push).toHaveBeenCalledWith('/agency/bookings?q=Ana%20Lopez');
  });

  it('switches the language through the profile (PATCH /me) and re-renders', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(
      <AgencyShell>
        <p>Page body</p>
      </AgencyShell>,
    );
    await screen.findByText('Page body');
    const group = screen.getByRole('group', { name: 'Language' });
    expect(within(group).getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(group).getByRole('button', { name: '简中' }));
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    expect(document.cookie).toContain('zh-Hans');
    expect((await apiClient.get<User>('/me')).language).toBe('zh-Hans');
  });

  it('opens the account menu with settings and log out', async () => {
    await signIn(HUDSON_ADMIN);
    renderWithProviders(
      <AgencyShell>
        <p>Page body</p>
      </AgencyShell>,
    );
    await screen.findByText('Page body');
    await userEvent.click(screen.getByRole('button', { name: /Account menu/ }));
    const menu = screen.getByRole('menu', { name: 'Account menu' });
    expect(within(menu).getByRole('menuitem', { name: 'Agency settings' })).toHaveAttribute('href', '/agency/settings');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('PATCH /me mock (meUpdate)', () => {
  it('updates the caller and rejects an unknown language', async () => {
    await signIn(HUDSON_ADMIN);
    const error = await apiClient.patch('/me', { language: 'fr' }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    const user = await apiClient.patch<User>('/me', { language: 'zh-Hans' });
    expect(user.language).toBe('zh-Hans');
  });
});
