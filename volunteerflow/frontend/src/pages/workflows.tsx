import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import { PlanGate } from '@/components/PlanGate';
import {
  Zap,
  Plus,
  Pencil,
  Trash2,
  X,
  Check,
  ChevronDown,
  ChevronRight,
  Play,
  ToggleLeft,
  ToggleRight,
  AlertCircle,
  CheckCircle,
  Clock,
  Loader2,
  Mail,
  MessageSquare,
  Award,
  UserCog,
  BookOpen,
  Filter,
  PlusCircle,
  Minus,
} from 'lucide-react';

// ─── Types ─────────────────────────────────────────────────────────────────────

type ActionType =
  | 'send_email'
  | 'send_sms'
  | 'assign_badge'
  | 'update_volunteer_field'
  | 'enroll_in_training';

type ConditionOp = 'eq' | 'neq' | 'gt' | 'lt' | 'contains';

interface ActionCondition {
  field: string;
  op: ConditionOp;
  value: string;
}

interface WorkflowAction {
  action_type: ActionType;
  config: Record<string, string>;
  condition?: ActionCondition | null;
}

interface Workflow {
  id: string;
  name: string;
  description: string;
  trigger_type: string;
  trigger_event: string;
  actions: WorkflowAction[];
  is_active: boolean;
  run_count: number;
  failure_count: number;
  created_at: string;
}

interface WorkflowRun {
  id: string;
  workflow_id: string;
  status: 'success' | 'failure' | 'partial';
  triggered_at: string;
  action_logs: Array<{
    action_type: string;
    status: 'success' | 'failure' | 'skipped';
    message: string;
  }>;
}

interface MetaOptions {
  trigger_events: string[];
  action_types: string[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ACTION_TYPE_LABELS: Record<ActionType, string> = {
  send_email: 'Send Email',
  send_sms: 'Send SMS',
  assign_badge: 'Assign Badge',
  update_volunteer_field: 'Update Volunteer Field',
  enroll_in_training: 'Enroll in Training',
};

const ACTION_TYPE_ICONS: Record<ActionType, React.ReactNode> = {
  send_email: <Mail className="w-3.5 h-3.5" />,
  send_sms: <MessageSquare className="w-3.5 h-3.5" />,
  assign_badge: <Award className="w-3.5 h-3.5" />,
  update_volunteer_field: <UserCog className="w-3.5 h-3.5" />,
  enroll_in_training: <BookOpen className="w-3.5 h-3.5" />,
};

const ALL_ACTION_TYPES: ActionType[] = [
  'send_email',
  'send_sms',
  'assign_badge',
  'update_volunteer_field',
  'enroll_in_training',
];

const OP_LABELS: Record<ConditionOp, string> = {
  eq: 'equals',
  neq: 'not equals',
  gt: 'greater than',
  lt: 'less than',
  contains: 'contains',
};

const EMAIL_TEMPLATE_TYPES = ['reminder', 'thankyou', 'urgent_fill'];
const EMAIL_TONES = ['friendly', 'professional', 'urgent'];
const VOLUNTEER_FIELDS = ['status', 'notes'];

// ─── Action Config Editor ────────────────────────────────────────────────────

interface ActionConfigEditorProps {
  action: WorkflowAction;
  index: number;
  onChange: (index: number, updated: WorkflowAction) => void;
  onRemove: (index: number) => void;
}

function ActionConfigEditor({ action, index, onChange, onRemove }: ActionConfigEditorProps) {
  const setConfig = (key: string, value: string) => {
    onChange(index, {
      ...action,
      config: { ...action.config, [key]: value },
    });
  };

  const setActionType = (type: ActionType) => {
    onChange(index, { ...action, action_type: type, config: {} });
  };

  const setCondition = (cond: ActionCondition | null) => {
    onChange(index, { ...action, condition: cond });
  };

  const hasCondition = !!action.condition;

  return (
    <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 space-y-3 bg-neutral-50 dark:bg-neutral-900/40">
      {/* Header row */}
      <div className="flex items-center gap-2">
        <span className="w-5 h-5 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300 text-[10px] font-bold flex items-center justify-center flex-shrink-0">
          {index + 1}
        </span>
        <select
          value={action.action_type}
          onChange={(e) => setActionType(e.target.value as ActionType)}
          className="flex-1 px-3 py-1.5 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          {ALL_ACTION_TYPES.map((t) => (
            <option key={t} value={t}>{ACTION_TYPE_LABELS[t]}</option>
          ))}
        </select>
        <button
          onClick={() => onRemove(index)}
          className="p-1.5 rounded-lg text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          title="Remove action"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>

      {/* Config fields per action type */}
      {action.action_type === 'send_email' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5">Template</label>
            <select
              value={action.config.templateType ?? ''}
              onChange={(e) => setConfig('templateType', e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">— Select template —</option>
              {EMAIL_TEMPLATE_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5">Tone</label>
            <select
              value={action.config.tone ?? ''}
              onChange={(e) => setConfig('tone', e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">— Select tone —</option>
              {EMAIL_TONES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {action.action_type === 'send_sms' && (
        <div>
          <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5">Message</label>
          <textarea
            value={action.config.message ?? ''}
            onChange={(e) => setConfig('message', e.target.value)}
            rows={2}
            placeholder="SMS message text…"
            className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
          />
        </div>
      )}

      {action.action_type === 'assign_badge' && (
        <div>
          <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5">Badge ID</label>
          <input
            type="text"
            value={action.config.badge_id ?? ''}
            onChange={(e) => setConfig('badge_id', e.target.value)}
            placeholder="e.g. badge_123"
            className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
      )}

      {action.action_type === 'update_volunteer_field' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5">Field</label>
            <select
              value={action.config.field ?? ''}
              onChange={(e) => setConfig('field', e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="">— Select field —</option>
              {VOLUNTEER_FIELDS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5">Value</label>
            <input
              type="text"
              value={action.config.value ?? ''}
              onChange={(e) => setConfig('value', e.target.value)}
              placeholder="New value"
              className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
        </div>
      )}

      {action.action_type === 'enroll_in_training' && (
        <div>
          <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-0.5">Training ID</label>
          <input
            type="text"
            value={action.config.training_id ?? ''}
            onChange={(e) => setConfig('training_id', e.target.value)}
            placeholder="e.g. training_456"
            className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
      )}

      {/* Optional condition */}
      <div>
        <button
          type="button"
          onClick={() =>
            setCondition(
              hasCondition ? null : { field: '', op: 'eq', value: '' }
            )
          }
          className="flex items-center gap-1.5 text-[11px] font-semibold text-primary-600 dark:text-primary-400 hover:underline"
        >
          <Filter className="w-3 h-3" />
          {hasCondition ? 'Remove condition' : 'Add condition (optional)'}
        </button>

        {hasCondition && action.condition && (
          <div className="grid grid-cols-3 gap-2 mt-2">
            <div>
              <label className="block text-[10px] font-semibold text-neutral-400 mb-0.5">Field</label>
              <input
                type="text"
                value={action.condition.field}
                onChange={(e) =>
                  setCondition({ ...action.condition!, field: e.target.value })
                }
                placeholder="e.g. status"
                className="w-full px-2 py-1 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-neutral-400 mb-0.5">Operator</label>
              <select
                value={action.condition.op}
                onChange={(e) =>
                  setCondition({ ...action.condition!, op: e.target.value as ConditionOp })
                }
                className="w-full px-2 py-1 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                {(Object.entries(OP_LABELS) as [ConditionOp, string][]).map(([op, label]) => (
                  <option key={op} value={op}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-neutral-400 mb-0.5">Value</label>
              <input
                type="text"
                value={action.condition.value}
                onChange={(e) =>
                  setCondition({ ...action.condition!, value: e.target.value })
                }
                placeholder="e.g. active"
                className="w-full px-2 py-1 text-xs border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Workflow Modal ───────────────────────────────────────────────────────────

interface WorkflowModalProps {
  workflow?: Workflow;
  triggerEvents: string[];
  onSave: (data: Partial<Workflow>) => Promise<void>;
  onClose: () => void;
}

function WorkflowModal({ workflow, triggerEvents, onSave, onClose }: WorkflowModalProps) {
  const isEdit = !!workflow;
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: workflow?.name ?? '',
    description: workflow?.description ?? '',
    trigger_type: workflow?.trigger_type ?? 'event',
    trigger_event: workflow?.trigger_event ?? '',
  });
  const [actions, setActions] = useState<WorkflowAction[]>(
    workflow?.actions ?? [{ action_type: 'send_email', config: {}, condition: null }]
  );

  const setField = (k: keyof typeof form) => (v: string) =>
    setForm((f) => ({ ...f, [k]: v }));

  const handleActionChange = (index: number, updated: WorkflowAction) => {
    setActions((prev) => prev.map((a, i) => (i === index ? updated : a)));
  };

  const handleActionRemove = (index: number) => {
    setActions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddAction = () => {
    setActions((prev) => [...prev, { action_type: 'send_email', config: {}, condition: null }]);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.trigger_event) return;
    setSaving(true);
    try {
      await onSave({
        id: workflow?.id,
        name: form.name.trim(),
        description: form.description.trim(),
        trigger_type: form.trigger_type,
        trigger_event: form.trigger_event,
        actions,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700 flex-shrink-0">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
            {isEdit ? 'Edit Workflow' : 'New Workflow'}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* Name */}
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Workflow Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setField('name')(e.target.value)}
              placeholder="e.g. Welcome new volunteer"
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Description
            </label>
            <textarea
              value={form.description}
              onChange={(e) => setField('description')(e.target.value)}
              rows={2}
              placeholder="What does this workflow do?"
              className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
            />
          </div>

          {/* Trigger */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                Trigger Type
              </label>
              <select
                value={form.trigger_type}
                disabled
                className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-neutral-50 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 cursor-not-allowed"
              >
                <option value="event">Event</option>
              </select>
              <p className="text-[10px] text-neutral-400 mt-0.5">Only event triggers are supported.</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                Trigger Event <span className="text-red-500">*</span>
              </label>
              <select
                value={form.trigger_event}
                onChange={(e) => setField('trigger_event')(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="">— Select event —</option>
                {triggerEvents.map((ev) => (
                  <option key={ev} value={ev}>{ev}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Actions */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wide">
                Actions ({actions.length})
              </label>
              <button
                type="button"
                onClick={handleAddAction}
                className="flex items-center gap-1 text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline"
              >
                <PlusCircle className="w-3.5 h-3.5" /> Add action
              </button>
            </div>
            {actions.length === 0 && (
              <p className="text-xs text-neutral-400 dark:text-neutral-500 italic">
                No actions yet. Add at least one action.
              </p>
            )}
            <div className="space-y-3">
              {actions.map((action, i) => (
                <ActionConfigEditor
                  key={i}
                  action={action}
                  index={i}
                  onChange={handleActionChange}
                  onRemove={handleActionRemove}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 pb-6 flex-shrink-0">
          <Button variant="secondary" onClick={onClose} className="flex-1">
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={!form.name.trim() || !form.trigger_event || actions.length === 0 || saving}
            className="flex-1 gap-2"
          >
            <Check className="w-4 h-4" />
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create workflow'}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Run History Panel ────────────────────────────────────────────────────────

interface RunHistoryPanelProps {
  workflow: Workflow;
  onClose: () => void;
}

function RunHistoryPanel({ workflow, onClose }: RunHistoryPanelProps) {
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedRun, setExpandedRun] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    api
      .get<WorkflowRun[]>(`/workflows/${workflow.id}/runs`)
      .then((data) => {
        setRuns(data ?? []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load run history.');
        setLoading(false);
      });
  }, [workflow.id]);

  const statusBadge = (status: WorkflowRun['status']) => {
    const map = {
      success: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300',
      failure: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300',
      partial: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300',
    };
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${map[status]}`}>
        {status === 'success' && <CheckCircle className="w-3 h-3" />}
        {status === 'failure' && <AlertCircle className="w-3 h-3" />}
        {status === 'partial' && <Clock className="w-3 h-3" />}
        {status}
      </span>
    );
  };

  const actionStatusBadge = (status: WorkflowRun['action_logs'][0]['status']) => {
    const map = {
      success: 'text-green-600 dark:text-green-400',
      failure: 'text-red-600 dark:text-red-400',
      skipped: 'text-neutral-400',
    };
    return (
      <span className={`text-[11px] font-semibold ${map[status]}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end bg-black/30 backdrop-blur-sm">
      <div className="w-full sm:w-[480px] sm:h-full bg-white dark:bg-neutral-900 sm:rounded-none rounded-t-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-700 flex-shrink-0">
          <div>
            <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">Run History</h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate max-w-[280px]">
              {workflow.name}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading && (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="w-6 h-6 text-primary-500 animate-spin" />
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-700 dark:text-red-400">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}
          {!loading && !error && runs.length === 0 && (
            <div className="text-center py-10 text-neutral-400 dark:text-neutral-500">
              <Play className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No runs yet.</p>
              <p className="text-xs mt-1">This workflow hasn&apos;t been triggered.</p>
            </div>
          )}
          {!loading &&
            runs.map((run) => (
              <div
                key={run.id}
                className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedRun(expandedRun === run.id ? null : run.id)
                  }
                  className="w-full flex items-center justify-between px-4 py-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors text-left"
                >
                  <div className="flex items-center gap-2">
                    {statusBadge(run.status)}
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">
                      {new Date(run.triggered_at).toLocaleString()}
                    </span>
                  </div>
                  {expandedRun === run.id ? (
                    <ChevronDown className="w-4 h-4 text-neutral-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-neutral-400" />
                  )}
                </button>

                {expandedRun === run.id && run.action_logs.length > 0 && (
                  <div className="border-t border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/60 px-4 py-3 space-y-2">
                    {run.action_logs.map((log, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-neutral-200 dark:bg-neutral-700 text-[9px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                          {i + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                              {log.action_type}
                            </span>
                            {actionStatusBadge(log.status)}
                          </div>
                          {log.message && (
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                              {log.message}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function WorkflowsPage() {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [metaOptions, setMetaOptions] = useState<MetaOptions>({ trigger_events: [], action_types: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingWorkflow, setEditingWorkflow] = useState<Workflow | undefined>(undefined);
  const [runHistoryWorkflow, setRunHistoryWorkflow] = useState<Workflow | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wf, meta] = await Promise.all([
        api.get<Workflow[]>('/workflows'),
        api.get<MetaOptions>('/workflows/meta/options'),
      ]);
      setWorkflows(wf ?? []);
      setMetaOptions(meta ?? { trigger_events: [], action_types: [] });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load workflows.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (data: Partial<Workflow>) => {
    if (data.id) {
      await api.put<Workflow>(`/workflows/${data.id}`, data);
    } else {
      await api.post<Workflow>('/workflows', data);
    }
    setModalOpen(false);
    setEditingWorkflow(undefined);
    await load();
  };

  const handleToggle = async (wf: Workflow) => {
    setTogglingId(wf.id);
    try {
      await api.patch(`/workflows/${wf.id}/toggle`, {});
      setWorkflows((prev) =>
        prev.map((w) => (w.id === wf.id ? { ...w, is_active: !w.is_active } : w))
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (wf: Workflow) => {
    if (!window.confirm(`Delete workflow "${wf.name}"? This cannot be undone.`)) return;
    setDeletingId(wf.id);
    try {
      await api.delete(`/workflows/${wf.id}`);
      setWorkflows((prev) => prev.filter((w) => w.id !== wf.id));
    } finally {
      setDeletingId(null);
    }
  };

  const openCreate = () => {
    setEditingWorkflow(undefined);
    setModalOpen(true);
  };

  const openEdit = (wf: Workflow) => {
    setEditingWorkflow(wf);
    setModalOpen(true);
  };

  return (
    <>
      <Head>
        <title>Workflow Automation — VolunteerFlow</title>
      </Head>

      <Layout>
        <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
          {/* ── Header ── */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center flex-shrink-0">
                <Zap className="w-5 h-5 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 leading-tight">
                  Workflow Automation
                </h1>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Build trigger-based automations for your volunteer program.
                </p>
              </div>
            </div>
            <Button onClick={openCreate} className="gap-2">
              <Plus className="w-4 h-4" /> New Workflow
            </Button>
          </div>

          {/* ── Plan Gate ── */}
          <PlanGate feature="workflow_automation" mode="blur">
            <div className="space-y-4">
              {/* Error */}
              {error && (
                <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-700 dark:text-red-400">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  {error}
                  <button
                    onClick={load}
                    className="ml-auto text-xs font-semibold underline hover:no-underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Loading */}
              {loading && (
                <Card className="p-10 flex items-center justify-center gap-3">
                  <Loader2 className="w-6 h-6 text-primary-500 animate-spin" />
                  <span className="text-sm text-neutral-500 dark:text-neutral-400">Loading workflows…</span>
                </Card>
              )}

              {/* Workflow Table */}
              {!loading && (
                <Card>
                  {workflows.length === 0 ? (
                    /* Empty state */
                    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                      <div className="w-14 h-14 rounded-2xl bg-primary-50 dark:bg-primary-900/30 flex items-center justify-center mb-4">
                        <Zap className="w-7 h-7 text-primary-400" />
                      </div>
                      <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 mb-1">
                        No workflows yet
                      </h3>
                      <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-5 max-w-sm">
                        Automate repetitive tasks — send welcome emails, assign badges, update records — all triggered by events in your program.
                      </p>
                      <Button onClick={openCreate} className="gap-2">
                        <Plus className="w-4 h-4" /> Create your first workflow
                      </Button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-neutral-200 dark:border-neutral-700">
                            <th className="text-left px-5 py-3 text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                              Name
                            </th>
                            <th className="text-left px-4 py-3 text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                              Trigger
                            </th>
                            <th className="text-center px-4 py-3 text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                              Actions
                            </th>
                            <th className="text-center px-4 py-3 text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                              Runs
                            </th>
                            <th className="text-center px-4 py-3 text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                              Failures
                            </th>
                            <th className="text-center px-4 py-3 text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                              Status
                            </th>
                            <th className="px-4 py-3" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                          {workflows.map((wf) => (
                            <tr
                              key={wf.id}
                              className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors group"
                            >
                              {/* Name */}
                              <td className="px-5 py-3.5">
                                <button
                                  type="button"
                                  onClick={() => setRunHistoryWorkflow(wf)}
                                  className="text-left"
                                >
                                  <p className="font-semibold text-neutral-900 dark:text-neutral-100 group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
                                    {wf.name}
                                  </p>
                                  {wf.description && (
                                    <p className="text-xs text-neutral-400 dark:text-neutral-500 truncate max-w-[200px] mt-0.5">
                                      {wf.description}
                                    </p>
                                  )}
                                </button>
                              </td>

                              {/* Trigger */}
                              <td className="px-4 py-3.5">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                                  <Zap className="w-3 h-3 text-primary-500" />
                                  {wf.trigger_event || wf.trigger_type}
                                </span>
                              </td>

                              {/* Action count */}
                              <td className="px-4 py-3.5 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {wf.actions.slice(0, 3).map((a, i) => (
                                    <span
                                      key={i}
                                      title={ACTION_TYPE_LABELS[a.action_type]}
                                      className="w-6 h-6 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-500 dark:text-neutral-400"
                                    >
                                      {ACTION_TYPE_ICONS[a.action_type]}
                                    </span>
                                  ))}
                                  {wf.actions.length > 3 && (
                                    <span className="text-xs text-neutral-400">
                                      +{wf.actions.length - 3}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Runs */}
                              <td className="px-4 py-3.5 text-center">
                                <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                                  {(wf.run_count ?? 0).toLocaleString()}
                                </span>
                              </td>

                              {/* Failures */}
                              <td className="px-4 py-3.5 text-center">
                                <span
                                  className={`text-sm font-semibold ${
                                    (wf.failure_count ?? 0) > 0
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-neutral-400'
                                  }`}
                                >
                                  {(wf.failure_count ?? 0).toLocaleString()}
                                </span>
                              </td>

                              {/* Status toggle */}
                              <td className="px-4 py-3.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleToggle(wf)}
                                  disabled={togglingId === wf.id}
                                  title={wf.is_active ? 'Deactivate' : 'Activate'}
                                  className="inline-flex items-center justify-center text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400 disabled:opacity-50 transition-colors"
                                >
                                  {togglingId === wf.id ? (
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                  ) : wf.is_active ? (
                                    <ToggleRight className="w-6 h-6 text-green-500" />
                                  ) : (
                                    <ToggleLeft className="w-6 h-6 text-neutral-400" />
                                  )}
                                </button>
                              </td>

                              {/* Actions */}
                              <td className="px-4 py-3.5">
                                <div className="flex items-center gap-1 justify-end">
                                  <button
                                    type="button"
                                    onClick={() => openEdit(wf)}
                                    title="Edit"
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-colors"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(wf)}
                                    disabled={deletingId === wf.id}
                                    title="Delete"
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50"
                                  >
                                    {deletingId === wf.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              )}
            </div>
          </PlanGate>
        </div>
      </Layout>

      {/* ── Create / Edit Modal ── */}
      {modalOpen && (
        <WorkflowModal
          workflow={editingWorkflow}
          triggerEvents={metaOptions.trigger_events}
          onSave={handleSave}
          onClose={() => {
            setModalOpen(false);
            setEditingWorkflow(undefined);
          }}
        />
      )}

      {/* ── Run History Panel ── */}
      {runHistoryWorkflow && (
        <RunHistoryPanel
          workflow={runHistoryWorkflow}
          onClose={() => setRunHistoryWorkflow(null)}
        />
      )}
    </>
  );
}
