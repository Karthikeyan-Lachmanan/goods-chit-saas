/**
 * Which kind of host the app is running on. The *backend* is authoritative for
 * tenant resolution; this only decides which experience to render.
 */
export const PLATFORM_HOST = (process.env.NEXT_PUBLIC_PLATFORM_HOST ?? 'app.localhost').toLowerCase();
export const PLATFORM_NAME = process.env.NEXT_PUBLIC_PLATFORM_NAME ?? 'GoodsChit';

export type HostKind = 'platform' | 'tenant';

export function currentHostKind(): HostKind {
  if (typeof window === 'undefined') return 'platform';
  return window.location.hostname.toLowerCase() === PLATFORM_HOST ? 'platform' : 'tenant';
}

const SLUG_KEY = 'gc.centralTenantSlug';

/**
 * Central hosted portal: on the platform host a staff member may choose a
 * workspace by slug. The backend still validates membership for every request.
 */
export const centralTenant = {
  get(): string | null {
    if (typeof window === 'undefined' || currentHostKind() !== 'platform') return null;
    try {
      return window.sessionStorage.getItem(SLUG_KEY);
    } catch {
      return null;
    }
  },
  set(slug: string | null) {
    try {
      if (slug) window.sessionStorage.setItem(SLUG_KEY, slug);
      else window.sessionStorage.removeItem(SLUG_KEY);
    } catch {
      /* storage unavailable: central workspace selection lasts for this page only */
    }
  },
};
