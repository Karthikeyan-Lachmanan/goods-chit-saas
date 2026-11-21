'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { MemberRow, MemberStats, MemberView, Paginated } from '@/types/api';

function useTenantKey() {
  const { me } = useAuth();
  return me?.tenant?.id ?? 'none';
}

export interface MemberQuery {
  page: number;
  pageSize: number;
  /** 'current' | 'all' | '2027' */
  period: string;
  view: MemberView;
  planId?: string;
  search?: string;
}

/** Self sign-ups arrive while staff watch the list: refresh every 30 s (only while visible). */
export function useMembers(q: MemberQuery) {
  const t = useTenantKey();
  return useQuery({
    queryKey: ['tenant', t, 'members', q],
    queryFn: () => api<Paginated<MemberRow> & { today: string; period: string }>('/members', { query: { ...q } }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useMemberStats(period: string) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'members', 'stats', period], queryFn: () => api<MemberStats>('/members/stats', { query: { period } }), refetchInterval: 30_000 });
}
