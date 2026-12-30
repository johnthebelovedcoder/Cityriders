import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { AREA_HOME, hostToArea, portalUrl, roleToArea } from '@/lib/portal-hosts';

const PUBLIC_PATHS = ['/login', '/track', '/accept-invite'];
// Pages that may be opened on the main domain itself (everything else lives on a portal address).
const MAIN_DOMAIN_PATHS = ['/track', '/forgot-password', '/reset-password'];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const area = hostToArea(request.headers.get('host') ?? '');

  if (area === 'main') {
    if (pathname === '/' || MAIN_DOMAIN_PATHS.some((p) => pathname.startsWith(p))) return NextResponse.next();
    // Old customer invite links keep working: hand them to the customer address.
    if (pathname.startsWith('/accept-invite')) {
      return NextResponse.redirect(portalUrl('customer', `${pathname}${request.nextUrl.search}`));
    }
    return NextResponse.redirect(new URL('/', request.url));
  }

  if (area) {
    // On a portal address, a signed-in user of another type is sent to their own address.
    const role = request.cookies.get('cr_role')?.value;
    if (request.cookies.get('cr_session')?.value && role && roleToArea(role) !== area) {
      const own = roleToArea(role);
      return NextResponse.redirect(portalUrl(own, AREA_HOME[own]));
    }
  }

  // Allow public paths and static assets
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p)) || pathname.startsWith('/_next') || pathname === '/') {
    return NextResponse.next();
  }

  const session = request.cookies.get('cr_session')?.value;
  const role = request.cookies.get('cr_role')?.value;

  // Not authenticated → redirect to login
  if (!session) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(url);
  }

  if (role === 'RIDER' && !pathname.startsWith('/deliveries')) {
    return NextResponse.redirect(new URL('/deliveries', request.url));
  }

  if (role === 'CUSTOMER' && !pathname.startsWith('/portal')) {
    return NextResponse.redirect(new URL('/portal', request.url));
  }

  if (role && role !== 'RIDER' && pathname.startsWith('/deliveries')) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  if (role && role !== 'CUSTOMER' && pathname.startsWith('/portal')) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api).*)'],
};
