'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { Branding, Domain, MembershipStatus, Permission, Role, StaffMember, TenantSettings, Customer, CustomerDetail, CustomerStats, CustomerStatus, Paginated } from '@/types/api';

/** Queries are keyed by tenant so switching workspaces never shows stale data. */
function useTenantKey() {
  const { me } = useAuth();
  return me?.tenant?.id ?? 'none';
}

function useInvalidate(...keys: string[]) {
  const qc = useQueryClient();
  const t = useTenantKey();
  return () => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: ['tenant', t, k] })));
}

// ---------------------------------------------------------------- settings

export function useSettings(enabled = true) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'settings'], queryFn: () => api<TenantSettings>('/tenant/settings'), enabled });
}

export type SettingsPatch = Partial<Omit<TenantSettings, 'updatedAt' | 'branding' | 'logoUrl' | 'paymentQrUrl'>> & { branding?: Branding };

/** After a logo change: refresh settings, the signed-in user (console sidebar) and public branding. */
function useLogoChanged() {
  const qc = useQueryClient();
  const invalidate = useInvalidate('settings');
  const { reload } = useAuth();
  return () => Promise.all([invalidate(), reload(), qc.invalidateQueries({ queryKey: ['public-branding'] })]);
}

export function useUploadLogo() {
  const changed = useLogoChanged();
  return useMutation({
    mutationFn: (data: string) => api<{ logoUrl: string | null }>('/tenant/settings/logo', { method: 'PUT', body: { data } }),
    onSuccess: changed,
  });
}

export function useRemoveLogo() {
  const changed = useLogoChanged();
  return useMutation({
    mutationFn: () => api<{ logoUrl: null }>('/tenant/settings/logo', { method: 'DELETE' }),
    onSuccess: changed,
  });
}

/** Payment QR shown to customers: refresh settings and public branding. */
function usePaymentQrChanged() {
  const qc = useQueryClient();
  const invalidate = useInvalidate('settings');
  return () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ['public-branding'] })]);
}

export function useUploadPaymentQr() {
  const changed = usePaymentQrChanged();
  return useMutation({
    mutationFn: (data: string) => api<{ paymentQrUrl: string | null }>('/tenant/settings/payment-qr', { method: 'PUT', body: { data } }),
    onSuccess: changed,
  });
}

export function useRemovePaymentQr() {
  const changed = usePaymentQrChanged();
  return useMutation({
    mutationFn: () => api<{ paymentQrUrl: null }>('/tenant/settings/payment-qr', { method: 'DELETE' }),
    onSuccess: changed,
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  const invalidate = useInvalidate('settings');
  return useMutation({
    mutationFn: (patch: SettingsPatch) => api<TenantSettings>('/tenant/settings', { method: 'PATCH', body: patch }),
    onSuccess: () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ['public-branding'] })]),
  });
}

// ---------------------------------------------------------------- domains

export function useDomains(enabled = true) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'domains'], queryFn: () => api<Domain[]>('/tenant/domains'), enabled });
}

// Domains are read-only for tenants; the Super Admin manages them.

// ---------------------------------------------------------------- staff & roles

export function usePermissions(enabled = true) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'permissions'], queryFn: () => api<Permission[]>('/tenant/permissions'), enabled, staleTime: 10 * 60_000 });
}

export function useRoles(enabled = true) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'roles'], queryFn: () => api<Role[]>('/tenant/roles'), enabled });
}

export function useStaff(enabled = true) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'staff'], queryFn: () => api<StaffMember[]>('/tenant/staff'), enabled });
}

export function useCreateRole() {
  const invalidate = useInvalidate('roles');
  return useMutation({
    mutationFn: (v: { roleName: string; description?: string; permissions: string[] }) => api<Role>('/tenant/roles', { method: 'POST', body: v }),
    onSuccess: invalidate,
  });
}

export function useSetRolePermissions() {
  const invalidate = useInvalidate('roles', 'staff');
  const { reload } = useAuth();
  return useMutation({
    mutationFn: (v: { id: string; permissions: string[] }) => api<Role>(`/tenant/roles/${v.id}/permissions`, { method: 'PUT', body: { permissions: v.permissions } }),
    // The current user's own permissions may have changed.
    onSuccess: async () => {
      await invalidate();
      await reload().catch(() => undefined);
    },
  });
}

export function useAddStaff() {
  const invalidate = useInvalidate('staff', 'roles');
  return useMutation({
    mutationFn: (v: { name: string; email: string; password?: string; roleId: string }) => api<StaffMember>('/tenant/staff', { method: 'POST', body: v }),
    onSuccess: invalidate,
  });
}

export function useUpdateStaff() {
  const invalidate = useInvalidate('staff', 'roles');
  return useMutation({
    mutationFn: (v: { id: string; roleId?: string; status?: MembershipStatus }) =>
      api<StaffMember>(`/tenant/staff/${v.id}`, { method: 'PATCH', body: { roleId: v.roleId, status: v.status } }),
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------- customers

export interface CustomerListQuery {
  page: number;
  pageSize: number;
  status?: CustomerStatus;
  search?: string;
  /** Registration date filters. */
  from?: string;
  to?: string;
  month?: number;
  year?: number;
}

/** Self sign-ups arrive while staff watch the list: poll it (only while the tab is visible). */
const LIVE_MS = 30_000;

export function useCustomers(q: CustomerListQuery, enabled = true, live = false) {
  const t = useTenantKey();
  return useQuery({
    queryKey: ['tenant', t, 'customers', q],
    queryFn: () => api<Paginated<Customer>>('/customers', { query: { ...q } }),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval: live ? LIVE_MS : false,
  });
}

export function useCustomerStats(enabled = true, live = false) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'customers', 'stats'], queryFn: () => api<CustomerStats>('/customers/stats'), enabled, refetchInterval: live ? LIVE_MS : false });
}

export function useCustomer(id: string | null) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'customers', 'one', id], queryFn: () => api<CustomerDetail>(`/customers/${id}`), enabled: !!id });
}

export type CustomerInput = Pick<Customer, 'name' | 'email'> & Partial<Pick<Customer, 'mobileNumber' | 'address' | 'city' | 'state' | 'postalCode'>>;

export function useCreateCustomer() {
  const invalidate = useInvalidate('customers', 'members');
  return useMutation({ mutationFn: (v: CustomerInput) => api<Customer>('/customers', { method: 'POST', body: v }), onSuccess: invalidate });
}

export function useUpdateCustomer() {
  const invalidate = useInvalidate('customers', 'members');
  return useMutation({
    mutationFn: ({ id, ...v }: Partial<CustomerInput> & { id: string }) => api<Customer>(`/customers/${id}`, { method: 'PATCH', body: v }),
    onSuccess: invalidate,
  });
}

export function useCustomerDecision() {
  const invalidate = useInvalidate('customers', 'members');
  return useMutation({
    mutationFn: (v: { id: string; action: 'approve' } | { id: string; action: 'reject'; reason: string } | { id: string; action: 'suspend' | 'reactivate'; reason: string }) => {
      if (v.action === 'approve') return api<Customer>(`/customers/${v.id}/approve`, { method: 'POST' });
      if (v.action === 'reject') return api<Customer>(`/customers/${v.id}/reject`, { method: 'POST', body: { reason: v.reason } });
      return api<Customer>(`/customers/${v.id}/status`, { method: 'PATCH', body: { status: v.action === 'suspend' ? 'SUSPENDED' : 'ACTIVE', reason: v.reason } });
    },
    onSuccess: invalidate,
  });
}
