import React from 'react';
import { formatDistanceToNow } from 'date-fns';
import type { Workflow } from '../../hooks/useAutomations';
import { TRIGGER_META } from '../../hooks/useAutomations';

interface Props {
  workflow: Workflow;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
  onViewLogs: (id: string) => void;
  toggling?: boolean;
  deleting?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  blue:   'bg-blue-100 text-blue-700',
  red:    'bg-red-100 text-red-700',
  green:  'bg-green-100 text-green-700',
  orange: 'bg-orange-100 text-orange-700',
  purple: 'bg-purple-100 text-purple-700',
  yellow: 'bg-yellow-100 text-yellow-700',
  indigo: 'bg-indigo-100 text-indigo-700',
};

export default function WorkflowCard({
  workflow, onToggle, onDelete, onEdit, onViewLogs, toggling, deleting,
}: Props) {
  const meta = TRIGGER_META[workflow.triggerType];
  const colorClass = STATUS_COLORS[meta?.color ?? 'blue'];

  function handleDelete() {
    if (window.confirm(`Delete workflow "${workflow.name}"? This cannot be undone.`)) {
      onDelete(workflow.id);
    }
  }

  return (
    <div className={`bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 rounded-xl border shadow-sm p-5 transition-opacity ${deleting ? 'opacity-50' : ''}`}>
      <div className="flex items-start justify-between gap-4">
        {/* Left: trigger badge + name */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${colorClass}`}>
              <span>{meta?.icon}</span>
              {meta?.label}
            </span>
            <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${workflow.isActive ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${workflow.isActive ? 'bg-green-500' : 'bg-gray-400'}`} />
              {workflow.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-gray-100 truncate">{workflow.name}</h3>
          {workflow.description && (
            <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400 line-clamp-1">{workflow.description}</p>
          )}
          <div className="mt-2 flex items-center gap-4 text-xs text-gray-400 dark:text-gray-500">
            <span>{workflow.conditions.length} condition{workflow.conditions.length !== 1 ? 's' : ''}</span>
            <span>·</span>
            <span>{workflow.actions.length} action{workflow.actions.length !== 1 ? 's' : ''}</span>
            <span>·</span>
            <span>{workflow.executionCount} run{workflow.executionCount !== 1 ? 's' : ''}</span>
            {workflow.lastExecutedAt && (
              <>
                <span>·</span>
                <span>Last ran {formatDistanceToNow(new Date(workflow.lastExecutedAt), { addSuffix: true })}</span>
              </>
            )}
          </div>
        </div>

        {/* Right: actions */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Toggle */}
          <button
            onClick={() => onToggle(workflow.id)}
            disabled={toggling}
            title={workflow.isActive ? 'Pause workflow' : 'Activate workflow'}
            className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${workflow.isActive ? 'bg-green-500' : 'bg-gray-200 dark:bg-gray-700'} disabled:opacity-50`}
          >
            <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition-transform ${workflow.isActive ? 'translate-x-4' : 'translate-x-0'}`} />
          </button>

          <button
            onClick={() => onViewLogs(workflow.id)}
            title="View execution logs"
            className="p-1.5 text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          </button>

          <button
            onClick={() => onEdit(workflow.id)}
            title="Edit workflow"
            className="p-1.5 text-gray-400 dark:text-gray-500 hover:text-blue-600 dark:hover:text-blue-400 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-900/30 transition"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>

          <button
            onClick={handleDelete}
            disabled={deleting}
            title="Delete workflow"
            className="p-1.5 text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/30 transition disabled:opacity-50"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
