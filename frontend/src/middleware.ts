import { NextResponse, type NextRequest } from 'next/server';
import { themeForPath } from '@/services/tenant/theme-route';

const PLATFORM_HOST = (process.env.NEXT_PUBLIC_PLATFORM_HOST ?? 'app.localhost').toLowerCase();
const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Local development convenience: a bare loopback address (http://localhost:3000)
 * is neither the platform host nor a tenant domain, so the backend would resolve
 * no tenant. Send it to the platform host on the same port instead.
 */
export function middleware(req: NextRequest) {
  const host = req.headers.get('host') ?? '';
  const colon = host.lastIndexOf(':');
  const hasPort = colon > host.lastIndexOf(']');
  const name = (hasPort ? host.slice(0, colon) : host).toLowerCase();
  const port = hasPort ? host.slice(colon + 1) : '';

  if (!LOOPBACK_NAMES.has(name) || name === PLATFORM_HOST) {
    // Lets the root layout render the right theme (festive for business/customer pages) from the first byte.
    const path = req.nextUrl.pathname;
    const headers = new Headers(req.headers);
    headers.set('x-gc-theme', themeForPath(path, name === PLATFORM_HOST));
    return NextResponse.next({ request: { headers } });
  }

  const url = req.nextUrl.clone();
  url.host = port ? `${PLATFORM_HOST}:${port}` : PLATFORM_HOST;
  return NextResponse.redirect(url, 307);
}

export const config = {
  // Pages only: never redirect API calls or static assets.
  matcher: ['/((?!api/|_next/|icon.svg|favicon.ico).*)'],
};
