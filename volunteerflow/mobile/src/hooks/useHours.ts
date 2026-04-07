import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { createHoursApi } from '@vf/shared/api/hours';
import type { HoursFilters } from '@vf/shared/types/hours';
import { mobileFetcher } from '@/lib/fetcher';

const hoursApi = createHoursApi(mobileFetcher);

export function useHours(filters?: HoursFilters) {
  return useQuery({
    queryKey: ['hours', filters],
    queryFn: () => hoursApi.list(filters),
  });
}

export function useApproveHours() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => hoursApi.approve(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hours'] }),
  });
}

export function useRejectHours() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => hoursApi.reject(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hours'] }),
  });
}
