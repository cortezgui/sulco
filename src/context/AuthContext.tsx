import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { User } from '../lib/types';

export interface AuthMe {
  user: User | null;
  demoEnabled: boolean;
  recovery?: boolean;
}

export interface RegisterResult {
  user: User;
  needsEmailConfirmation: boolean;
}

interface AuthContextValue {
  user: User | null;
  demoEnabled: boolean;
  recovery: boolean;
  isLoading: boolean;
  login: (login: string, password: string) => Promise<User>;
  register: (data: { username: string; displayName: string; email: string; password: string }) => Promise<RegisterResult>;
  demo: () => Promise<User>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => api<AuthMe>('/auth/me'),
    staleTime: 30_000,
    retry: 1,
  });

  const demoEnabled = meQuery.data?.demoEnabled ?? false;
  const recovery = meQuery.data?.recovery ?? false;

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);

  const loginMutation = useMutation({
    mutationFn: (payload: { login: string; password: string }) => api<{ user: User }>('/auth/login', { method: 'POST', body: payload }),
    onSuccess: async (data) => {
      queryClient.setQueryData<AuthMe>(['me'], (old) => ({ user: data.user, demoEnabled: old?.demoEnabled ?? false, recovery: false }));
      await queryClient.invalidateQueries();
    },
  });

  const registerMutation = useMutation({
    mutationFn: (payload: { username: string; displayName: string; email: string; password: string }) =>
      api<RegisterResult>('/auth/register', { method: 'POST', body: payload }),
    onSuccess: async (data) => {
      if (!data.needsEmailConfirmation && data.user) {
        queryClient.setQueryData<AuthMe>(['me'], (old) => ({ user: data.user, demoEnabled: old?.demoEnabled ?? false, recovery: false }));
      }
      await queryClient.invalidateQueries();
    },
  });

  const demoMutation = useMutation({
    mutationFn: () => api<{ user: User }>('/auth/demo', { method: 'POST' }),
    onSuccess: async (data) => {
      queryClient.setQueryData<AuthMe>(['me'], (old) => ({ user: data.user, demoEnabled: old?.demoEnabled ?? true, recovery: false }));
      await queryClient.invalidateQueries();
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () => api<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    onSuccess: async () => {
      queryClient.setQueryData<AuthMe>(['me'], (old) => ({ user: null, demoEnabled: old?.demoEnabled ?? false, recovery: false }));
      await queryClient.invalidateQueries();
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: () => api<{ ok: boolean }>('/auth/logout-all', { method: 'POST' }),
    onSuccess: async () => {
      queryClient.setQueryData<AuthMe>(['me'], (old) => ({ user: null, demoEnabled: old?.demoEnabled ?? false, recovery: false }));
      await queryClient.invalidateQueries();
    },
  });

  const value = useMemo<AuthContextValue>(
    () => ({
      user: meQuery.data?.user ?? null,
      demoEnabled,
      recovery,
      isLoading: meQuery.isLoading,
      login: async (login, password) => (await loginMutation.mutateAsync({ login, password })).user,
      register: async (data) => registerMutation.mutateAsync(data),
      demo: async () => (await demoMutation.mutateAsync()).user,
      logout: async () => {
        await logoutMutation.mutateAsync();
      },
      logoutAll: async () => {
        await logoutAllMutation.mutateAsync();
      },
      refresh,
    }),
    [meQuery.data, demoEnabled, recovery, meQuery.isLoading, loginMutation, registerMutation, demoMutation, logoutMutation, logoutAllMutation, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de AuthProvider.');
  return ctx;
}
