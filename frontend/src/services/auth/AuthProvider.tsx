'use client';

import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AccountType, Me } from '@/types/api';
import { api, refreshSession, tokenStore } from '../api/client';
import { centralTenant } from '../tenant/host-context';

type Status = 'loading' | 'anonymous' | 'authenticated';

interface AuthContextValue {
  status: Status;
  me: Me | null;
  login: (email: string, password: string, opts?: { workspaceSlug?: string | null; accountType?: AccountType }) => Promise<Me>;
  /** Signs in with an access token the API already issued (registration / email verification). */
  adoptSession: (accessToken: string) => Promise<Me>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
  can: (...permissions: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const queryClient = useQueryClient();

  const loadMe = useCallback(async () => {
    const profile = await api<Me>('/auth/me');
    setMe(profile);
    setStatus('authenticated');
    return profile;
  }, []);

  // Restore a session from the refresh cookie on first load.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await refreshSession();
      if (cancelled) return;
      if (!ok) {
        setStatus('anonymous');
        return;
      }
      try {
        await loadMe();
      } catch {
        if (!cancelled) setStatus('anonymous');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadMe]);

  // Session lost (refresh failed): drop to anonymous everywhere.
  useEffect(
    () =>
      tokenStore.subscribe((t) => {
        if (!t) {
          setMe(null);
          setStatus('anonymous');
        }
      }),
    [],
  );

  const adoptSession = useCallback(
    async (accessToken: string) => {
      tokenStore.set(accessToken);
      queryClient.clear();
      return loadMe();
    },
    [loadMe, queryClient],
  );

  const login = useCallback(
    async (email: string, password: string, opts: { workspaceSlug?: string | null; accountType?: AccountType } = {}) => {
      if (opts.workspaceSlug !== undefined) centralTenant.set(opts.workspaceSlug);
      const res = await api<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: { email, password, accountType: opts.accountType ?? 'staff' },
        auth: false,
      });
      return adoptSession(res.accessToken);
    },
    [adoptSession],
  );

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST', headers: { 'X-CSRF-Protection': '1' } });
    } finally {
      tokenStore.set(null);
      queryClient.clear();
    }
  }, [queryClient]);

  const can = useCallback((...permissions: string[]) => !!me && permissions.every((p) => me.permissions.includes(p)), [me]);

  const value = useMemo(
    () => ({ status, me, login, adoptSession, logout, can, reload: async () => void (await loadMe()) }),
    [status, me, login, adoptSession, logout, can, loadMe],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
