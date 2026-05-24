import React, { useState } from 'react';
import type { WorkflowAction, ActionType } from '../../hooks/useAutomations';
import { ACTION_META } from '../../hooks/useAutomations';

// ── Action config forms ───────────────────────────────────────────────────────

const VAR_HELP = (
  <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
    Variables: <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">{'{{volunteer_name}}'}</code>{' '}
    <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">{'{{event_title}}'}</code>{' '}
    <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">{'{{event_date}}'}</code>{' '}
    <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">{'{{org_name}}'}</code>{' '}
    <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">{'{{shift_time}}'}</code>
  </p>
);

function RecipientSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select
      value={value || 'volunteer'}
      onChange={(e) => onChange(e.target.value)}
      className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
    >
      <option value="volunteer">Volunteer (who triggered this)</option>
      <option value="admin">Primary admin</option>
      <option value="custom">Custom address…</option>
    </select>
  );
}

interface ActionFormProps {
  config: Record<string, unknown>;
  onChange: (patch: Record<string, unknown>) => void;
}

function EmailActionForm({ config, onChange }: ActionFormProps) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Send to</label>
        <RecipientSelect
          value={String(config.to || 'volunteer')}
          onChange={(v) => onChange({ ...config, to: v })}
        />
        {config.to === 'custom' && (
          <input
            type="email"
            value={String(config.custom_email || '')}
            onChange={(e) => onChange({ ...config, custom_email: e.target.value })}
            placeholder="recipient@example.com"
            className="mt-2 w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        )}
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Subject</label>
        <input
          type="text"
          value={String(config.subject || '')}
          onChange={(e) => onChange({ ...config, subject: e.target.value })}
          placeholder="e.g. Thanks for signing up, {{volunteer_name}}!"
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Body</label>
        <textarea
          value={String(config.body || '')}
          onChange={(e) => onChange({ ...config, body: e.target.value })}
          placeholder="Hi {{volunteer_name}}, you're signed up for {{event_title}}…"
          rows={5}
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
        />
        {VAR_HELP}
      </div>
    </div>
  );
}

function SmsActionForm({ config, onChange }: ActionFormProps) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Send to</label>
        <RecipientSelect
          value={String(config.to || 'volunteer')}
          onChange={(v) => onChange({ ...config, to: v })}
        />
        {config.to === 'custom' && (
          <input
            type="tel"
            value={String(config.custom_phone || '')}
            onChange={(e) => onChange({ ...config, custom_phone: e.target.value })}
            placeholder="+12125551234"
            className="mt-2 w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
          />
        )}
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">
          Message <span className="text-gray-400 dark:text-gray-500 font-normal">(max 160 chars recommended)</span>
        </label>
        <textarea
          value={String(config.body || '')}
          onChange={(e) => onChange({ ...config, body: e.target.value })}
          placeholder="{{org_name}}: Thanks for signing up for {{event_title}} on {{event_date}}!"
          rows={3}
          maxLength={320}
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
        />
        <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">{String(config.body || '').length}/320 chars {VAR_HELP.props.children}</p>
      </div>
    </div>
  );
}

function PushActionForm({ config, onChange }: ActionFormProps) {
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Title</label>
        <input
          type="text"
          value={String(config.title || '')}
          onChange={(e) => onChange({ ...config, title: e.target.value })}
          placeholder="e.g. You're signed up!"
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Body</label>
        <textarea
          value={String(config.body || '')}
          onChange={(e) => onChange({ ...config, body: e.target.value })}
          placeholder="{{event_title}} on {{event_date}} at {{event_location}}"
          rows={2}
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
        />
        {VAR_HELP}
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Link on tap (optional)</label>
        <input
          type="text"
          value={String(config.url || '')}
          onChange={(e) => onChange({ ...config, url: e.target.value })}
          placeholder="/schedule"
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>
    </div>
  );
}

function NotifyAdminForm({ config, onChange }: ActionFormProps) {
  const channels = (config.channels as string[] | undefined) || ['email'];
  function toggleChannel(ch: string) {
    const next = channels.includes(ch)
      ? channels.filter((c) => c !== ch)
      : [...channels, ch];
    onChange({ ...config, channels: next });
  }
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Subject</label>
        <input
          type="text"
          value={String(config.subject || '')}
          onChange={(e) => onChange({ ...config, subject: e.target.value })}
          placeholder="e.g. ⚠️ No-show: {{volunteer_name}}"
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Message</label>
        <textarea
          value={String(config.message || '')}
          onChange={(e) => onChange({ ...config, message: e.target.value })}
          placeholder="{{volunteer_name}} ({{volunteer_email}}) missed {{event_title}} on {{event_date}}."
          rows={4}
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
        />
        {VAR_HELP}
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-2">Channels</label>
        <div className="flex gap-3">
          {['email', 'sms'].map((ch) => (
            <label key={ch} className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={channels.includes(ch)}
                onChange={() => toggleChannel(ch)}
                className="rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500"
              />
              {ch === 'email' ? '📧 Email' : '💬 SMS'}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

function UpdateStatusForm({ config, onChange }: ActionFormProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Set volunteer status to</label>
      <select
        value={String(config.status || '')}
        onChange={(e) => onChange({ ...config, status: e.target.value })}
        className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
      >
        <option value="">Select status…</option>
        {['active', 'inactive', 'pending', 'rejected', 'archived'].map((s) => (
          <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
        ))}
      </select>
    </div>
  );
}

function UpdateTagsForm({ config, onChange }: ActionFormProps) {
  const add    = ((config.add    as string[] | undefined) || []).join(', ');
  const remove = ((config.remove as string[] | undefined) || []).join(', ');
  function parseTags(s: string) { return s.split(',').map((t) => t.trim()).filter(Boolean); }
  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Add tags (comma-separated)</label>
        <input
          type="text"
          value={add}
          onChange={(e) => onChange({ ...config, add: parseTags(e.target.value) })}
          placeholder="e.g. milestone-100h, experienced"
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Remove tags (comma-separated)</label>
        <input
          type="text"
          value={remove}
          onChange={(e) => onChange({ ...config, remove: parseTags(e.target.value) })}
          placeholder="e.g. needs-training"
          className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>
    </div>
  );
}

function TriggerWorkflowForm({ config, onChange }: ActionFormProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Target workflow ID</label>
      <input
        type="text"
        value={String(config.workflow_id || '')}
        onChange={(e) => onChange({ ...config, workflow_id: e.target.value })}
        placeholder="Paste workflow ID from the automations list"
        className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none font-mono"
      />
      <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
        Max chain depth is 3 to prevent infinite loops.
      </p>
    </div>
  );
}

function LogNoteForm({ config, onChange }: ActionFormProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-300 mb-1">Note (appears in execution log)</label>
      <input
        type="text"
        value={String(config.note || '')}
        onChange={(e) => onChange({ ...config, note: e.target.value })}
        placeholder="e.g. Workflow fired for {{volunteer_name}}"
        className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
      />
    </div>
  );
}

const ACTION_FORMS: Record<ActionType, React.FC<ActionFormProps>> = {
  send_email:              EmailActionForm,
  send_sms:                SmsActionForm,
  send_push:               PushActionForm,
  notify_admin:            NotifyAdminForm,
  update_volunteer_status: UpdateStatusForm,
  update_volunteer_tags:   UpdateTagsForm,
  trigger_workflow:        TriggerWorkflowForm,
  log_note:                LogNoteForm,
};

// ── Main ActionBuilder ────────────────────────────────────────────────────────

interface Props {
  actions: WorkflowAction[];
  onChange: (actions: WorkflowAction[]) => void;
}

function newAction(type: ActionType = 'send_email', order: number = 1): WorkflowAction {
  return {
    id:     `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    order,
    type,
    config: {},
  };
}

const ACTION_TYPE_OPTIONS = (Object.keys(ACTION_META) as ActionType[]).map((k) => ({
  value: k,
  label: ACTION_META[k].label,
  icon:  ACTION_META[k].icon,
}));

export default function ActionBuilder({ actions, onChange }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(actions.map((a) => a.id)),
  );

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function addAction() {
    const a = newAction('send_email', actions.length + 1);
    onChange([...actions, a]);
    setExpanded((prev) => new Set(Array.from(prev).concat(a.id)));
  }

  function removeAction(id: string) {
    const updated = actions
      .filter((a) => a.id !== id)
      .map((a, i) => ({ ...a, order: i + 1 }));
    onChange(updated);
  }

  function updateAction(id: string, patch: Partial<WorkflowAction>) {
    onChange(
      actions.map((a) => {
        if (a.id !== id) return a;
        const updated = { ...a, ...patch };
        if (patch.type && patch.type !== a.type) {
          updated.config = {}; // reset config on type change
        }
        return updated;
      }),
    );
  }

  function moveUp(idx: number) {
    if (idx === 0) return;
    const arr  = [...actions];
    [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
    onChange(arr.map((a, i) => ({ ...a, order: i + 1 })));
  }

  function moveDown(idx: number) {
    if (idx === actions.length - 1) return;
    const arr  = [...actions];
    [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
    onChange(arr.map((a, i) => ({ ...a, order: i + 1 })));
  }

  return (
    <div className="space-y-3">
      {actions.length === 0 && (
        <div className="text-sm text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-xl p-5 text-center">
          No actions yet — add at least one action to complete the workflow.
        </div>
      )}

      {actions.map((action, idx) => {
        const meta     = ACTION_META[action.type];
        const isOpen   = expanded.has(action.id);
        const FormComp = ACTION_FORMS[action.type];

        return (
          <div key={action.id} className="border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-900 overflow-hidden">
            {/* Header */}
            <div className="flex items-center gap-3 px-4 py-3 bg-gray-50 dark:bg-gray-800 border-b border-gray-100 dark:border-gray-700">
              {/* Step badge */}
              <span className="flex-shrink-0 h-6 w-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                {idx + 1}
              </span>

              {/* Type selector */}
              <span className="flex-shrink-0 text-base">{meta?.icon}</span>
              <select
                value={action.type}
                onChange={(e) => updateAction(action.id, { type: e.target.value as ActionType })}
                className="flex-1 text-sm font-medium text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 bg-white dark:bg-gray-900 focus:ring-2 focus:ring-blue-500 outline-none"
              >
                {ACTION_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.icon} {o.label}</option>
                ))}
              </select>

              {/* Reorder */}
              <div className="flex gap-0.5">
                <button
                  type="button"
                  onClick={() => moveUp(idx)}
                  disabled={idx === 0}
                  className="p-1 text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 disabled:opacity-30 rounded transition"
                  title="Move up"
                >
                  <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => moveDown(idx)}
                  disabled={idx === actions.length - 1}
                  className="p-1 text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 disabled:opacity-30 rounded transition"
                  title="Move down"
                >
                  <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
              </div>

              {/* Expand toggle */}
              <button
                type="button"
                onClick={() => toggleExpand(action.id)}
                className="p-1 text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 rounded transition"
              >
                <svg className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* Remove */}
              <button
                type="button"
                onClick={() => removeAction(action.id)}
                className="p-1 text-gray-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 rounded transition"
                title="Remove action"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Config form */}
            {isOpen && (
              <div className="px-4 py-4">
                {FormComp && (
                  <FormComp
                    config={action.config}
                    onChange={(config) => updateAction(action.id, { config })}
                  />
                )}
              </div>
            )}
          </div>
        );
      })}

      <button
        type="button"
        onClick={addAction}
        className="flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 transition"
      >
        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        Add action
      </button>
    </div>
  );
}
