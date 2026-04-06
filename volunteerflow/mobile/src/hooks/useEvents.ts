import { useQuery } from '@tanstack/react-query';
import { createEventsApi } from '@vf/shared/api/events';
import type { EventFilters } from '@vf/shared/types/event';
import { mobileFetcher } from '@/lib/fetcher';

const eventsApi = createEventsApi(mobileFetcher);

export function useEvents(filters?: EventFilters) {
  return useQuery({
    queryKey: ['events', filters],
    queryFn: () => eventsApi.list(filters),
  });
}

export function useEvent(id: string) {
  return useQuery({
    queryKey: ['event', id],
    queryFn: () => eventsApi.getById(id),
    enabled: !!id,
  });
}
