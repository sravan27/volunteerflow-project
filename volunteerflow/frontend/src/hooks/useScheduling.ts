// CLIENT-ONLY — uses useState/useEffect/useRef. Do not import in RSC or getServerSideProps.
// Pages using these hooks must be dynamically imported (ssr: false) or marked 'use client'.
import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────

export type SuggestionStatus = 'pending' | 'invited' | 'accepted' | 'rejected' | 'expired';

export interface ScoreBreakdown {
  skill:         number;
  availability:  number;
  certification: number;
  history:       number;
  hoursBalance:  number;
  tag:           number;
}

export interface Conflict {
  type:        'double_booking' | 'availability_mismatch' | 'missing_cert';
  description: string;
}

export interface SchedulingSuggestion {
  id:              string;
  eventId:         string;
  shiftId:         string;
  volunteerId:     string;
  volunteerName:   string;
  email:           string;
  phone?:          string;
  avatar?:         string;
  skills:          string[];
  tags:            string[];
  hoursContributed: number;
  confidence:      number;
  scoreBreakdown:  ScoreBreakdown;
  conflicts:       Conflict[];
  reasoning?:      string;
  status:          SuggestionStatus;
  generatedAt:     string;
  actedOnAt?:      string;
  feedback?:       string;
}

export interface SchedulingAssignment {
  id:            string;
  shiftId:       string;
  status:        string;
  createdAt:     string;
  volunteer_id:  string;
  volunteer_name: string;
  email:         string;
  phone?:        string;
  avatar?:       string;
  skills:        string[];
  hours_contributed: number;
}

export interface EventSchedulingStats {
  eventId:             string;
  title:               string;
  startDate:           string;
  shiftCount:          number;
  totalCapacity:       number;
  assigned:            number;
  fillRate:            number;
  pendingSuggestions:  number;
  acceptedSuggestions: number;
}

// ── Cache invalidation ────────────────────────────────────────────────────────

const cacheListeners: Record<string, Set<() => void>> = {};
function invalidate(key: string) { cacheListeners[key]?.forEach((fn) => fn()); }
function useInvalidationKey(key: string): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!cacheListeners[key]) cacheListeners[key] = new Set<() => void>();
    const fn = () => setV((n) => n + 1);
    cacheListeners[key].add(fn);
    return () => { cacheListeners[key].delete(fn); };
  }, [key]);
  return v;
}

// ── Mutation helper ───────────────────────────────────────────────────────────

interface MutationCallOpts<TData> {
  onSuccess?: (data: TData) => void;
  onError?:   (err: Error)  => void;
}

function useMutationFn<TArg, TData>(mutationFn: (arg: TArg) => Promise<TData>) {
  const [isPending, setIsPending] = useState(false);
  const fnRef = useRef(mutationFn);
  fnRef.current = mutationFn;

  const mutateAsync = useCallback(async (arg: TArg): Promise<TData> => {
    setIsPending(true);
    try { return await fnRef.current(arg); }
    finally { setIsPending(false); }
  }, []);

  const mutate = useCallback((arg: TArg, opts?: MutationCallOpts<TData>) => {
    setIsPending(true);
    fnRef.current(arg)
      .then((d) => opts?.onSuccess?.(d))
      .catch((e: Error) => opts?.onError?.(e))
      .finally(() => setIsPending(false));
  }, []);

  return { mutate, mutateAsync, isPending };
}

// ── Query: scheduling stats (all events) ─────────────────────────────────────

export function useSchedulingStats() {
  const [data, setData]         = useState<EventSchedulingStats[]>([]);
  const [isLoading, setLoading] = useState(true);
  const v = useInvalidationKey('scheduling-stats');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get<EventSchedulingStats[]>('/scheduling/stats')
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [v]);

  return { data, isLoading };
}

// ── Query: suggestions for an event ──────────────────────────────────────────

export function useSuggestions(eventId: string | null) {
  const [data, setData]         = useState<SchedulingSuggestion[]>([]);
  const [isLoading, setLoading] = useState(!!eventId);
  const v = useInvalidationKey(`suggestions:${eventId}`);

  useEffect(() => {
    if (!eventId) { setData([]); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    api.get<SchedulingSuggestion[]>(`/scheduling/${eventId}/suggestions`)
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [eventId, v]);

  return { data, isLoading };
}

// ── Query: current assignments for an event ───────────────────────────────────

export function useAssignments(eventId: string | null) {
  const [data, setData]         = useState<SchedulingAssignment[]>([]);
  const [isLoading, setLoading] = useState(!!eventId);
  const v = useInvalidationKey(`assignments:${eventId}`);

  useEffect(() => {
    if (!eventId) { setData([]); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    api.get<SchedulingAssignment[]>(`/scheduling/${eventId}/assignments`)
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [eventId, v]);

  return { data, isLoading };
}

// ── Mutations ─────────────────────────────────────────────────────────────────

export function useGenerateSuggestions(eventId: string) {
  const m = useMutationFn(
    (opts: { maxPerShift?: number; useAI?: boolean }) =>
      api.post<{ data: SchedulingSuggestion[]; count: number }>(
        `/scheduling/${eventId}/generate`, opts,
      ),
  );
  return {
    ...m,
    mutateAsync: useCallback(async (opts: { maxPerShift?: number; useAI?: boolean } = {}) => {
      const result = await m.mutateAsync(opts);
      invalidate(`suggestions:${eventId}`);
      invalidate('scheduling-stats');
      return result;
    }, [m.mutateAsync, eventId]),
  };
}

export function useAcceptSuggestion(eventId: string) {
  const m = useMutationFn(
    ({ id, notify }: { id: string; notify?: boolean }) =>
      api.post<void>(`/scheduling/suggestions/${id}/accept`, { notify }),
  );
  return {
    ...m,
    mutate: useCallback((arg: { id: string; notify?: boolean }, opts?: MutationCallOpts<void>) => {
      m.mutate(arg, {
        ...opts,
        onSuccess: (d) => {
          invalidate(`suggestions:${eventId}`);
          invalidate(`assignments:${eventId}`);
          invalidate('scheduling-stats');
          opts?.onSuccess?.(d);
        },
      });
    }, [m.mutate, eventId]),
  };
}

export function useRejectSuggestion(eventId: string) {
  const m = useMutationFn(
    ({ id, feedback }: { id: string; feedback?: string }) =>
      api.post<void>(`/scheduling/suggestions/${id}/reject`, { feedback }),
  );
  return {
    ...m,
    mutate: useCallback((arg: { id: string; feedback?: string }, opts?: MutationCallOpts<void>) => {
      m.mutate(arg, {
        ...opts,
        onSuccess: (d) => { invalidate(`suggestions:${eventId}`); opts?.onSuccess?.(d); },
      });
    }, [m.mutate, eventId]),
  };
}

export function useInviteSuggestion(eventId: string) {
  const m = useMutationFn(
    ({ id }: { id: string }) =>
      api.post<void>(`/scheduling/suggestions/${id}/invite`, {}),
  );
  return {
    ...m,
    mutate: useCallback((arg: { id: string }, opts?: MutationCallOpts<void>) => {
      m.mutate(arg, {
        ...opts,
        onSuccess: (d) => { invalidate(`suggestions:${eventId}`); opts?.onSuccess?.(d); },
      });
    }, [m.mutate, eventId]),
  };
}

export function useManualAssign(eventId: string) {
  const m = useMutationFn(
    ({ shiftId, volunteerId, notify }: { shiftId: string; volunteerId: string; notify?: boolean }) =>
      api.post<void>(`/scheduling/${eventId}/assign`, { shiftId, volunteerId, notify }),
  );
  return {
    ...m,
    mutate: useCallback(
      (arg: { shiftId: string; volunteerId: string; notify?: boolean }, opts?: MutationCallOpts<void>) => {
        m.mutate(arg, {
          ...opts,
          onSuccess: (d) => {
            invalidate(`assignments:${eventId}`);
            invalidate('scheduling-stats');
            opts?.onSuccess?.(d);
          },
        });
      }, [m.mutate, eventId],
    ),
  };
}

export function useUnassign(eventId: string) {
  const m = useMutationFn(
    ({ shiftId, volunteerId }: { shiftId: string; volunteerId: string }) =>
      api.delete<void>(`/scheduling/${eventId}/assign`, {
        body: JSON.stringify({ shiftId, volunteerId }),
        headers: { 'Content-Type': 'application/json' },
      } as Parameters<typeof api.delete>[1]),
  );
  return {
    ...m,
    mutate: useCallback(
      (arg: { shiftId: string; volunteerId: string }, opts?: MutationCallOpts<void>) => {
        m.mutate(arg, {
          ...opts,
          onSuccess: (d) => {
            invalidate(`assignments:${eventId}`);
            invalidate('scheduling-stats');
            opts?.onSuccess?.(d);
          },
        });
      }, [m.mutate, eventId],
    ),
  };
}
