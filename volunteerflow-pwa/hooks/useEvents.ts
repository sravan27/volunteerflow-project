'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Shift {
  id: string;
  name?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  currentVolunteers: number;
  maxVolunteers: number;
}

export interface VolunteerEvent {
  id: string;
  title: string;
  description?: string;
  date: string;       // mapped from start_date
  endDate?: string;
  location?: string;
  address?: string;
  coverImage?: string;
  tags?: string[];
  shifts?: Shift[];
  maxVolunteers?: number;
  status?: string;
  isSignedUp?: boolean; // not from backend; computed client-side
}

export interface MySignup {
  id: string;         // application id
  eventId: string;    // event_id from backend
  shiftId?: string;   // shift_id from backend (for targeted cancel)
  eventTitle: string; // title from JOIN
  date: string;       // shift_date if shift, else start_date
  location?: string;
  shiftStart?: string;
  shiftEnd?: string;
  status: string;
  checkedIn: boolean; // derived from status
}

// ── Mappers ───────────────────────────────────────────────────────────────────

// Backend event rows come back as raw DB columns (snake_case with extra fields).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapEvent(row: Record<string, any>): VolunteerEvent {
  return {
    id:          row.id,
    title:       row.title ?? '',
    description: row.description ?? undefined,
    date:        row.start_date ?? row.date ?? '',
    endDate:     row.end_date ?? undefined,
    location:    row.location ?? undefined,
    address:     row.address ?? undefined,
    coverImage:  row.cover_image ?? undefined,
    tags:        Array.isArray(row.tags) ? row.tags : [],
    maxVolunteers: row.max_volunteers ?? undefined,
    status:      row.status ?? undefined,
    shifts:      Array.isArray(row.shifts) ? row.shifts.map(mapShift) : [],
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapShift(s: Record<string, any>): Shift {
  return {
    id:               s.id ?? '',
    name:             s.name ?? undefined,
    date:             s.date ?? undefined,
    startTime:        s.startTime ?? s.start_time ?? undefined,
    endTime:          s.endTime ?? s.end_time ?? undefined,
    location:         s.location ?? undefined,
    currentVolunteers: Number(s.currentVolunteers ?? s.current_volunteers ?? 0),
    maxVolunteers:     Number(s.maxVolunteers ?? s.max_volunteers ?? 0),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapSignup(row: Record<string, any>): MySignup {
  const date = row.shift_date ?? row.start_date ?? row.date ?? '';
  return {
    id:         row.id,
    eventId:    row.event_id,
    shiftId:    row.shift_id ?? undefined,
    eventTitle: row.title ?? '',
    date,
    location:   row.location ?? undefined,
    shiftStart: row.shift_start_time ?? undefined,
    shiftEnd:   row.shift_end_time ?? undefined,
    status:     row.status ?? 'PENDING',
    // Check-in inferred from status — adjust if backend uses a different value
    checkedIn:  row.status === 'CHECKED_IN' || row.status === 'ATTENDED',
  };
}

// ── Hooks ─────────────────────────────────────────────────────────────────────

export function useEvents() {
  return useQuery<VolunteerEvent[]>({
    queryKey: ['events'],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = await api.get<Record<string, any>[]>('/portal/events');
      return rows.map(mapEvent);
    },
    staleTime: 1000 * 60 * 2,
  });
}

export function useMySignups() {
  return useQuery<MySignup[]>({
    queryKey: ['my-signups'],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = await api.get<Record<string, any>[]>('/portal/my-signups');
      return rows.map(mapSignup);
    },
    staleTime: 1000 * 60,
  });
}

export function useSignUp() {
  const qc = useQueryClient();
  return useMutation<void, Error, { eventId: string; shiftId?: string }>({
    mutationFn: (data) => api.post<void>('/portal/signup', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['my-signups'] });
    },
  });
}

// Cancel: DELETE /portal/signup/:eventId?shiftId=xxx
export function useCancelSignup() {
  const qc = useQueryClient();
  return useMutation<void, Error, { eventId: string; shiftId?: string }>({
    mutationFn: ({ eventId, shiftId }) => {
      const qs = shiftId ? `?shiftId=${encodeURIComponent(shiftId)}` : '';
      return api.delete<void>(`/portal/signup/${eventId}${qs}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-signups'] });
      qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
}
