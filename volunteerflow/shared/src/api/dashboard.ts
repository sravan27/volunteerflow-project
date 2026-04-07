import type { Fetcher } from '../types/fetcher';
import type { DashboardStats } from '../types/dashboard';

export function createDashboardApi(fetcher: Fetcher) {
  return {
    getStats: () => fetcher.get<DashboardStats>('/dashboard/stats'),
  };
}
