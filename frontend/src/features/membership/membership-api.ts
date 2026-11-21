'use client';

import { useMutation } from '@tanstack/react-query';
import { api } from '@/services/api/client';
import type { CustomerStatus, InstallmentView, PlanConfig, ScheduleSummary, SubscriptionStatus } from '@/types/api';

/** What a member sees about themselves (no account; member ID + mobile). */
export interface MemberView {
  member: { memberId: string; name: string; mobile: string | null; status: CustomerStatus };
  plan: null | {
    subscriptionNumber: string;
    status: SubscriptionStatus;
    statusReason: string | null;
    applicationDate: string;
    activationDate: string | null;
    startDate: string;
    maturityDate: string;
    planName: string;
    terms: { planName: string; versionNumber: number; config: PlanConfig; maturityDate: string; goodsValue: string | null; bonusAmount: string | null; maturityValue: string | null };
    summary: ScheduleSummary;
    installments: InstallmentView[];
  };
  history: { subscriptionNumber: string; planName: string; status: SubscriptionStatus }[];
  today: string | null;
}

export interface QuickJoinInput {
  name: string;
  mobileNumber: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  planId: string;
  acceptTerms: true;
  idempotencyKey: string;
}

/** Details + plan in one step: the customer is onboarded and gets a member ID. */
export function useQuickJoin() {
  return useMutation({ mutationFn: (v: QuickJoinInput) => api<MemberView>('/public/quick-join', { method: 'POST', body: v, auth: false }) });
}

/** Member ID + mobile number -> the member's chit. */
export function useMemberLookup() {
  return useMutation({ mutationFn: (v: { memberId: string; mobileNumber: string }) => api<MemberView>('/public/member-lookup', { method: 'POST', body: v, auth: false }) });
}

const ID_KEY = 'gc.memberId';
/** Remembers only the member ID on this device (never the mobile number). */
export const rememberedMemberId = {
  get(): string | null {
    try { return window.localStorage.getItem(ID_KEY); } catch { return null; }
  },
  set(id: string) {
    try { window.localStorage.setItem(ID_KEY, id); } catch { /* storage unavailable */ }
  },
  clear() {
    try { window.localStorage.removeItem(ID_KEY); } catch { /* storage unavailable */ }
  },
};
