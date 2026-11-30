import { describe, expect, it } from 'vitest';
import { ROLE_HINT_COOKIE } from '@/config/routes';
import { getQueryClient } from '@/lib/query-client';
import { useSessionStore } from '@/stores/session.store';
import { HUDSON_ADMIN, signIn } from '@/test/accounts';
import { bookingsRepository } from './repositories/bookings.repository';
import { installUnauthenticatedRedirect, session } from './session';

describe('session', () => {
  it('login stores the user, the role hint cookie and never a token', async () => {
    const user = await signIn(HUDSON_ADMIN);
    expect(user.role).toBe('agency_admin');
    expect(useSessionStore.getState().user?.id).toBe(user.id);
    expect(document.cookie).toContain(`${ROLE_HINT_COOKIE}=agency_admin`);
    expect(document.cookie).not.toMatch(/token=/);
  });

  it('logout wipes the query cache, the session store and the role hint; the session is revoked', async () => {
    await signIn(HUDSON_ADMIN);
    getQueryClient().setQueryData(['u', '101', '11', 'bookings'], { cached: true });
    await session.logout();
    expect(getQueryClient().getQueryCache().getAll()).toHaveLength(0);
    expect(useSessionStore.getState().user).toBeNull();
    expect(document.cookie).not.toContain(`${ROLE_HINT_COOKIE}=`);
    await expect(bookingsRepository.list('agency', {})).rejects.toMatchObject({ status: 401 });
  });

  it('any 401 wipes the client session and goes to login with ?next=', async () => {
    const visited: string[] = [];
    const uninstall = installUnauthenticatedRedirect((url) => visited.push(url));
    window.history.pushState({}, '', '/agency/bookings');
    getQueryClient().setQueryData(['me'], { id: 'stale' });
    await expect(bookingsRepository.list('agency', {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(getQueryClient().getQueryCache().getAll()).toHaveLength(0);
    expect(visited).toEqual(['/login?next=%2Fagency%2Fbookings']);
    uninstall();
    window.history.pushState({}, '', '/');
  });
});
