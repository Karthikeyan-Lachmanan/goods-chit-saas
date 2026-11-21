'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api/client';
import { currentHostKind } from '@/services/tenant/host-context';
import type { PublicTenant } from '@/types/api';

/** The tenant served by the current hostname (tenant hosts only). */
export function usePublicTenant() {
  const isTenantHost = typeof window !== 'undefined' && currentHostKind() === 'tenant';
  return useQuery({
    queryKey: ['public-tenant'],
    queryFn: () => api<PublicTenant>('/public/tenant', { auth: false }),
    enabled: isTenantHost,
    staleTime: 5 * 60_000,
  });
}
