'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useEffect, useRef } from 'react';
import { useStore } from '@/store';
import { getStoredUser } from '@/lib/api';
import { useFlushOfflineQueue } from '@/hooks/useCheckin';
import type { PortalUser } from '@/store';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60,
        retry: (count, err) => {
          // Don't retry 401/403/404
          if (
            err instanceof Error &&
            'status' in err &&
            typeof (err as { status?: number }).status === 'number' &&
            [401, 403, 404].includes((err as { status: number }).status)
          )
            return false;
          return count < 2;
        },
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;
function getQueryClient() {
  if (typeof window === 'undefined') return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}

// Hydrate auth from localStorage on first render
function AuthHydrator() {
  const setUser = useStore((s) => s.setUser);
  const setHydrated = useStore((s) => s.setHydrated);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const raw = getStoredUser();
    if (raw) setUser(raw as unknown as PortalUser);
    setHydrated();
  }, [setUser, setHydrated]);

  return null;
}

// Flush offline check-in queue when back online
function OfflineQueueFlusher() {
  const flush = useFlushOfflineQueue();
  useEffect(() => {
    const handler = () => flush();
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }, [flush]);
  return null;
}

// Register service worker
function ServiceWorkerRegistrar() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .catch((err) => console.error('[SW] registration failed', err));
    }
  }, []);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const qc = getQueryClient();
  return (
    <QueryClientProvider client={qc}>
      <AuthHydrator />
      <OfflineQueueFlusher />
      <ServiceWorkerRegistrar />
      {children}
      {process.env.NODE_ENV === 'development' && (
        <ReactQueryDevtools initialIsOpen={false} />
      )}
    </QueryClientProvider>
  );
}
