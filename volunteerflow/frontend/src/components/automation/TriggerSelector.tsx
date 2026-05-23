import React from 'react';
import type { TriggerType } from '../../hooks/useAutomations';
import { TRIGGER_META } from '../../hooks/useAutomations';

const COLOR_BORDER: Record<string, string> = {
  blue:   'border-blue-500 bg-blue-50 dark:bg-blue-950/40',
  red:    'border-red-500 bg-red-50 dark:bg-red-950/40',
  green:  'border-green-500 bg-green-50 dark:bg-green-950/40',
  orange: 'border-orange-500 bg-orange-50 dark:bg-orange-950/40',
  purple: 'border-purple-500 bg-purple-50 dark:bg-purple-950/40',
  yellow: 'border-yellow-500 bg-yellow-50 dark:bg-yellow-950/40',
  indigo: 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40',
};
const COLOR_ICON: Record<string, string> = {
  blue:   'bg-blue-100 dark:bg-blue-900/40',
  red:    'bg-red-100 dark:bg-red-900/40',
  green:  'bg-green-100 dark:bg-green-900/40',
  orange: 'bg-orange-100 dark:bg-orange-900/40',
  purple: 'bg-purple-100 dark:bg-purple-900/40',
  yellow: 'bg-yellow-100 dark:bg-yellow-900/40',
  indigo: 'bg-indigo-100 dark:bg-indigo-900/40',
};

interface Props {
  value: TriggerType | '';
  onChange: (v: TriggerType) => void;
}

export default function TriggerSelector({ value, onChange }: Props) {
  const triggers = Object.entries(TRIGGER_META) as [TriggerType, typeof TRIGGER_META[TriggerType]][];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {triggers.map(([type, meta]) => {
        const selected = value === type;
        const border   = selected ? COLOR_BORDER[meta.color] : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-gray-300 dark:hover:border-gray-600';
        const iconBg   = COLOR_ICON[meta.color];
        return (
          <button
            key={type}
            type="button"
            onClick={() => onChange(type)}
            className={`flex items-start gap-3 text-left p-4 rounded-xl border-2 transition-all ${border}`}
          >
            <span className={`flex-shrink-0 h-9 w-9 rounded-lg flex items-center justify-center text-lg ${iconBg}`}>
              {meta.icon}
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-gray-900 dark:text-gray-100">{meta.label}</span>
              <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5 leading-relaxed">{meta.description}</span>
            </span>
            {selected && (
              <svg className="flex-shrink-0 h-5 w-5 text-green-500 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
}
