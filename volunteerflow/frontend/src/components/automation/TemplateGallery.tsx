import React from 'react';
import type { WorkflowTemplate } from '../../hooks/useAutomations';
import { TRIGGER_META } from '../../hooks/useAutomations';

interface Props {
  templates: WorkflowTemplate[];
  onUse: (templateId: string) => void;
  loading?: boolean;
  usingId?: string | null;
}

const CATEGORY_COLORS: Record<string, string> = {
  Onboarding:  'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
  Operations:  'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300',
  Engagement:  'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  Recognition: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
};

export default function TemplateGallery({ templates, onUse, loading, usingId }: Props) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-40 bg-gray-100 dark:bg-gray-800 rounded-xl animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {templates.map((tpl) => {
        const triggerMeta = TRIGGER_META[tpl.triggerType];
        const catColor    = CATEGORY_COLORS[tpl.category] || 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
        const isUsing     = usingId === tpl.id;

        return (
          <div
            key={tpl.id}
            className="flex flex-col bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-4 hover:border-blue-300 dark:hover:border-blue-600 hover:shadow-sm transition-all"
          >
            {/* Icon + category */}
            <div className="flex items-start justify-between mb-3">
              <span className="text-3xl">{tpl.icon}</span>
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${catColor}`}>
                {tpl.category}
              </span>
            </div>

            {/* Name */}
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 text-sm leading-snug mb-1">
              {tpl.name}
            </h3>

            {/* Description */}
            <p className="text-xs text-gray-500 dark:text-gray-400 flex-1 leading-relaxed mb-3">
              {tpl.description}
            </p>

            {/* Trigger badge */}
            <div className="mb-3">
              <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full">
                {triggerMeta?.icon} {triggerMeta?.label}
              </span>
            </div>

            {/* Stats row */}
            <div className="flex items-center justify-between text-xs text-gray-400 dark:text-gray-500 mb-3">
              <span>{tpl.conditions.length} condition{tpl.conditions.length !== 1 ? 's' : ''}</span>
              <span>·</span>
              <span>{tpl.actions.length} action{tpl.actions.length !== 1 ? 's' : ''}</span>
            </div>

            {/* Use button */}
            <button
              onClick={() => onUse(tpl.id)}
              disabled={isUsing}
              className="w-full py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isUsing ? (
                <span className="flex items-center justify-center gap-1.5">
                  <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Creating…
                </span>
              ) : (
                'Use template'
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
