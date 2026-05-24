import React from 'react';
import type { Conflict } from '../../hooks/useScheduling';
import { AlertTriangle, Clock, Shield } from 'lucide-react';

interface Props {
  conflicts: Conflict[];
  compact?:  boolean;
}

const ICON: Record<Conflict['type'], React.ReactNode> = {
  double_booking:       <Clock className="h-3.5 w-3.5" />,
  availability_mismatch: <AlertTriangle className="h-3.5 w-3.5" />,
  missing_cert:         <Shield className="h-3.5 w-3.5" />,
};

export default function ConflictBadge({ conflicts, compact = false }: Props) {
  if (!conflicts?.length) return null;

  if (compact) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/40 px-1.5 py-0.5 rounded-full">
        <AlertTriangle className="h-3 w-3" />
        {conflicts.length} conflict{conflicts.length !== 1 ? 's' : ''}
      </span>
    );
  }

  return (
    <div className="space-y-1.5 mt-2">
      {conflicts.map((c, i) => (
        <div key={i} className="flex items-start gap-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
          <span className="mt-0.5 shrink-0 text-red-500 dark:text-red-400">{ICON[c.type] ?? <AlertTriangle className="h-3.5 w-3.5" />}</span>
          <span>{c.description}</span>
        </div>
      ))}
    </div>
  );
}
