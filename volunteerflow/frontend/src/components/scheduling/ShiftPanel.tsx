import React from 'react';
import { Clock, Users, ChevronRight, CheckCircle2, AlertCircle } from 'lucide-react';
import type { SchedulingAssignment, SchedulingSuggestion } from '../../hooks/useScheduling';
import ConfidenceBar from './ConfidenceBar';

// ── Types from the event shape (JSONB from backend) ───────────────────────────

export interface Shift {
  id:        string;
  name:      string;
  date:      string;
  startTime: string;
  endTime:   string;
  capacity:  number;
  signedUp?: number;
  role?:     string;
}

interface Props {
  shift:          Shift;
  assignments:    SchedulingAssignment[];
  suggestions:    SchedulingSuggestion[];
  selected:       boolean;
  onSelect:       (shiftId: string) => void;
  onUnassign:     (shiftId: string, volunteerId: string) => void;
}

function fillColor(assigned: number, capacity: number) {
  if (capacity === 0) return 'bg-neutral-200 dark:bg-neutral-600';
  const pct = assigned / capacity;
  if (pct >= 1)    return 'bg-success-500';
  if (pct >= 0.5)  return 'bg-primary-400';
  if (pct > 0)     return 'bg-warning-400';
  return 'bg-danger-300';
}

export default function ShiftPanel({ shift, assignments, suggestions, selected, onSelect, onUnassign }: Props) {
  const assigned      = assignments.length;
  const capacity      = shift.capacity || 0;
  const pct           = capacity > 0 ? Math.min(100, Math.round((assigned / capacity) * 100)) : 0;
  const pendingCount  = suggestions.filter((s) => s.status === 'pending').length;
  const isFull        = assigned >= capacity && capacity > 0;

  return (
    <div
      onClick={() => onSelect(shift.id)}
      className={`rounded-xl border-2 transition-all cursor-pointer ${
        selected
          ? 'border-primary-500 shadow-lg bg-primary-50/50 dark:bg-primary-900/20'
          : 'border-neutral-200 dark:border-neutral-700 hover:border-primary-300 dark:hover:border-primary-700 hover:bg-neutral-50 dark:hover:bg-neutral-800'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between p-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-neutral-900 dark:text-neutral-100 text-sm">{shift.name}</h3>
            {shift.role && (
              <span className="text-[10px] bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 px-1.5 py-0.5 rounded-full border border-neutral-200 dark:border-neutral-600">
                {shift.role}
              </span>
            )}
            {isFull && (
              <span className="text-[10px] font-semibold text-success-700 dark:text-success-400 bg-success-100 dark:bg-success-900/30 px-1.5 py-0.5 rounded-full">
                Full
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 mt-1 text-xs text-neutral-600 dark:text-neutral-400">
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {shift.date} {shift.startTime && `· ${shift.startTime}–${shift.endTime}`}
            </span>
            <span className="flex items-center gap-1 font-medium">
              <Users className="h-3.5 w-3.5" />
              {assigned}/{capacity}
            </span>
          </div>

          {/* Fill bar */}
          <div className="mt-2 flex items-center gap-2">
            <div className="flex-1 bg-neutral-200 dark:bg-neutral-600 rounded-full h-2.5 overflow-hidden">
              <div
                className={`h-2.5 rounded-full transition-all ${fillColor(assigned, capacity)}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-xs tabular-nums font-medium text-neutral-600 dark:text-neutral-300 w-9 text-right">{pct}%</span>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-3 shrink-0">
          {pendingCount > 0 && (
            <span className="text-[10px] font-semibold text-primary-700 dark:text-primary-300 bg-primary-100 dark:bg-primary-900/30 border border-primary-200 dark:border-primary-800 px-1.5 py-0.5 rounded-full">
              {pendingCount} AI
            </span>
          )}
          <ChevronRight className={`h-4 w-4 transition-transform ${selected ? 'rotate-90 text-primary-500' : 'text-neutral-300 dark:text-neutral-600'}`} />
        </div>
      </div>

      {/* Assigned volunteers — show when selected */}
      {selected && assignments.length > 0 && (
        <div className="border-t border-neutral-100 dark:border-neutral-700 px-4 py-3 space-y-2">
          <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Assigned ({assignments.length})</p>
          {assignments.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-success-100 dark:bg-success-900/30 flex items-center justify-center text-success-700 dark:text-success-400 font-semibold text-[10px] shrink-0">
                  {(a.volunteer_name || '?').charAt(0).toUpperCase()}
                </div>
                <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200">{a.volunteer_name}</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-success-500" />
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); onUnassign(shift.id, a.volunteer_id); }}
                className="text-[10px] text-neutral-400 dark:text-neutral-500 hover:text-danger-600 dark:hover:text-danger-400 transition px-1.5 py-0.5 rounded hover:bg-danger-50 dark:hover:bg-danger-900/20"
                title="Unassign"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Empty slot alert */}
      {selected && assigned === 0 && (
        <div className="border-t border-dashed border-danger-200 dark:border-danger-800 mx-4 py-2">
          <p className="text-xs text-danger-500 dark:text-danger-400 flex items-center gap-1">
            <AlertCircle className="h-3.5 w-3.5" /> No volunteers assigned yet
          </p>
        </div>
      )}
    </div>
  );
}
