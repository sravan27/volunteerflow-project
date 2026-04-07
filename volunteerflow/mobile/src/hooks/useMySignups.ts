import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalSignup {
  id: string;
  event_id: string;
  shift_id: string | null;
  status: string;
  waitlist_position: number | null;
  title: string;
  start_date: string | null;
  end_date: string | null;
  location: string;
  category: string;
  description: string;
  shift_name?: string | null;
  shift_date?: string | null;
  shift_start_time?: string | null;
  shift_end_time?: string | null;
}

export function useMySignups() {
  return useQuery({
    queryKey: ['portal-my-signups'],
    queryFn: () => mobileFetcher.get<PortalSignup[]>('/portal/my-signups'),
  });
}

export function useCancelSignup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, shiftId }: { eventId: string; shiftId?: string }) => {
      const qs = shiftId ? `?shiftId=${encodeURIComponent(shiftId)}` : '';
      return mobileFetcher.delete(`/portal/signup/${eventId}${qs}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portal-my-signups'] });
      qc.invalidateQueries({ queryKey: ['portal-available-shifts'] });
    },
  });
}

export function useRequestSwap() {
  return useMutation({
    mutationFn: (payload: { eventId: string; shiftId: string; reason: string }) =>
      mobileFetcher.post('/portal/swap-requests', payload),
  });
}
