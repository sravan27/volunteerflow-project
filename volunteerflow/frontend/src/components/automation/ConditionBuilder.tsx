import React from 'react';
import type { WorkflowCondition, ConditionType } from '../../hooks/useAutomations';

// ── Condition config ──────────────────────────────────────────────────────────

interface ConditionDef {
  label: string;
  operators: { value: string; label: string }[];
  valuePlaceholder: string;
  valueType: 'text' | 'select';
  valueOptions?: { value: string; label: string }[];
}

const CONDITION_DEFS: Record<ConditionType, ConditionDef> = {
  volunteer_status: {
    label: 'Volunteer status',
    operators: [
      { value: 'equals',     label: 'is' },
      { value: 'not_equals', label: 'is not' },
    ],
    valuePlaceholder: 'e.g. active',
    valueType: 'select',
    valueOptions: [
      { value: 'active',   label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
      { value: 'pending',  label: 'Pending' },
      { value: 'rejected', label: 'Rejected' },
    ],
  },
  volunteer_tags: {
    label: 'Volunteer tag',
    operators: [
      { value: 'contains',     label: 'contains' },
      { value: 'not_contains', label: 'does not contain' },
    ],
    valuePlaceholder: 'e.g. experienced',
    valueType: 'text',
  },
  event_category: {
    label: 'Event category',
    operators: [
      { value: 'equals',     label: 'is' },
      { value: 'not_equals', label: 'is not' },
    ],
    valuePlaceholder: 'e.g. Community',
    valueType: 'text',
  },
  event_location: {
    label: 'Event location',
    operators: [
      { value: 'contains',   label: 'contains' },
      { value: 'not_equals', label: 'does not contain' },
    ],
    valuePlaceholder: 'e.g. Downtown',
    valueType: 'text',
  },
  event_program: {
    label: 'Event program',
    operators: [{ value: 'equals', label: 'is' }],
    valuePlaceholder: 'Program ID',
    valueType: 'text',
  },
  event_tags: {
    label: 'Event tag',
    operators: [
      { value: 'contains',     label: 'contains' },
      { value: 'not_contains', label: 'does not contain' },
    ],
    valuePlaceholder: 'e.g. outdoors',
    valueType: 'text',
  },
  signup_status: {
    label: 'Signup status',
    operators: [{ value: 'equals', label: 'is' }],
    valuePlaceholder: 'APPROVED',
    valueType: 'select',
    valueOptions: [
      { value: 'APPROVED',   label: 'Approved' },
      { value: 'WAITLISTED', label: 'Waitlisted' },
      { value: 'PENDING',    label: 'Pending' },
    ],
  },
  hours_gte: {
    label: 'Total hours ≥',
    operators: [{ value: 'gte', label: '≥' }],
    valuePlaceholder: 'e.g. 100',
    valueType: 'text',
  },
  hours_lte: {
    label: 'Total hours ≤',
    operators: [{ value: 'lte', label: '≤' }],
    valuePlaceholder: 'e.g. 50',
    valueType: 'text',
  },
};

const CONDITION_TYPE_OPTIONS = Object.entries(CONDITION_DEFS).map(([k, v]) => ({
  value: k as ConditionType,
  label: v.label,
}));

// ── Component ─────────────────────────────────────────────────────────────────

interface Props {
  conditions: WorkflowCondition[];
  onChange: (conditions: WorkflowCondition[]) => void;
}

function newCondition(): WorkflowCondition {
  return {
    id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: 'volunteer_status',
    operator: 'equals',
    value: '',
  };
}

export default function ConditionBuilder({ conditions, onChange }: Props) {
  function addCondition() {
    onChange([...conditions, newCondition()]);
  }

  function removeCondition(id: string) {
    onChange(conditions.filter((c) => c.id !== id));
  }

  function updateCondition(id: string, patch: Partial<WorkflowCondition>) {
    onChange(
      conditions.map((c) => {
        if (c.id !== id) return c;
        const updated = { ...c, ...patch };
        // Reset operator/value when type changes
        if (patch.type && patch.type !== c.type) {
          const def = CONDITION_DEFS[patch.type];
          updated.operator = def.operators[0].value;
          updated.value    = '';
        }
        return updated;
      }),
    );
  }

  return (
    <div className="space-y-3">
      {conditions.length === 0 && (
        <div className="text-sm text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 border border-dashed border-gray-300 dark:border-gray-600 rounded-xl p-5 text-center">
          No conditions — this workflow will run for <strong>all</strong> matching triggers.
          <br />
          <span className="text-xs text-gray-400 dark:text-gray-500">Add conditions to filter when this workflow fires.</span>
        </div>
      )}

      {conditions.map((cond, idx) => {
        const def = CONDITION_DEFS[cond.type];
        return (
          <div key={cond.id} className="flex items-start gap-3 p-4 bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
            {/* AND badge */}
            {idx > 0 && (
              <span className="flex-shrink-0 mt-2 text-xs font-semibold text-gray-400 dark:text-gray-500 bg-gray-200 dark:bg-gray-700 px-1.5 py-0.5 rounded">
                AND
              </span>
            )}
            {idx === 0 && <span className="flex-shrink-0 mt-2 text-xs font-semibold text-gray-400 dark:text-gray-500 w-8">IF</span>}

            {/* Type select */}
            <select
              value={cond.type}
              onChange={(e) => updateCondition(cond.id, { type: e.target.value as ConditionType })}
              className="flex-shrink-0 text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1.5 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            >
              {CONDITION_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>

            {/* Operator */}
            {def.operators.length > 1 ? (
              <select
                value={cond.operator}
                onChange={(e) => updateCondition(cond.id, { operator: e.target.value })}
                className="flex-shrink-0 text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1.5 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              >
                {def.operators.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            ) : (
              <span className="flex-shrink-0 text-sm text-gray-500 mt-1.5 font-medium">
                {def.operators[0].label}
              </span>
            )}

            {/* Value */}
            <div className="flex-1">
              {def.valueType === 'select' && def.valueOptions ? (
                <select
                  value={cond.value}
                  onChange={(e) => updateCondition(cond.id, { value: e.target.value })}
                  className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1.5 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                >
                  <option value="">Select…</option>
                  {def.valueOptions.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={cond.value}
                  onChange={(e) => updateCondition(cond.id, { value: e.target.value })}
                  placeholder={def.valuePlaceholder}
                  className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-lg px-2 py-1.5 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              )}
            </div>

            {/* Remove */}
            <button
              type="button"
              onClick={() => removeCondition(cond.id)}
              className="flex-shrink-0 mt-1 p-1 text-gray-400 hover:text-red-500 rounded transition"
              title="Remove condition"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        );
      })}

      <button
        type="button"
        onClick={addCondition}
        className="flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 transition"
      >
        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        Add condition
      </button>
    </div>
  );
}
