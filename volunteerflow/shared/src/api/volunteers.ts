import type { Fetcher } from '../types/fetcher';
import type { Volunteer, VolunteerFilters } from '../types/volunteer';
import { buildQuery } from '../utils/query';

export function createVolunteersApi(fetcher: Fetcher) {
  return {
    list: (filters?: VolunteerFilters) =>
      fetcher.get<Volunteer[]>(`/volunteers${buildQuery((filters ?? {}) as Record<string, string | undefined>)}`),

    getById: (id: string) =>
      fetcher.get<Volunteer>(`/volunteers/${id}`),

    create: (data: Partial<Volunteer>) =>
      fetcher.post<Volunteer>('/volunteers', data),

    update: (id: string, data: Partial<Volunteer>) =>
      fetcher.put<Volunteer>(`/volunteers/${id}`, data),

    remove: (id: string) =>
      fetcher.delete<void>(`/volunteers/${id}`),
  };
}
