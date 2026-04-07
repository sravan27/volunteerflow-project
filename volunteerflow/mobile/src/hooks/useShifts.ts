import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { createSchedulingApi } from '@vf/shared/api/scheduling';
import { mobileFetcher } from '@/lib/fetcher';
import type { PortalEvent } from '@vf/shared/types/portal';

const schedulingApi = createSchedulingApi(mobileFetcher);

export function useAvailableShifts() {
  return useQuery({
    queryKey: ['portal-available-shifts'],
    queryFn: () => mobileFetcher.get<PortalEvent[]>('/portal/events'),
  });
}

export function usePortalEvent(id: string) {
  return useQuery({
    queryKey: ['portal-event', id],
    queryFn: () => mobileFetcher.get<PortalEvent>(`/portal/events/${id}`),
    enabled: !!id,
  });
}

export function useSignupShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (shiftId: string) => schedulingApi.portalSignup(shiftId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal'] }),
  });
}

export function useWithdrawShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (shiftId: string) => schedulingApi.portalWithdraw(shiftId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal'] }),
  });
}
