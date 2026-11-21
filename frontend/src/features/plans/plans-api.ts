'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type {
  Paginated,
  PlanConfig,
  PlanDetail,
  PlanEvaluation,
  PlanListItem,
  PlanStatus,
  PlanTermsText,
  PlanVersionView,
  PublicPlanCard,
  PublicPlanDetail,
  SubscriptionDetail,
  SubscriptionListItem,
  SubscriptionStats,
  SubscriptionStatus,
} from '@/types/api';

function useTenantKey() {
  const { me } = useAuth();
  return me?.tenant?.id ?? 'none';
}

// ---------------------------------------------------------------- staff: plans

export function usePlans(q: { status?: PlanStatus; search?: string } = {}, enabled = true) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'plans', q], queryFn: () => api<PlanListItem[]>('/goods-plans', { query: q }), enabled });
}

export function usePlan(id: string | null) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'plans', 'one', id], queryFn: () => api<PlanDetail>(`/goods-plans/${id}`), enabled: !!id });
}

/** The business's master terms & conditions, reused by every plan. */
export function useMasterTerms(enabled = true) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'plans', 'master-terms'], queryFn: () => api<PlanTermsText>('/goods-plans/master-terms'), enabled });
}

export function useSaveMasterTerms() {
  const invalidate = useInvalidatePlans();
  return useMutation({ mutationFn: (terms: PlanTermsText) => api<PlanTermsText>('/goods-plans/master-terms', { method: 'PUT', body: terms }), onSuccess: invalidate });
}

export function usePreviewSchedule() {
  return useMutation({
    mutationFn: (v: { config: PlanConfig; anchorDate?: string }) => api<PlanEvaluation>('/goods-plans/preview-schedule', { method: 'POST', body: v }),
  });
}

function useInvalidatePlans() {
  const qc = useQueryClient();
  const t = useTenantKey();
  return () => qc.invalidateQueries({ queryKey: ['tenant', t, 'plans'] });
}

export function useCreatePlan() {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: (v: { planName: string; description?: string | null; category?: string | null; config: PlanConfig }) =>
      api<{ id: string; draftVersionId: string; evaluation: PlanEvaluation }>('/goods-plans', { method: 'POST', body: v }),
    onSuccess: invalidate,
  });
}

export function useUpdatePlanBasics(id: string) {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: (v: { planName?: string; description?: string | null; category?: string | null }) => api(`/goods-plans/${id}`, { method: 'PATCH', body: v }),
    onSuccess: invalidate,
  });
}

export function useCreateDraft(id: string) {
  const invalidate = useInvalidatePlans();
  return useMutation({ mutationFn: () => api<PlanVersionView>(`/goods-plans/${id}/versions`, { method: 'POST', body: {} }), onSuccess: invalidate });
}

export function useSaveDraft(id: string) {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: (v: { versionId: string; config: PlanConfig }) => api<PlanVersionView>(`/goods-plans/${id}/versions/${v.versionId}`, { method: 'PUT', body: { config: v.config } }),
    onSuccess: invalidate,
  });
}

export function useDiscardDraft(id: string) {
  const invalidate = useInvalidatePlans();
  return useMutation({ mutationFn: (versionId: string) => api(`/goods-plans/${id}/versions/${versionId}`, { method: 'DELETE' }), onSuccess: invalidate });
}

export function usePublishPlan(id: string) {
  const invalidate = useInvalidatePlans();
  return useMutation({ mutationFn: () => api<{ versionNumber: number }>(`/goods-plans/${id}/publish`, { method: 'POST' }), onSuccess: invalidate });
}

export function useSetPlanStatus(id: string) {
  const invalidate = useInvalidatePlans();
  return useMutation({ mutationFn: (status: Exclude<PlanStatus, 'DRAFT'>) => api(`/goods-plans/${id}/status`, { method: 'PATCH', body: { status } }), onSuccess: invalidate });
}

/** Permanently deletes a plan nobody has joined. */
export function useDeletePlan() {
  const invalidate = useInvalidatePlans();
  return useMutation({ mutationFn: (id: string) => api<{ deleted: true }>(`/goods-plans/${id}`, { method: 'DELETE' }), onSuccess: invalidate });
}

/** Status change for any plan (list rows). */
export function useChangePlanStatus() {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: (v: { id: string; status: Exclude<PlanStatus, 'DRAFT'> }) => api(`/goods-plans/${v.id}/status`, { method: 'PATCH', body: { status: v.status } }),
    onSuccess: invalidate,
  });
}

// ---------------------------------------------------------------- staff: subscriptions

export interface SubscriptionQuery {
  page: number;
  pageSize: number;
  status?: SubscriptionStatus;
  planId?: string;
  customerId?: string;
  search?: string;
  dateField?: 'APPLICATION' | 'START';
  from?: string;
  to?: string;
  month?: number;
  year?: number;
}

export function useSubscriptions(q: SubscriptionQuery, enabled = true) {
  const t = useTenantKey();
  return useQuery({
    queryKey: ['tenant', t, 'subscriptions', q],
    queryFn: () => api<Paginated<SubscriptionListItem> & { today: string }>('/subscriptions', { query: { ...q } }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useSubscriptionStats(enabled = true, live = false) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'subscriptions', 'stats'], queryFn: () => api<SubscriptionStats>('/subscriptions/stats'), enabled, refetchInterval: live ? 30_000 : false });
}

export function useSubscription(id: string | null) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'subscriptions', 'one', id], queryFn: () => api<SubscriptionDetail>(`/subscriptions/${id}`), enabled: !!id });
}

export function useSubscriptionAction() {
  const qc = useQueryClient();
  const t = useTenantKey();
  return useMutation({
    mutationFn: (v: { id: string; action: 'approve' } | { id: string; action: 'reject' | 'cancel' | 'undeliver' | 'close-early' | 'reopen'; reason: string } | { id: string; action: 'deliver'; note?: string }) =>
      api<SubscriptionDetail>(`/subscriptions/${v.id}/${v.action}`, {
        method: 'POST',
        body: v.action === 'approve' ? undefined : v.action === 'deliver' ? { note: v.note || undefined } : { reason: v.reason },
      }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['tenant', t, 'subscriptions'] }), qc.invalidateQueries({ queryKey: ['tenant', t, 'plans'] }), qc.invalidateQueries({ queryKey: ['tenant', t, 'members'] })]),
  });
}

export function useCreateSubscription() {
  const qc = useQueryClient();
  const t = useTenantKey();
  return useMutation({
    mutationFn: (v: { customerId: string; planId: string; startDate?: string; idempotencyKey: string }) =>
      api<SubscriptionDetail>('/subscriptions', { method: 'POST', body: v }),
    // Not awaited: a bulk "add members" loop shouldn't wait for refetches between customers.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tenant', t, 'subscriptions'] });
      void qc.invalidateQueries({ queryKey: ['tenant', t, 'customers'] }); // "Chit plans" column
      void qc.invalidateQueries({ queryKey: ['tenant', t, 'members'] });
      void qc.invalidateQueries({ queryKey: ['tenant', t, 'plans'] }); // member counts
    },
  });
}

export function useCustomerSubscriptionHistory(customerId: string | null, enabled = true) {
  const t = useTenantKey();
  return useQuery({
    queryKey: ['tenant', t, 'subscriptions', 'customer', customerId],
    queryFn: () => api<Paginated<SubscriptionListItem>>(`/customers/${customerId}/subscriptions`),
    enabled: !!customerId && enabled,
  });
}

// ---------------------------------------------------------------- public + customer

export function usePublicPlans(enabled = true) {
  return useQuery({ queryKey: ['public-plans'], queryFn: () => api<PublicPlanCard[]>('/public/tenant/goods-plans', { auth: false }), enabled, staleTime: 60_000 });
}

export function usePublicPlan(id: string | null) {
  return useQuery({ queryKey: ['public-plans', id], queryFn: () => api<PublicPlanDetail>(`/public/tenant/goods-plans/${id}`, { auth: false }), enabled: !!id, staleTime: 60_000 });
}

export function useMySubscriptions(enabled = true) {
  const { me } = useAuth();
  return useQuery({
    queryKey: ['customer', me?.user.id, 'subscriptions'],
    queryFn: () => api<Paginated<SubscriptionListItem>>('/customer/subscriptions'),
    enabled: enabled && me?.scope === 'customer',
  });
}

export function useMySubscription(id: string | null) {
  const { me } = useAuth();
  return useQuery({ queryKey: ['customer', me?.user.id, 'subscriptions', id], queryFn: () => api<SubscriptionDetail>(`/customer/subscriptions/${id}`), enabled: !!id });
}

export function useApplyForPlan() {
  const qc = useQueryClient();
  const { me } = useAuth();
  return useMutation({
    mutationFn: (v: { planId: string; acceptTerms: boolean; idempotencyKey: string }) => api<SubscriptionDetail>('/customer/subscriptions', { method: 'POST', body: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['customer', me?.user.id, 'subscriptions'] }),
  });
}

export function useWithdrawApplication() {
  const qc = useQueryClient();
  const { me } = useAuth();
  return useMutation({
    mutationFn: (id: string) => api<SubscriptionDetail>(`/customer/subscriptions/${id}/withdraw`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['customer', me?.user.id, 'subscriptions'] }),
  });
}
