import React, { useState } from 'react';
import type { SchedulingSuggestion } from '../../hooks/useScheduling';
import ConfidenceBar, { labelForScore } from './ConfidenceBar';
import ConflictBadge from './ConflictBadge';
import { Check, X, ChevronDown, ChevronUp, Sparkles, MessageSquare } from 'lucide-react';

interface Props {
  suggestion:   SchedulingSuggestion;
  onAccept:     (id: string) => void;
  onReject:     (id: string, feedback?: string) => void;
  accepting?:   boolean;
  rejecting?:   boolean;
}

export default function SuggestionCard({ suggestion: s, onAccept, onReject, accepting, rejecting }: Props) {
  const [expanded,      setExpanded]      = useState(false);
  const [showFeedback,  setShowFeedback]  = useState(false);
  const [feedbackText,  setFeedbackText]  = useState('');

  const isPending    = s.status === 'pending';
  const isAccepted   = s.status === 'accepted';
  const isRejected   = s.status === 'rejected';
  const hasConflict  = s.conflicts?.some((c) => c.type === 'double_booking');
  const isBusy       = accepting || rejecting;

  const label = labelForScore(s.confidence);
  const labelColor =
    label === 'Strong'   ? 'text-green-700 bg-green-50 border-green-200' :
    label === 'Moderate' ? 'text-yellow-700 bg-yellow-50 border-yellow-200' :
                           'text-red-700 bg-red-50 border-red-200';

  return (
    <div
      className={`rounded-xl border transition-all ${
        isAccepted ? 'border-green-300 bg-green-50/40' :
        isRejected ? 'border-gray-200 bg-gray-50 opacity-60' :
        hasConflict? 'border-red-200 bg-red-50/20' :
                     'border-gray-200 bg-white hover:border-blue-200 hover:shadow-sm'
      }`}
    >
      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start gap-3">
          {/* Avatar */}
          <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-semibold text-sm shrink-0">
            {s.avatar
              ? <img src={s.avatar} alt="" className="w-9 h-9 rounded-full object-cover" />
              : s.volunteerName.charAt(0).toUpperCase()}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm text-gray-900">{s.volunteerName}</span>
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${labelColor}`}>
                {label}
              </span>
              {isAccepted && (
                <span className="text-[10px] font-semibold text-green-700 bg-green-100 px-1.5 py-0.5 rounded-full">
                  ✓ Assigned
                </span>
              )}
              {hasConflict && (
                <ConflictBadge conflicts={s.conflicts} compact />
              )}
            </div>

            <div className="mt-1.5">
              <ConfidenceBar confidence={s.confidence} size="sm" showLabel />
            </div>

            {/* AI reasoning */}
            {s.reasoning && (
              <div className="mt-2 flex items-start gap-1.5 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-lg px-2.5 py-1.5">
                <Sparkles className="h-3.5 w-3.5 text-blue-500 mt-0.5 shrink-0" />
                <p className="text-xs text-blue-800 dark:text-blue-200 leading-relaxed">{s.reasoning}</p>
              </div>
            )}

            {/* Volunteer meta */}
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500 dark:text-neutral-400">
              {s.email && <span>{s.email}</span>}
              <span className="font-medium">{s.hoursContributed ?? 0} hrs total</span>
            </div>
          </div>

          {/* Actions */}
          {isPending && (
            <div className="flex items-center gap-1.5 shrink-0 ml-2">
              <button
                onClick={() => onAccept(s.id)}
                disabled={isBusy}
                title="Accept suggestion"
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition"
              >
                {accepting ? (
                  <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Assign
              </button>
              <button
                onClick={() => setShowFeedback((v) => !v)}
                disabled={isBusy}
                title="Reject suggestion"
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-600 border border-red-200 bg-red-50 rounded-lg hover:bg-red-100 transition disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                Reject
              </button>
            </div>
          )}
        </div>

        {/* Skills */}
        {s.skills?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {(s.skills as string[]).slice(0, 5).map((sk: string) => (
              <span key={sk} className="text-[10px] bg-blue-50 text-blue-700 border border-blue-100 px-1.5 py-0.5 rounded-full">
                {sk}
              </span>
            ))}
            {s.skills.length > 5 && (
              <span className="text-[10px] text-gray-400">+{s.skills.length - 5}</span>
            )}
          </div>
        )}

        {/* Conflicts */}
        {!hasConflict && s.conflicts?.length > 0 && (
          <ConflictBadge conflicts={s.conflicts} />
        )}

        {/* Feedback / reject form */}
        {showFeedback && (
          <div className="mt-3 space-y-2 border-t border-gray-100 pt-3">
            <label className="block text-xs font-medium text-gray-600">
              Reason for rejecting <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <textarea
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              rows={2}
              placeholder="e.g. Volunteer already busy that week"
              className="w-full text-xs border border-gray-300 rounded-lg px-2.5 py-1.5 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
            />
            <div className="flex gap-2">
              <button
                onClick={() => { onReject(s.id, feedbackText || undefined); setShowFeedback(false); }}
                disabled={isBusy}
                className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition"
              >
                {rejecting ? 'Rejecting…' : 'Reject suggestion'}
              </button>
              <button
                onClick={() => setShowFeedback(false)}
                className="px-3 py-1.5 text-xs text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Expand score breakdown */}
        <button
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 transition"
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          Score breakdown
        </button>

        {expanded && (
          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-neutral-700 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            {Object.entries(s.scoreBreakdown || {}).map(([key, val]) => {
              const maxes: Record<string, number> = { skill: 30, availability: 20, certification: 20, history: 15, hoursBalance: 10, tag: 5 };
              const max = maxes[key] || 30;
              const pct = Math.round(((val as number) / max) * 100);
              return (
                <div key={key} className="flex items-center gap-2">
                  <span className="text-gray-600 dark:text-neutral-400 capitalize w-24 shrink-0">
                    {key.replace(/([A-Z])/g, ' $1').toLowerCase()}
                  </span>
                  <div className="flex-1 bg-gray-200 dark:bg-neutral-600 rounded-full h-2 overflow-hidden">
                    <div className="h-2 bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-gray-600 dark:text-neutral-300 tabular-nums font-medium w-10 text-right">{val as number}/{max}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
