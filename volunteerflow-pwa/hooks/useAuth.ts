'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, saveAuth, clearAuth, ApiError } from '@/lib/api';
import { useStore, PortalUser } from '@/store';
import { useRouter } from 'next/navigation';

interface LoginPayload {
  email: string;
  password: string;
}

// Backend returns { success: true, data: { token, user: { id, email, fullName } } }
// After api.ts auto-unwraps, we receive: { token, user: { id, email, fullName } }
interface LoginResponse {
  token: string;
  user: {
    id: string;
    email: string;
    fullName: string;
  };
}

export function useLogin() {
  const setUser = useStore((s) => s.setUser);
  const router = useRouter();

  return useMutation<LoginResponse, ApiError, LoginPayload>({
    mutationFn: (data) => api.post<LoginResponse>('/portal/login', data),
    onSuccess: (res) => {
      const user: PortalUser = {
        id: res.user.id,
        name: res.user.fullName,
        email: res.user.email,
      };
      saveAuth(res.token, user as unknown as Record<string, unknown>);
      setUser(user);
      router.replace('/dashboard');
    },
  });
}

export function useLogout() {
  const setUser = useStore((s) => s.setUser);
  const qc = useQueryClient();
  const router = useRouter();

  return () => {
    clearAuth();
    setUser(null);
    qc.clear();
    router.replace('/login');
  };
}
