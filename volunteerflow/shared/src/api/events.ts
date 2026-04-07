import type { Fetcher } from '../types/fetcher';
import type { VFEvent, EventFilters } from '../types/event';
import { buildQuery } from '../utils/query';

export function createEventsApi(fetcher: Fetcher) {
  return {
    list: (filters?: EventFilters) =>
      fetcher.get<VFEvent[]>(`/events${buildQuery((filters ?? {}) as Record<string, string | undefined>)}`),

    getById: (id: string) =>
      fetcher.get<VFEvent>(`/events/${id}`),

    create: (data: Partial<VFEvent>) =>
      fetcher.post<VFEvent>('/events', data),

    update: (id: string, data: Partial<VFEvent>) =>
      fetcher.put<VFEvent>(`/events/${id}`, data),

    remove: (id: string) =>
      fetcher.delete<void>(`/events/${id}`),
  };
}
