import { useQuery, useMutation } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface OrgGoalProgress {
  id: string;
  title: string;
  targetHours: number;
  period: string;
  currentHours: number;
}

export interface GoalsData {
  orgGoals: OrgGoalProgress[];
  personalGoal: number | null;
  myHours: number;
}

export function useGoals() {
  return useQuery({
    queryKey: ['portal-goals'],
    queryFn: () => mobileFetcher.get<GoalsData>('/portal/goals'),
  });
}

export function useSetPersonalGoal() {
  return useMutation({
    mutationFn: (goal: number | null) =>
      mobileFetcher.put('/portal/profile/personal-goal', { goal }),
  });
}
