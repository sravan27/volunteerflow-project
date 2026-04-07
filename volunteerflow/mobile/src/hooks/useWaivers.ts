// src/hooks/useWaivers.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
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

export function useSignWaiver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, signatureData }: { id: string; signatureData: string }) =>
      mobileFetcher.post(`/portal/waivers/${id}/sign`, { signatureData }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-waivers'] }),
  });
}
