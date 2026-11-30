// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { ROLE_HINT_COOKIE } from './config/routes';
import { middleware } from './middleware';

function run(path: string, role?: string) {
  const request = new NextRequest(new URL(path, 'http://localhost:3000'));
  if (role) request.cookies.set(ROLE_HINT_COOKIE, role);
  const response = middleware(request);
  const location = response.headers.get('location');
  return location ? new URL(location) : null;
}

describe('role guard middleware (G-05)', () => {
  it('/admin/* is not part of this app any more (Super Admin is a separate deployment, ADR-015)', () => {
    expect(run('/admin/bookings', 'agency_admin')).toBeNull(); // → Next.js 404
    expect(run('/admin', 'super_admin')).toBeNull();
  });

  it('super_admin cannot open /agency/*', () => {
    expect(run('/agency/bookings', 'super_admin')?.pathname).toBe('/access-restricted');
    expect(run('/agency', 'super_admin')?.pathname).toBe('/access-restricted');
  });

  it('agency_admin opens its portal', () => {
    expect(run('/agency/bookings', 'agency_admin')).toBeNull();
  });

  it('family / companion sessions are restricted on the agency portal', () => {
    expect(run('/agency/bookings', 'other')?.pathname).toBe('/access-restricted');
  });

  it('no session → login with ?next=', () => {
    const to = run('/agency/bookings?filter=1');
    expect(to?.pathname).toBe('/login');
    expect(to?.searchParams.get('next')).toBe('/agency/bookings?filter=1');
  });

  it('a signed-in web role skips the login page', () => {
    expect(run('/login', 'agency_admin')?.pathname).toBe('/agency');
    // A super_admin belongs on the separate Super Admin host: G-05 Access restricted here.
    expect(run('/login', 'super_admin')?.pathname).toBe('/access-restricted');
    expect(run('/login')).toBeNull();
  });

  it('does not treat look-alike prefixes as a portal', () => {
    expect(run('/agencyx', 'super_admin')).toBeNull();
  });
});
