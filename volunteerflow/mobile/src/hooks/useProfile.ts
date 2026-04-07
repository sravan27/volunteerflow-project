import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { mobileFetcher } from '@/lib/fetcher';

const API_BASE = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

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
  avatarUrl?: string | null;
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

export function useUploadAvatar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (imageUri: string) => {
      const token = await SecureStore.getItemAsync('vf_token');
      const formData = new FormData();
      formData.append('avatar', {
        uri: imageUri,
        name: 'avatar.jpg',
        type: 'image/jpeg',
      } as any);
      const res = await fetch(`${API_BASE}/portal/profile/avatar`, {
        method: 'POST',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? 'Upload failed');
      return json.data as { avatarUrl: string | null };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal-profile'] });
    },
  });
}
