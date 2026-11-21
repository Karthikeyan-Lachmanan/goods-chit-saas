'use client';

import { useI18n } from '@/i18n';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSetBrandColor } from '@/app/providers';
import { api } from '@/services/api/client';
import { centralTenant, currentHostKind } from '@/services/tenant/host-context';
import type { AccountType, PublicBranding, RegistrationResponse, SessionPayload } from '@/types/api';

/**
 * The business served on this page: from the hostname (tenant domain), or the
 * workspace chosen on the central portal. `null` slug on the platform host
 * without a workspace means there is no business context.
 */
export function useBusinessContext() {
  const [ctx, setCtx] = useState<{ ready: boolean; hasBusiness: boolean; slug: string | null; host: 'platform' | 'tenant' }>({
    ready: false,
    hasBusiness: false,
    slug: null,
    host: 'platform',
  });
  useEffect(() => {
    const host = currentHostKind();
    const slug = centralTenant.get();
    setCtx({ ready: true, host, slug, hasBusiness: host === 'tenant' || !!slug });
  }, []);
  return ctx;
}

export function usePublicBranding(enabled = true) {
  const biz = useBusinessContext();
  return useQuery({
    queryKey: ['public-branding', biz.host, biz.slug],
    queryFn: () => api<PublicBranding>('/public/tenant/branding', { auth: false }),
    enabled: enabled && biz.ready && biz.hasBusiness,
    staleTime: 5 * 60_000,
  });
}

/** Applies the business brand colour while a public/customer page is mounted. */
export function useApplyBranding(branding: PublicBranding | undefined) {
  const setBrand = useSetBrandColor();
  const { suggestLocale } = useI18n();
  const color = branding?.primaryColor ?? null;
  const lang = branding?.defaultLocale;
  useEffect(() => {
    setBrand(color);
    return () => setBrand(null);
  }, [color, setBrand]);
  // The business's language is the first language customers see, unless they already chose one.
  useEffect(() => {
    if (lang) suggestLocale(lang);
  }, [lang, suggestLocale]);
}

export interface RegisterInput {
  name: string;
  email: string;
  mobileNumber: string;
  password: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
}

export const useRegister = () =>
  useMutation({ mutationFn: (v: RegisterInput) => api<RegistrationResponse>('/auth/register', { method: 'POST', body: v, auth: false }) });

export const useSendOtp = () =>
  useMutation({
    mutationFn: (email: string) =>
      api<{ message: string; cooldownSeconds: number; expiresInSeconds: number }>('/auth/send-email-otp', { method: 'POST', body: { email }, auth: false }),
  });

export const useVerifyOtp = () =>
  useMutation({
    mutationFn: (v: { email: string; otp: string }) =>
      api<{ verified: true; status: string; session?: SessionPayload }>('/auth/verify-email-otp', { method: 'POST', body: v, auth: false }),
  });

export const useForgotPassword = () =>
  useMutation({
    mutationFn: (v: { email: string; accountType: AccountType }) => api<{ message: string }>('/auth/forgot-password', { method: 'POST', body: v, auth: false }),
  });

export const useResetPassword = () =>
  useMutation({
    mutationFn: (v: { token: string; password: string; accountType: AccountType }) =>
      api<{ message: string }>('/auth/reset-password', { method: 'POST', body: v, auth: false }),
  });
