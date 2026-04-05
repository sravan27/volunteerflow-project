'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useEffect, useRef } from 'react';
import { useStore } from '@/store';
import { useFlushOfflineQueue } from '@/hooks/useCheckin';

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

// Flush offline check-in queue when back online.
// flush reference is stable via useRef to avoid re-registering the listener.
function OfflineQueueFlusher() {
  const flush = useFlushOfflineQueue();
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    const handler = () => flushRef.current();
    window.addEventListener('online', handler);
    return () => window.removeEventListener('online', handler);
  }, []); // empty dep array — handler always calls the latest flush via ref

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
      <OfflineQueueFlusher />
      <ServiceWorkerRegistrar />
      {children}
      {process.env.NODE_ENV === 'development' && (
        <ReactQueryDevtools initialIsOpen={false} />
      )}
    </QueryClientProvider>
  );
}
