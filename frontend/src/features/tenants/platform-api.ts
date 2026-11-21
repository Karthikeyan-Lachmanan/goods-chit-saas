'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api/client';
import type { Domain, Paginated, PlatformDashboard, SslStatus, Tenant, TenantDetail, TenantStatus } from '@/types/api';

export interface TenantListQuery {
  page: number;
  pageSize: number;
  status?: TenantStatus;
  search?: string;
}

export interface CreateTenantInput {
  tenantName: string;
  tenantSlug: string;
  contactEmail?: string;
  contactPhone?: string;
  admin: { name: string; email: string; password?: string };
}

export const usePlatformDashboard = () =>
  useQuery({ queryKey: ['platform', 'dashboard'], queryFn: () => api<PlatformDashboard>('/platform/dashboard') });

export const useTenants = (q: TenantListQuery) =>
  useQuery({
    queryKey: ['platform', 'tenants', q],
    queryFn: () => api<Paginated<Tenant>>('/platform/tenants', { query: { ...q } }),
    placeholderData: keepPreviousData,
  });

export const useTenant = (id: string) =>
  useQuery({ queryKey: ['platform', 'tenant', id], queryFn: () => api<TenantDetail>(`/platform/tenants/${id}`) });

function useInvalidatePlatform() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['platform'] });
}

export function useCreateTenant() {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: (input: CreateTenantInput) => api<Tenant & { primaryDomain: string }>('/platform/tenants', { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateTenant(id: string) {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: (input: Partial<Pick<Tenant, 'tenantName' | 'contactEmail' | 'contactPhone'>>) =>
      api<Tenant>(`/platform/tenants/${id}`, { method: 'PATCH', body: input }),
    onSuccess: invalidate,
  });
}

export function useSetTenantStatus(id: string) {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: (input: { status: TenantStatus; reason: string }) => api<Tenant>(`/platform/tenants/${id}/status`, { method: 'PATCH', body: input }),
    onSuccess: invalidate,
  });
}

export function useAddTenantDomain(id: string) {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: (domain: string) => api<Domain>(`/platform/tenants/${id}/domains`, { method: 'POST', body: { domain } }),
    onSuccess: invalidate,
  });
}

export function useVerifyTenantDomain(id: string) {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: (domainId: string) => api<Domain>(`/platform/tenants/${id}/domains/${domainId}/verify`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useUpdateTenantDomain(id: string) {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: (v: { domainId: string; isActive?: boolean; isPrimary?: boolean }) =>
      api<Domain>(`/platform/tenants/${id}/domains/${v.domainId}`, { method: 'PATCH', body: { isActive: v.isActive, isPrimary: v.isPrimary } }),
    onSuccess: invalidate,
  });
}

export function useSetDomainSsl(id: string) {
  const invalidate = useInvalidatePlatform();
  return useMutation({
    mutationFn: (v: { domainId: string; sslStatus: SslStatus }) =>
      api<Domain>(`/platform/tenants/${id}/domains/${v.domainId}/ssl`, { method: 'PATCH', body: { sslStatus: v.sslStatus } }),
    onSuccess: invalidate,
  });
}
