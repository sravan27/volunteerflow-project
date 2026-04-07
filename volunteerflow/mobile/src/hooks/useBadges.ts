import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalBadge {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  note: string;
  issuedAt: string;
  expiresAt: string | null;
}

export function useBadges() {
  return useQuery({
    queryKey: ['portal-badges'],
    queryFn: () => mobileFetcher.get<PortalBadge[]>('/portal/my/badges'),
  });
}
