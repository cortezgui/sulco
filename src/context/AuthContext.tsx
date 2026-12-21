import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { User } from '../lib/types';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  login: (login: string, password: string) => Promise<User>;
  register: (data: { username: string; displayName: string; email: string; password: string }) => Promise<User>;
  demo: () => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => api<{ user: User | null }>('/auth/me'),
    staleTime: 30_000,
    retry: 1,
  });

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);

  const loginMutation = useMutation({
    mutationFn: (payload: { login: string; password: string }) => api<{ user: User }>('/auth/login', { method: 'POST', body: payload }),
    onSuccess: async (data) => {
      queryClient.setQueryData(['me'], { user: data.user });
      await queryClient.invalidateQueries();
    },
  });

  const registerMutation = useMutation({
    mutationFn: (payload: { username: string; displayName: string; email: string; password: string }) =>
      api<{ user: User }>('/auth/register', { method: 'POST', body: payload }),
    onSuccess: async (data) => {
      queryClient.setQueryData(['me'], { user: data.user });
      await queryClient.invalidateQueries();
    },
  });

  const demoMutation = useMutation({
    mutationFn: () => api<{ user: User }>('/auth/demo', { method: 'POST' }),
    onSuccess: async (data) => {
      queryClient.setQueryData(['me'], { user: data.user });
      await queryClient.invalidateQueries();
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () => api<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    onSuccess: async () => {
      queryClient.setQueryData(['me'], { user: null });
      await queryClient.invalidateQueries();
    },
  });

  const value = useMemo<AuthContextValue>(
    () => ({
      user: meQuery.data?.user ?? null,
      isLoading: meQuery.isLoading,
      login: async (login, password) => (await loginMutation.mutateAsync({ login, password })).user,
      register: async (data) => (await registerMutation.mutateAsync(data)).user,
      demo: async () => (await demoMutation.mutateAsync()).user,
      logout: async () => {
        await logoutMutation.mutateAsync();
      },
      refresh,
    }),
    [meQuery.data, meQuery.isLoading, loginMutation, registerMutation, demoMutation, logoutMutation, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de AuthProvider.');
  return ctx;
}
