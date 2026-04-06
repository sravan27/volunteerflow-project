import React from 'react';

interface Props {
  confidence: number; // 0-100
  size?: 'sm' | 'md';
  showLabel?: boolean;
}

function colorForScore(score: number): string {
  if (score >= 70) return 'bg-success-500';
  if (score >= 45) return 'bg-warning-400';
  return 'bg-danger-400';
}

function labelForScore(score: number): string {
  if (score >= 70) return 'Strong';
  if (score >= 45) return 'Moderate';
  return 'Weak';
}

export default function ConfidenceBar({ confidence, size = 'md', showLabel = true }: Props) {
  const pct   = Math.min(100, Math.max(0, confidence));
  const color = colorForScore(pct);
  const h     = size === 'sm' ? 'h-2' : 'h-2.5';
  const label = labelForScore(pct);
  const textColor =
    label === 'Strong'   ? 'text-success-700 dark:text-success-400' :
    label === 'Moderate' ? 'text-warning-700 dark:text-warning-400' :
                           'text-danger-600 dark:text-danger-400';

  return (
    <div className="flex items-center gap-2">
      <div className={`flex-1 bg-neutral-200 dark:bg-neutral-600 rounded-full ${h} overflow-hidden`}>
        <div
          className={`${h} rounded-full transition-all ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <span className={`text-xs font-semibold tabular-nums shrink-0 ${textColor}`}>
          {label} · {pct.toFixed(0)}
        </span>
      )}
    </div>
  );
}

export { colorForScore, labelForScore };
