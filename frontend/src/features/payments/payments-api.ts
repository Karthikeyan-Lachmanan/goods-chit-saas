'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { CollectableMember, Paginated, Payment, PaymentMode, PaymentStatus, PaymentSummary } from '@/types/api';

function useTenantKey() {
  const { me } = useAuth();
  return me?.tenant?.id ?? 'none';
}

export interface PaymentQuery {
  page: number;
  pageSize: number;
  status?: PaymentStatus;
  mode?: PaymentMode;
  planId?: string;
  subscriptionId?: string;
  search?: string;
  from?: string;
  to?: string;
}

export function usePayments(q: PaymentQuery, enabled = true) {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'payments', q], queryFn: () => api<Paginated<Payment>>('/payments', { query: { ...q } }), placeholderData: keepPreviousData, enabled });
}

export function usePaymentSummary() {
  const t = useTenantKey();
  return useQuery({ queryKey: ['tenant', t, 'payments', 'summary'], queryFn: () => api<PaymentSummary>('/payments/summary') });
}

/** Members on a running plan with their next payable EMI (record-payment search). */
export function useCollectable(search: string, enabled = true, subscriptionId?: string) {
  const t = useTenantKey();
  return useQuery({
    queryKey: ['tenant', t, 'payments', 'collectable', search, subscriptionId ?? null],
    queryFn: async () => {
      const r = await api<{ today: string; items: CollectableMember[] }>('/payments/collectable', { query: { search: search || undefined, subscriptionId } });
      // Tolerate an older backend that only sends `next`.
      return { ...r, items: r.items.map((m) => ({ ...m, payable: m.payable ?? (m.next ? [m.next] : []), upcoming: m.upcoming ?? null })) };
    },
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** A payment changes EMIs, subscription progress and member lists: refresh them all. */
function useInvalidateMoney() {
  const qc = useQueryClient();
  const t = useTenantKey();
  return () => {
    void qc.invalidateQueries({ queryKey: ['tenant', t, 'payments'] });
    void qc.invalidateQueries({ queryKey: ['tenant', t, 'subscriptions'] });
    void qc.invalidateQueries({ queryKey: ['tenant', t, 'customers'] });
    void qc.invalidateQueries({ queryKey: ['tenant', t, 'plans'] });
    void qc.invalidateQueries({ queryKey: ['tenant', t, 'members'] });
  };
}

export interface RecordPaymentInput {
  subscriptionId: string;
  /** Oldest first; the first N unpaid EMIs, due by the end of next month. */
  installmentIds: string[];
  mode: PaymentMode;
  paidOn: string;
  reference?: string;
  notes?: string;
  idempotencyKey: string;
}

export function useRecordPayment() {
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: (v: RecordPaymentInput) => api<Payment & { payments: Payment[]; totalAmount: string }>('/payments', { method: 'POST', body: v }), onSuccess: invalidate });
}

export function usePaymentAction() {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: (v: { id: string; action: 'verify' | 'reject' | 'reverse'; reason?: string }) =>
      api<Payment>(`/payments/${v.id}/${v.action}`, { method: 'POST', body: v.reason ? { reason: v.reason } : {} }),
    onSuccess: invalidate,
  });
}
