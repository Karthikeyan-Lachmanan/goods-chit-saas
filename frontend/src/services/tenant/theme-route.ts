import type { ThemeMode } from '@/theme/theme';

/** Platform-only screens (super admin, platform landing and its sign-in pages) keep the dark theme. */
const PLATFORM_ONLY = ['/', '/login', '/forgot-password', '/reset-password'];

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/**
 * Business-facing pages (the business console and every customer page: join, my chit,
 * plans, portal, registration) use the bright festive theme. Shared by the middleware
 * (first paint) and the client (navigation), so both always agree.
 */
export function themeForPath(path: string, onPlatformHost: boolean): ThemeMode {
  if (under(path, '/admin')) return 'dark';
  if (onPlatformHost && PLATFORM_ONLY.includes(path)) return 'dark';
  return 'festive';
}
