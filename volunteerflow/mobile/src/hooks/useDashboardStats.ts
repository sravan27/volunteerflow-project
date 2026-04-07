import { useQuery } from '@tanstack/react-query';
import { createDashboardApi } from '@vf/shared/api/dashboard';
import { mobileFetcher } from '@/lib/fetcher';

const dashboardApi = createDashboardApi(mobileFetcher);

export function useDashboardStats() {
  return useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: () => dashboardApi.getStats(),
  });
}
