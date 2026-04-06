import type { Fetcher } from '../types/fetcher';
import type { HoursEntry, HoursFilters, CreateHoursPayload } from '../types/hours';
import { buildQuery } from '../utils/query';

export function createHoursApi(fetcher: Fetcher) {
  return {
    list: (filters?: HoursFilters) =>
      fetcher.get<HoursEntry[]>(`/hours${buildQuery((filters ?? {}) as Record<string, string | undefined>)}`),

    create: (data: CreateHoursPayload) =>
      fetcher.post<HoursEntry>('/hours', data),

    approve: (id: string) =>
      fetcher.put<HoursEntry>(`/hours/${id}/approve`, {}),

    reject: (id: string) =>
      fetcher.put<HoursEntry>(`/hours/${id}/reject`, {}),

    remove: (id: string) =>
      fetcher.delete<void>(`/hours/${id}`),
  };
}
