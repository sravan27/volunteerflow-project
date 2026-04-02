'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { useStore } from '@/store';

interface CheckinPayload {
  token: string;
  email: string;
  name: string;
}

interface CheckinResult {
  success: boolean;
  message: string;
  volunteerId?: number;
  eventTitle?: string;
}

export function useCheckin() {
  const qc = useQueryClient();

  return useMutation<CheckinResult, ApiError, CheckinPayload>({
    mutationFn: ({ token, email, name }) =>
      api.post<CheckinResult>(`/checkin/public/${token}`, { email, name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-signups'] });
    },
  });
}

// Flush the offline queue when the app comes back online
export function useFlushOfflineQueue() {
  const queue = useStore((s) => s.queue);
  const remove = useStore((s) => s.remove);
  const qc = useQueryClient();

  return async function flush() {
    for (const item of queue) {
      try {
        await api.post(`/checkin/public/${item.token}`, {
          email: item.email,
          name: item.name,
        });
        remove(item.id);
      } catch {
        // leave failed items in queue for next attempt
      }
    }
    if (queue.length > 0) {
      qc.invalidateQueries({ queryKey: ['my-signups'] });
    }
  };
}
