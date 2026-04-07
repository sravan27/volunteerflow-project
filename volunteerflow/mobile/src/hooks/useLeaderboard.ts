import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface LeaderboardEntry {
  rank: number;
  id: string;
  name: string;
  avatar: string | null;
  hours: number;
  isYou: boolean;
}

export interface LeaderboardData {
  entries: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
}

export function useLeaderboard() {
  return useQuery({
    queryKey: ['portal-leaderboard'],
    queryFn: () => mobileFetcher.get<LeaderboardData>('/portal/leaderboard'),
  });
}
