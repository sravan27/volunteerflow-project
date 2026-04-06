import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,       // 30 seconds — reuse cached data without refetch
      retry: 1,                // retry once on network error
      refetchOnWindowFocus: false, // no window focus in RN
    },
  },
});
