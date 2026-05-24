import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';

export type AppMode = 'volunteer' | 'kiosk' | null;

const MODE_KEY = 'vf_app_mode';
const KIOSK_TOKEN_KEY = 'vf_kiosk_token';

interface AppModeStore {
  mode: AppMode;
  kioskToken: string | null;
  hydrated: boolean;
  setMode: (mode: Exclude<AppMode, null>) => Promise<void>;
  setKioskToken: (token: string) => Promise<void>;
  exitKiosk: () => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useAppModeStore = create<AppModeStore>((set) => ({
  mode: null,
  kioskToken: null,
  hydrated: false,

  setMode: async (mode) => {
    await SecureStore.setItemAsync(MODE_KEY, mode);
    set({ mode });
  },

  setKioskToken: async (token) => {
    await SecureStore.setItemAsync(KIOSK_TOKEN_KEY, token);
    set({ kioskToken: token });
  },

  exitKiosk: async () => {
    await SecureStore.deleteItemAsync(MODE_KEY);
    await SecureStore.deleteItemAsync(KIOSK_TOKEN_KEY);
    set({ mode: null, kioskToken: null });
  },

  hydrate: async () => {
    const mode = (await SecureStore.getItemAsync(MODE_KEY)) as AppMode;
    const kioskToken = await SecureStore.getItemAsync(KIOSK_TOKEN_KEY);
    set({ mode: mode ?? null, kioskToken: kioskToken ?? null, hydrated: true });
  },
}));
