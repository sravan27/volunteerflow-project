import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalAnnouncement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export function useAnnouncements() {
  return useQuery({
    queryKey: ['portal-announcements'],
    queryFn: () => mobileFetcher.get<PortalAnnouncement[]>('/portal/my/announcements'),
  });
}
