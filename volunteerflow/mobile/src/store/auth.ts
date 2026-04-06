import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import type { AuthUser } from '@vf/shared/types/auth';

const TOKEN_KEY = 'vf_token';

interface AuthStore {
  token: string | null;
  user: AuthUser | null;
  role: 'admin' | 'volunteer' | null;
  hydrated: boolean;
  setAuth: (token: string, user: AuthUser) => Promise<void>;
  clearAuth: () => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useAuthStore = create<AuthStore>((set) => ({
  token: null,
  user: null,
  role: null,
  hydrated: false,

  setAuth: async (token, user) => {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    set({
      token,
      user,
      role: user.role === 'admin' || user.role === 'staff' ? 'admin' : 'volunteer',
    });
  },

  clearAuth: async () => {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    set({ token: null, user: null, role: null });
  },

  hydrate: async () => {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    // If a token exists but we don't have user state (app restarted),
    // we set the token only. The root layout will call /auth/me to restore user.
    set({ token: token ?? null, hydrated: true });
  },
}));
