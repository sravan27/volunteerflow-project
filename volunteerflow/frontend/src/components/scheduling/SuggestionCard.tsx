import React, { useState } from 'react';
import type { SchedulingSuggestion } from '../../hooks/useScheduling';
import ConfidenceBar, { labelForScore } from './ConfidenceBar';
import ConflictBadge from './ConflictBadge';
import { Check, X, ChevronDown, ChevronUp, Sparkles, Mail } from 'lucide-react';

interface Props {
  suggestion:   SchedulingSuggestion;
  onAccept:     (id: string) => void;
  onReject:     (id: string, feedback?: string) => void;
  onInvite:     (id: string) => void;
  accepting?:   boolean;
  rejecting?:   boolean;
  inviting?:    boolean;
}

export default function SuggestionCard({ suggestion: s, onAccept, onReject, onInvite, accepting, rejecting, inviting }: Props) {
  const [expanded,      setExpanded]      = useState(false);
  const [showFeedback,  setShowFeedback]  = useState(false);
  const [feedbackText,  setFeedbackText]  = useState('');

  const isPending    = s.status === 'pending';
  const isInvited    = s.status === 'invited';
  const isAccepted   = s.status === 'accepted';
  const isRejected   = s.status === 'rejected';
  const hasConflict  = s.conflicts?.some((c) => c.type === 'double_booking');
  const isBusy       = accepting || rejecting || inviting;
  const isActionable = isPending || isInvited;

  const label = labelForScore(s.confidence);
  const labelColor =
    label === 'Strong'   ? 'text-success-700 dark:text-success-400 bg-success-50 dark:bg-success-900/20 border-success-200 dark:border-success-800' :
    label === 'Moderate' ? 'text-warning-700 dark:text-warning-400 bg-warning-50 dark:bg-warning-900/20 border-warning-200 dark:border-warning-800' :
                           'text-danger-700 dark:text-danger-400 bg-danger-50 dark:bg-danger-900/20 border-danger-200 dark:border-danger-800';

  return (
    <div
      className={`rounded-xl border transition-all ${
        isAccepted ? 'border-success-300 dark:border-success-700 bg-success-50/40 dark:bg-success-900/10' :
        isRejected ? 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 opacity-60' :
        isInvited  ? 'border-primary-300 dark:border-primary-700 bg-primary-50/30 dark:bg-primary-900/10' :
        hasConflict? 'border-danger-200 dark:border-danger-800 bg-danger-50/20 dark:bg-danger-900/10' :
                     'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:border-primary-200 dark:hover:border-primary-700 hover:shadow-sm'
      }`}
    >
      <div className="p-4">
        {/* Header row */}
        <div className="flex items-start gap-3">
          {/* Avatar */}
          <div className="w-9 h-9 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-700 dark:text-primary-400 font-semibold text-sm shrink-0">
            {s.avatar
              ? <img src={s.avatar} alt="" className="w-9 h-9 rounded-full object-cover" />
              : s.volunteerName.charAt(0).toUpperCase()}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">{s.volunteerName}</span>
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${labelColor}`}>
                {label}
              </span>
              {isAccepted && (
                <span className="text-[10px] font-semibold text-success-700 dark:text-success-400 bg-success-100 dark:bg-success-900/30 px-1.5 py-0.5 rounded-full">
                  ✓ Assigned
                </span>
              )}
              {isInvited && (
                <span className="text-[10px] font-semibold text-primary-700 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/30 px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                  <Mail className="h-2.5 w-2.5" /> Invited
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
              <div className="mt-2 flex items-start gap-1.5 bg-primary-50 dark:bg-primary-900/20 border border-primary-100 dark:border-primary-800 rounded-lg px-2.5 py-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary-500 mt-0.5 shrink-0" />
                <p className="text-xs text-primary-800 dark:text-primary-200 leading-relaxed">{s.reasoning}</p>
              </div>
            )}

            {/* Volunteer meta */}
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {s.email && <span>{s.email}</span>}
              <span className="font-medium">{s.hoursContributed ?? 0} hrs total</span>
            </div>
          </div>

          {/* Actions */}
          {isActionable && (
            <div className="flex flex-col gap-1.5 shrink-0 ml-2">
              <button
                onClick={() => onAccept(s.id)}
                disabled={isBusy}
                title="Assign volunteer directly"
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-success-600 hover:bg-success-700 text-white rounded-lg disabled:opacity-50 transition"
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
              {isPending && (
                <button
                  onClick={() => onInvite(s.id)}
                  disabled={isBusy}
                  title="Send invitation email to volunteer"
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-primary-600 dark:text-primary-400 border border-primary-200 dark:border-primary-700 bg-primary-50 dark:bg-primary-900/20 rounded-lg hover:bg-primary-100 dark:hover:bg-primary-900/40 transition disabled:opacity-50"
                >
                  {inviting ? (
                    <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                    </svg>
                  ) : (
                    <Mail className="h-3.5 w-3.5" />
                  )}
                  Invite
                </button>
              )}
              <button
                onClick={() => setShowFeedback((v) => !v)}
                disabled={isBusy}
                title="Reject suggestion"
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-danger-600 dark:text-danger-400 border border-danger-200 dark:border-danger-700 bg-danger-50 dark:bg-danger-900/20 rounded-lg hover:bg-danger-100 dark:hover:bg-danger-900/40 transition disabled:opacity-50"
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
              <span key={sk} className="text-[10px] bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 border border-primary-100 dark:border-primary-800 px-1.5 py-0.5 rounded-full">
                {sk}
              </span>
            ))}
            {s.skills.length > 5 && (
              <span className="text-[10px] text-neutral-400 dark:text-neutral-500">+{s.skills.length - 5}</span>
            )}
          </div>
        )}

        {/* Conflicts */}
        {!hasConflict && s.conflicts?.length > 0 && (
          <ConflictBadge conflicts={s.conflicts} />
        )}

        {/* Feedback / reject form */}
        {showFeedback && (
          <div className="mt-3 space-y-2 border-t border-neutral-100 dark:border-neutral-700 pt-3">
            <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
              Reason for rejecting <span className="text-neutral-400 dark:text-neutral-500 font-normal">(optional)</span>
            </label>
            <textarea
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              rows={2}
              placeholder="e.g. Volunteer already busy that week"
              className="w-full text-xs border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 rounded-lg px-2.5 py-1.5 focus:ring-2 focus:ring-primary-500 outline-none resize-none"
            />
            <div className="flex gap-2">
              <button
                onClick={() => { onReject(s.id, feedbackText || undefined); setShowFeedback(false); }}
                disabled={isBusy}
                className="px-3 py-1.5 text-xs font-semibold bg-danger-600 hover:bg-danger-700 text-white rounded-lg disabled:opacity-50 transition"
              >
                {rejecting ? 'Rejecting…' : 'Reject suggestion'}
              </button>
              <button
                onClick={() => setShowFeedback(false)}
                className="px-3 py-1.5 text-xs text-neutral-600 dark:text-neutral-400 border border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-700 transition"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Expand score breakdown */}
        <button
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 transition"
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          Score breakdown
        </button>

        {expanded && (
          <div className="mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-700 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            {Object.entries(s.scoreBreakdown || {}).map(([key, val]) => {
              const maxes: Record<string, number> = { skill: 30, availability: 20, certification: 20, history: 15, hoursBalance: 10, tag: 5 };
              const max = maxes[key] || 30;
              const pct = Math.round(((val as number) / max) * 100);
              return (
                <div key={key} className="flex items-center gap-2">
                  <span className="text-neutral-600 dark:text-neutral-400 capitalize w-24 shrink-0">
                    {key.replace(/([A-Z])/g, ' $1').toLowerCase()}
                  </span>
                  <div className="flex-1 bg-neutral-200 dark:bg-neutral-600 rounded-full h-2 overflow-hidden">
                    <div className="h-2 bg-primary-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-neutral-600 dark:text-neutral-300 tabular-nums font-medium w-10 text-right">{val as number}/{max}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
