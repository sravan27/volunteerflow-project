import { useQuery } from '@tanstack/react-query';
import { createVolunteersApi } from '@vf/shared/api/volunteers';
import type { VolunteerFilters } from '@vf/shared/types/volunteer';
import { mobileFetcher } from '@/lib/fetcher';

const volunteersApi = createVolunteersApi(mobileFetcher);

export function useVolunteers(filters?: VolunteerFilters) {
  return useQuery({
    queryKey: ['volunteers', filters],
    queryFn: () => volunteersApi.list(filters),
  });
}

export function useVolunteer(id: string) {
  return useQuery({
    queryKey: ['volunteer', id],
    queryFn: () => volunteersApi.getById(id),
    enabled: !!id,
  });
}
