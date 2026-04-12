// CLIENT-ONLY — uses useState/useEffect/useRef. Do not import in RSC or getServerSideProps.
// Pages using these hooks must be dynamically imported (ssr: false) or marked 'use client'.
import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────

export type CertStatus = 'active' | 'expiring_soon' | 'expired' | 'no_expiry';

export interface CertificationType {
  id:               string;
  orgId:            string;
  name:             string;
  description:      string;
  issuingAuthority: string;
  validityDays:     number | null;
  isMandatory:      boolean;
  alertDays:        number[];
  documentUrl:      string | null;
  isActive:         boolean;
  createdBy:        string;
  createdAt:        string;
  updatedAt:        string;
}

export interface VolunteerCertification {
  id:            string;
  orgId:         string;
  volunteerId:   string;
  volunteerName: string;
  certTypeId:    string;
  certTypeName:  string;
  isMandatory:   boolean;
  issueDate:     string;
  expiryDate:    string | null;
  documentUrl:   string | null;
  documentName:  string | null;
  notes:         string;
  verified:      boolean;
  verifiedBy:    string | null;
  verifiedAt:    string | null;
  status:        CertStatus;
  createdBy:     string;
  createdAt:     string;
  updatedAt:     string;
}

export interface ComplianceSummaryRow {
  type_id:            string;
  type_name:          string;
  is_mandatory:       boolean;
  total_volunteers:   string;
  has_cert:           string;
  expired_count:      string;
  expiring_soon_count: string;
}

export interface CertTypeFormData {
  name:             string;
  description:      string;
  issuingAuthority: string;
  validityDays:     number | null;
  isMandatory:      boolean;
  alertDays:        number[];
}

export interface VolCertFormData {
  volunteerId:  string;
  certTypeId:   string;
  issueDate:    string;
  expiryDate:   string;
  notes:        string;
}

// ── Cache invalidation ────────────────────────────────────────────────────────

const cacheListeners: Record<string, Set<() => void>> = {};

function invalidate(key: string) {
  cacheListeners[key]?.forEach((fn) => fn());
}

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
  onError?: (err: Error) => void;
}

function useMutationFn<TArg, TData>(mutationFn: (arg: TArg) => Promise<TData>) {
  const [isPending, setIsPending] = useState(false);
  const [variables, setVariables] = useState<TArg | undefined>(undefined);
  const fnRef = useRef(mutationFn);
  fnRef.current = mutationFn;

  const mutateAsync = useCallback(async (arg: TArg): Promise<TData> => {
    setIsPending(true);
    setVariables(arg);
    try { return await fnRef.current(arg); }
    finally { setIsPending(false); }
  }, []);

  const mutate = useCallback((arg: TArg, opts?: MutationCallOpts<TData>) => {
    setIsPending(true);
    setVariables(arg);
    fnRef.current(arg)
      .then((d) => opts?.onSuccess?.(d))
      .catch((e: Error) => opts?.onError?.(e))
      .finally(() => setIsPending(false));
  }, []);

  return { mutate, mutateAsync, isPending, variables };
}

// ── Query: cert types ─────────────────────────────────────────────────────────

export function useCertTypes() {
  const [data, setData]         = useState<CertificationType[]>([]);
  const [isLoading, setLoading] = useState(true);
  const v = useInvalidationKey('cert-types');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get<CertificationType[]>('/certifications/types')
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [v]);

  return { data, isLoading };
}

// ── Query: volunteer certifications ──────────────────────────────────────────

export function useCertifications(filters?: {
  volunteerId?: string;
  certTypeId?:  string;
  status?:      string;
  limit?:       number;
  offset?:      number;
}) {
  const [data, setData]         = useState<VolunteerCertification[]>([]);
  const [total, setTotal]       = useState(0);
  const [isLoading, setLoading] = useState(true);
  const v = useInvalidationKey('certifications');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (filters?.volunteerId) params.set('volunteerId', filters.volunteerId);
    if (filters?.certTypeId)  params.set('certTypeId',  filters.certTypeId);
    if (filters?.status)      params.set('status',      filters.status);
    if (filters?.limit)       params.set('limit',       String(filters.limit));
    if (filters?.offset)      params.set('offset',      String(filters.offset));
    const qs = params.toString();
    api.get<VolunteerCertification[]>(`/certifications${qs ? `?${qs}` : ''}`)
      .then((d) => { if (!cancelled) { setData(d ?? []); setLoading(false); } })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, filters?.volunteerId, filters?.certTypeId, filters?.status, filters?.limit, filters?.offset]);

  return { data, total, isLoading };
}

// ── Query: compliance summary ─────────────────────────────────────────────────

export function useComplianceSummary() {
  const [data, setData]         = useState<ComplianceSummaryRow[]>([]);
  const [isLoading, setLoading] = useState(true);
  const v = useInvalidationKey('cert-compliance');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get<ComplianceSummaryRow[]>('/certifications/compliance')
      .then((d) => { if (!cancelled) { setData(d); setLoading(false); } })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [v]);

  return { data, isLoading };
}

// ── Mutations: cert types ─────────────────────────────────────────────────────

export function useCreateCertType() {
  const m = useMutationFn((data: CertTypeFormData) =>
    api.post<CertificationType>('/certifications/types', data),
  );
  return {
    ...m,
    mutateAsync: useCallback(async (data: CertTypeFormData) => {
      const result = await m.mutateAsync(data);
      invalidate('cert-types');
      return result;
    }, [m.mutateAsync]),
  };
}

export function useUpdateCertType(id: string) {
  const m = useMutationFn((data: Partial<CertTypeFormData>) =>
    api.put<CertificationType>(`/certifications/types/${id}`, data),
  );
  return {
    ...m,
    mutateAsync: useCallback(async (data: Partial<CertTypeFormData>) => {
      const result = await m.mutateAsync(data);
      invalidate('cert-types');
      return result;
    }, [m.mutateAsync]),
  };
}

export function useDeleteCertType() {
  const m = useMutationFn((id: string) =>
    api.delete<void>(`/certifications/types/${id}`),
  );
  return {
    ...m,
    mutate: useCallback((id: string, opts?: MutationCallOpts<void>) => {
      m.mutate(id, {
        ...opts,
        onSuccess: (d) => { invalidate('cert-types'); invalidate('cert-compliance'); opts?.onSuccess?.(d); },
      });
    }, [m.mutate]),
  };
}

// ── Mutations: volunteer certifications ──────────────────────────────────────

export function useCreateCertification() {
  const m = useMutationFn((data: VolCertFormData) =>
    api.post<VolunteerCertification>('/certifications', data),
  );
  return {
    ...m,
    mutateAsync: useCallback(async (data: VolCertFormData) => {
      const result = await m.mutateAsync(data);
      invalidate('certifications');
      invalidate('cert-compliance');
      return result;
    }, [m.mutateAsync]),
  };
}

export function useUpdateCertification(id: string) {
  const m = useMutationFn((data: Partial<VolCertFormData & { verified: boolean }>) =>
    api.put<VolunteerCertification>(`/certifications/${id}`, data),
  );
  return {
    ...m,
    mutateAsync: useCallback(async (data: Partial<VolCertFormData & { verified: boolean }>) => {
      const result = await m.mutateAsync(data);
      invalidate('certifications');
      return result;
    }, [m.mutateAsync]),
  };
}

export function useDeleteCertification() {
  const m = useMutationFn((id: string) =>
    api.delete<void>(`/certifications/${id}`),
  );
  return {
    ...m,
    mutate: useCallback((id: string, opts?: MutationCallOpts<void>) => {
      m.mutate(id, {
        ...opts,
        onSuccess: (d) => { invalidate('certifications'); invalidate('cert-compliance'); opts?.onSuccess?.(d); },
      });
    }, [m.mutate]),
  };
}

export function useUploadCertDocument(certId: string) {
  const [isPending, setIsPending] = useState(false);

  const upload = useCallback(async (file: File): Promise<VolunteerCertification> => {
    setIsPending(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const { apiBase: BASE_URL } = await import('@/lib/apiBase');
      const res = await fetch(`${BASE_URL}/certifications/${certId}/document`, {
        method: 'POST',
        credentials: 'include',
        body: form,
      });
      const json = await res.json() as { success: boolean; data: VolunteerCertification; error?: string };
      if (!json.success) throw new Error(json.error ?? 'Upload failed');
      invalidate('certifications');
      return json.data;
    } finally {
      setIsPending(false);
    }
  }, [certId]);

  return { upload, isPending };
}

export function useSendReminders() {
  const m = useMutationFn((certIds?: string[]) =>
    api.post<{ sent: number }>('/certifications/remind', { certIds: certIds ?? [] }),
  );
  return m;
}

/** Manually trigger a re-fetch of all useCertifications queries. */
export function invalidateCertifications() {
  invalidate('certifications');
}
