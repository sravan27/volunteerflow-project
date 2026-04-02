import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PortalUser {
  id: string;   // TEXT UUID from backend
  name: string;
  email: string;
  avatarUrl?: string;
}

export interface OfflineCheckin {
  id: string;
  token: string;
  email: string;
  name: string;
  queuedAt: number;
}

// ── Auth slice ────────────────────────────────────────────────────────────────

interface AuthSlice {
  user: PortalUser | null;
  isHydrated: boolean;
  setUser: (user: PortalUser | null) => void;
  setHydrated: () => void;
}

// ── Offline check-in queue ────────────────────────────────────────────────────

interface QueueSlice {
  queue: OfflineCheckin[];
  enqueue: (item: Omit<OfflineCheckin, 'id' | 'queuedAt'>) => void;
  remove: (id: string) => void;
  clearQueue: () => void;
}

// ── Read announcement IDs (client-side, no backend endpoint) ─────────────────

interface ReadSlice {
  readAnnouncementIds: number[];
  markAnnouncementRead: (id: number) => void;
}

// ── Combined store ────────────────────────────────────────────────────────────

type Store = AuthSlice & QueueSlice & ReadSlice;

export const useStore = create<Store>()(
  persist(
    (set) => ({
      // Auth
      user: null,
      isHydrated: false,
      setUser: (user) => set({ user }),
      setHydrated: () => set({ isHydrated: true }),

      // Offline queue
      queue: [],
      enqueue: (item) =>
        set((s) => ({
          queue: [
            ...s.queue,
            {
              ...item,
              id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
              queuedAt: Date.now(),
            },
          ],
        })),
      remove: (id) =>
        set((s) => ({ queue: s.queue.filter((q) => q.id !== id) })),
      clearQueue: () => set({ queue: [] }),

      // Read announcements (client-side only)
      readAnnouncementIds: [],
      markAnnouncementRead: (id) =>
        set((s) => ({
          readAnnouncementIds: s.readAnnouncementIds.includes(id)
            ? s.readAnnouncementIds
            : [...s.readAnnouncementIds, id],
        })),
    }),
    {
      name: 'vf-pwa-store',
      partialize: (s) => ({
        user: s.user,
        queue: s.queue,
        readAnnouncementIds: s.readAnnouncementIds,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
    },
  ),
);
