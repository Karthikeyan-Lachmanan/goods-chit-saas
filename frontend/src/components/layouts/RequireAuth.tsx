'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useAuth } from '@/services/auth/AuthProvider';
import type { AuthScope } from '@/types/api';
import { Splash } from './Splash';

export const homeFor = (scope: AuthScope) => (scope === 'platform' ? '/admin' : scope === 'customer' ? '/portal' : '/console');
const loginFor = (scope: AuthScope) => (scope === 'customer' ? '/portal/login' : '/login');

/**
 * Client-side route guard for UX only. Every API call is authorised by the
 * backend; the frontend is not a security boundary.
 */
export function RequireAuth({ scope, children }: { scope: AuthScope; children: ReactNode }) {
  const { status, me } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'anonymous') router.replace(`${loginFor(scope)}?next=${encodeURIComponent(pathname)}`);
    else if (status === 'authenticated' && me && me.scope !== scope) router.replace(homeFor(me.scope));
  }, [status, me, scope, router, pathname]);

  if (status !== 'authenticated' || !me || me.scope !== scope) return <Splash />;
  return <>{children}</>;
}
