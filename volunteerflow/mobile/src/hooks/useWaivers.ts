import { useQuery } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface PortalWaiver {
  id: string;
  name: string;
  content: string;
  version: number;
  isRequired: boolean;
  signed: boolean;
  signedAt: string | null;
  signedVersion: number | null;
  requireSignature: boolean;
  requireDate: boolean;
}

export function useWaivers() {
  return useQuery({
    queryKey: ['portal-waivers'],
    queryFn: () => mobileFetcher.get<PortalWaiver[]>('/portal/waivers'),
  });
}
