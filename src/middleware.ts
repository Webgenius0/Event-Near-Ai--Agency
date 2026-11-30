import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { ROLE_HINT_COOKIE, homePathForRole, isWebRole, requiredRoleForPath, routes } from './config/routes';

/**
 * Role guard (spine §5.2, ADR-005). UX only: the API answers 403 for a wrong role regardless.
 * - No session on /agency/* or /admin/* → /login?next=…
 * - Wrong role (agency_admin on /admin/*, super_admin on /agency/*, any app role) → G-05 Access restricted.
 * - Signed-in web role on /login → its home.
 */
export function middleware(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const hint = request.cookies.get(ROLE_HINT_COOKIE)?.value ?? null;
  const required = requiredRoleForPath(pathname);

  if (required) {
    if (!hint) {
      const url = new URL(routes.login, request.url);
      url.searchParams.set('next', `${pathname}${search}`);
      return NextResponse.redirect(url);
    }
    if (hint !== required) {
      const url = new URL(routes.accessRestricted, request.url);
      url.searchParams.set('from', pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if ((pathname === routes.login || pathname === '/') && isWebRole(hint)) {
    return NextResponse.redirect(new URL(homePathForRole(hint), request.url));
  }
  if (pathname === '/') return NextResponse.redirect(new URL(routes.login, request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|mockServiceWorker.js|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
