'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useStore } from '@/store';

// Backend response shape (after api.ts unwraps):
// { id, firstName, lastName, name, email, phone, joinDate, hoursContributed, status, ... }
export interface ProfileData {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  joinDate: string;
  totalHours: number; // mapped from hoursContributed
  status: string;
  availability?: unknown;
}

// Backend PUT accepts: { firstName, lastName, phone, availability,
//   emergencyContactName, emergencyContactPhone, emergencyContactRelationship }
export interface ProfileUpdatePayload {
  firstName?: string;
  lastName?: string;
  phone?: string;
  availability?: unknown;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  iconUrl?: string;
  color?: string;
  earnedAt: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapProfile(raw: Record<string, any>): ProfileData {
  return {
    id:          raw.id,
    firstName:   raw.firstName ?? '',
    lastName:    raw.lastName ?? '',
    name:        raw.name ?? `${raw.firstName ?? ''} ${raw.lastName ?? ''}`.trim(),
    email:       raw.email ?? '',
    phone:       raw.phone ?? '',
    joinDate:    raw.joinDate ?? '',
    totalHours:  Number(raw.hoursContributed ?? raw.totalHours ?? 0),
    status:      raw.status ?? '',
    availability: raw.availability ?? null,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapBadge(row: Record<string, any>): Badge {
  return {
    id:          row.id,
    name:        row.name,
    description: row.description ?? '',
    iconUrl:     row.icon ?? row.iconUrl ?? undefined,
    color:       row.color ?? undefined,
    earnedAt:    row.issuedAt ?? row.earnedAt ?? '',
  };
}

export function useProfile() {
  return useQuery<ProfileData>({
    queryKey: ['profile'],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const raw = await api.get<Record<string, any>>('/portal/profile');
      return mapProfile(raw);
    },
    staleTime: 1000 * 60 * 5,
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  const setUser = useStore((s) => s.setUser);
  const currentUser = useStore((s) => s.user);

  return useMutation<ProfileData, Error, ProfileUpdatePayload>({
    mutationFn: async (data) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const raw = await api.put<Record<string, any>>('/portal/profile', data);
      return mapProfile(raw);
    },
    onSuccess: (updated) => {
      qc.setQueryData(['profile'], updated);
      // Read store state at callback time (not at hook-call time) to avoid stale closure
      const live = useStore.getState().user;
      if (live) setUser({ ...live, name: updated.name });
    },
  });
}

export function useBadges() {
  return useQuery<Badge[]>({
    queryKey: ['badges'],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = await api.get<Record<string, any>[]>('/portal/my-badges');
      return rows.map(mapBadge);
    },
    staleTime: 1000 * 60 * 5,
  });
}
