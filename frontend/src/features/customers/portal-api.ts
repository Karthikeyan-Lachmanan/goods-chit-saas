'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api/client';
import { useAuth } from '@/services/auth/AuthProvider';
import type { Customer } from '@/types/api';

export type ProfilePatch = Partial<Pick<Customer, 'name' | 'mobileNumber' | 'address' | 'city' | 'state' | 'postalCode'>>;

export function useMyProfile() {
  const { me } = useAuth();
  return useQuery({ queryKey: ['customer', me?.user.id, 'profile'], queryFn: () => api<Customer>('/customer/profile') });
}

export function useUpdateMyProfile() {
  const qc = useQueryClient();
  const { me, reload } = useAuth();
  return useMutation({
    mutationFn: (patch: ProfilePatch) => api<Customer>('/customer/profile', { method: 'PATCH', body: patch }),
    onSuccess: async (c) => {
      qc.setQueryData(['customer', me?.user.id, 'profile'], c);
      await reload().catch(() => undefined);
    },
  });
}
