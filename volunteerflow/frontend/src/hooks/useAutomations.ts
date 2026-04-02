// CLIENT-ONLY — uses useState/useEffect/useRef. Do not import in RSC or getServerSideProps.
// Pages using these hooks must be dynamically imported (ssr: false) or marked 'use client'.
import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────

export type TriggerType =
  | 'volunteer_signup'
  | 'volunteer_cancel'
  | 'shift_checkin'
  | 'volunteer_no_show'
  | 'event_created'
  | 'event_updated'
  | 'hours_threshold';

export type ConditionType =
  | 'volunteer_status'
  | 'volunteer_tags'
  | 'event_category'
  | 'event_location'
  | 'event_program'
  | 'event_tags'
  | 'signup_status'
  | 'hours_gte'
  | 'hours_lte';

export type ActionType =
  | 'send_email'
  | 'send_sms'
  | 'send_push'
  | 'notify_admin'
  | 'update_volunteer_status'
  | 'update_volunteer_tags'
  | 'trigger_workflow'
  | 'log_note';

export interface WorkflowCondition {
  id: string;
  type: ConditionType;
  operator: string;
  value: string;
  label?: string;
}

export interface WorkflowAction {
  id: string;
  order: number;
  type: ActionType;
  label?: string;
  config: Record<string, unknown>;
}

export interface Workflow {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  isActive: boolean;
  triggerType: TriggerType;
  triggerConfig: Record<string, unknown>;
  conditions: WorkflowCondition[];
  actions: WorkflowAction[];
  executionCount: number;
  lastExecutedAt?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowLog {
  id: string;
  workflowId: string;
  workflowName: string;
  triggerType: TriggerType;
  triggerData: Record<string, unknown>;
  status: 'success' | 'failed' | 'partial' | 'skipped';
  actionsResult: Array<{ type: string; success: boolean; message: string; error?: string }>;
  errorMessage?: string;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  triggeredBy: string;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  triggerType: TriggerType;
  conditions: WorkflowCondition[];
  actions: WorkflowAction[];
}

export interface AutomationStats {
  workflows: {
    active_count: string;
    inactive_count: string;
    total_count: string;
    total_executions: string;
  };
  last30Days: {
    success_count: string;
    failed_count: string;
    partial_count: string;
    skipped_count: string;
    total_logs: string;
    avg_duration_ms: number;
  };
}

export interface WorkflowFormData {
  name: string;
  description: string;
  isActive: boolean;
  triggerType: TriggerType;
  triggerConfig: Record<string, unknown>;
  conditions: WorkflowCondition[];
  actions: WorkflowAction[];
}

// ── Trigger display meta ──────────────────────────────────────────────────────

export const TRIGGER_META: Record<TriggerType, { label: string; description: string; icon: string; color: string }> = {
  volunteer_signup:    { label: 'Volunteer signs up',    description: 'Fires when a volunteer registers for a shift or event', icon: '✍️', color: 'blue' },
  volunteer_cancel:    { label: 'Volunteer cancels',     description: 'Fires when a volunteer cancels their signup',           icon: '❌', color: 'red' },
  shift_checkin:       { label: 'Volunteer checks in',   description: 'Fires when a volunteer scans a QR code to check in',    icon: '✅', color: 'green' },
  volunteer_no_show:   { label: 'Volunteer no-show',     description: 'Fires 30 min after a shift ends with no check-in',      icon: '🚨', color: 'orange' },
  event_created:       { label: 'Event created',         description: 'Fires when a new event is created',                     icon: '📅', color: 'purple' },
  event_updated:       { label: 'Event updated',         description: "Fires when an event's details are changed",            icon: '✏️', color: 'yellow' },
  hours_threshold:     { label: 'Hours milestone',       description: 'Fires when a volunteer reaches an hours threshold',     icon: '🏆', color: 'indigo' },
};

export const ACTION_META: Record<ActionType, { label: string; icon: string; color: string }> = {
  send_email:              { label: 'Send Email',               icon: '📧', color: 'blue' },
  send_sms:                { label: 'Send SMS',                  icon: '💬', color: 'green' },
  send_push:               { label: 'Push Notification',         icon: '🔔', color: 'yellow' },
  notify_admin:            { label: 'Notify Admin',              icon: '📢', color: 'orange' },
  update_volunteer_status: { label: 'Update Volunteer Status',   icon: '🔄', color: 'purple' },
  update_volunteer_tags:   { label: 'Update Volunteer Tags',     icon: '🏷️', color: 'teal' },
  trigger_workflow:        { label: 'Trigger Another Workflow',  icon: '⚡', color: 'indigo' },
  log_note:                { label: 'Log Note',                  icon: '📝', color: 'gray' },
};

// ── Lightweight cache invalidation ────────────────────────────────────────────
// Allows mutations to notify query hooks to refetch without React Query.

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
    try {
      return await fnRef.current(arg);
    } finally {
      setIsPending(false);
    }
  }, []);

  const mutate = useCallback((arg: TArg, opts?: MutationCallOpts<TData>) => {
    setIsPending(true);
    setVariables(arg);
    fnRef.current(arg)
      .then((data) => { opts?.onSuccess?.(data); })
      .catch((err: Error) => { opts?.onError?.(err); })
      .finally(() => setIsPending(false));
  }, []);

  return { mutate, mutateAsync, isPending, variables };
}

// ── Query hooks ───────────────────────────────────────────────────────────────

export function useWorkflows(filters?: { active?: boolean; trigger?: TriggerType }) {
  const [data, setData] = useState<Workflow[] | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const v = useInvalidationKey('workflows');
  // Destructure to primitives so callers that pass an inline object `{ active: true }`
  // don't cause an infinite re-fetch loop (new object reference = new dep every render).
  const filterActive  = filters?.active;
  const filterTrigger = filters?.trigger;

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    const params = new URLSearchParams();
    if (filterActive  !== undefined) params.set('active', String(filterActive));
    if (filterTrigger)               params.set('trigger', filterTrigger);
    const qs = params.toString();
    api.get<Workflow[]>(`/automations${qs ? `?${qs}` : ''}`)
      .then((d) => { if (!cancelled) { setData(d); setIsLoading(false); } })
      .catch(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [v, filterActive, filterTrigger]);

  return { data, isLoading };
}

export function useWorkflow(id: string | null) {
  const [data, setData] = useState<Workflow | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(!!id);
  const [isError, setIsError] = useState(false);
  const v = useInvalidationKey(`workflow:${id}`);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setIsLoading(true);
    setIsError(false);
    api.get<Workflow>(`/automations/${id}`)
      .then((d) => { if (!cancelled) { setData(d); setIsLoading(false); } })
      .catch(() => { if (!cancelled) { setIsError(true); setIsLoading(false); } });
    return () => { cancelled = true; };
  }, [id, v]);

  return { data, isLoading, isError };
}

export function useWorkflowLogs(workflowId: string | null, limit = 50) {
  const [data, setData] = useState<{ data: WorkflowLog[]; total: number } | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(!!workflowId);

  useEffect(() => {
    if (!workflowId) return;
    let cancelled = false;
    setIsLoading(true);
    api.get<{ data: WorkflowLog[]; total: number }>(`/automations/${workflowId}/logs?limit=${limit}`)
      .then((d) => { if (!cancelled) { setData(d); setIsLoading(false); } })
      .catch(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, [workflowId, limit]);

  return { data, isLoading };
}

export function useAllLogs(filters?: {
  workflowId?: string;
  status?: string;
  triggerType?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}) {
  const [data, setData] = useState<{ data: WorkflowLog[]; total: number } | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (filters?.workflowId)  params.set('workflowId',  filters.workflowId);
    if (filters?.status)      params.set('status',      filters.status);
    if (filters?.triggerType) params.set('triggerType', filters.triggerType);
    if (filters?.startDate)   params.set('startDate',   filters.startDate);
    if (filters?.endDate)     params.set('endDate',     filters.endDate);
    if (filters?.limit)       params.set('limit',       String(filters.limit));
    if (filters?.offset)      params.set('offset',      String(filters.offset));
    setIsLoading(true);
    api.get<{ data: WorkflowLog[]; total: number }>(`/automations/logs/all?${params.toString()}`)
      .then((d) => { if (!cancelled) { setData(d); setIsLoading(false); } })
      .catch(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filters?.workflowId, filters?.status, filters?.triggerType,
    filters?.startDate, filters?.endDate, filters?.limit, filters?.offset,
  ]);

  return { data, isLoading };
}

export function useAutomationStats() {
  const [data, setData] = useState<AutomationStats | undefined>(undefined);
  const v = useInvalidationKey('automation-stats');

  useEffect(() => {
    let cancelled = false;
    api.get<AutomationStats>('/automations/stats/summary')
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => {/* non-critical */});
    return () => { cancelled = true; };
  }, [v]);

  return { data };
}

export function useTemplates() {
  const [data, setData] = useState<WorkflowTemplate[] | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api.get<WorkflowTemplate[]>('/automations/templates')
      .then((d) => { if (!cancelled) { setData(d); setIsLoading(false); } })
      .catch(() => { if (!cancelled) setIsLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return { data, isLoading };
}

// ── Mutation hooks ────────────────────────────────────────────────────────────

export function useCreateWorkflow() {
  const m = useMutationFn((data: WorkflowFormData) => api.post<Workflow>('/automations', data));
  const origMutateAsync = m.mutateAsync;
  const mutateAsync = useCallback(async (data: WorkflowFormData): Promise<Workflow> => {
    const result = await origMutateAsync(data);
    invalidate('workflows');
    invalidate('automation-stats');
    return result;
  }, [origMutateAsync]);
  return { ...m, mutateAsync };
}

export function useUpdateWorkflow(id: string) {
  const m = useMutationFn((data: WorkflowFormData) => api.put<Workflow>(`/automations/${id}`, data));
  const origMutateAsync = m.mutateAsync;
  const mutateAsync = useCallback(async (data: WorkflowFormData): Promise<Workflow> => {
    const result = await origMutateAsync(data);
    invalidate('workflows');
    invalidate(`workflow:${id}`);
    return result;
  }, [origMutateAsync, id]);
  return { ...m, mutateAsync };
}

export function useToggleWorkflow() {
  const m = useMutationFn((id: string) =>
    api.patch<{ id: string; isActive: boolean }>(`/automations/${id}/toggle`, undefined),
  );
  const origMutate = m.mutate;
  const mutate = useCallback((id: string, opts?: MutationCallOpts<{ id: string; isActive: boolean }>) => {
    origMutate(id, {
      ...opts,
      onSuccess: (data) => { invalidate('workflows'); opts?.onSuccess?.(data); },
    });
  }, [origMutate]);
  return { ...m, mutate };
}

export function useDeleteWorkflow() {
  const m = useMutationFn((id: string) => api.delete<void>(`/automations/${id}`));
  const origMutate = m.mutate;
  const mutate = useCallback((id: string, opts?: MutationCallOpts<void>) => {
    origMutate(id, {
      ...opts,
      onSuccess: (data) => { invalidate('workflows'); invalidate('automation-stats'); opts?.onSuccess?.(data); },
    });
  }, [origMutate]);
  return { ...m, mutate };
}

export function useUseTemplate() {
  const m = useMutationFn((templateId: string) =>
    api.post<Workflow>(`/automations/templates/${templateId}/use`, {}),
  );
  const origMutate = m.mutate;
  const mutate = useCallback((templateId: string, opts?: MutationCallOpts<Workflow>) => {
    origMutate(templateId, {
      ...opts,
      onSuccess: (data) => { invalidate('workflows'); invalidate('automation-stats'); opts?.onSuccess?.(data); },
    });
  }, [origMutate]);
  return { ...m, mutate };
}

export function useSandboxRun(workflowId: string) {
  return useMutationFn((sampleData: Record<string, unknown>) =>
    api.post<unknown>(`/automations/${workflowId}/sandbox`, { sampleData }),
  );
}

export function useSandboxPreview() {
  return useMutationFn((payload: { workflow: WorkflowFormData; sampleData: Record<string, unknown> }) =>
    api.post<unknown>('/automations/sandbox/preview', payload),
  );
}
