import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { mobileFetcher } from '@/lib/fetcher';

export interface Availability {
  days: string[];
  times: string[];
}

export interface VolunteerProfile {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  joinDate: string;
  hoursContributed: number;
  status: string;
  availability?: Availability | null;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
}

export function useProfile() {
  return useQuery({
    queryKey: ['portal-profile'],
    queryFn: () => mobileFetcher.get<VolunteerProfile>('/portal/profile'),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<VolunteerProfile>) =>
      mobileFetcher.put('/portal/profile', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-profile'] }),
  });
}
