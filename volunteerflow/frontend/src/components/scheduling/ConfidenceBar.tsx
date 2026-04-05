import React from 'react';

interface Props {
  confidence: number; // 0-100
  size?: 'sm' | 'md';
  showLabel?: boolean;
}

function colorForScore(score: number): string {
  if (score >= 70) return 'bg-green-500';
  if (score >= 45) return 'bg-yellow-400';
  return 'bg-red-400';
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
    label === 'Strong'   ? 'text-green-700 dark:text-green-400' :
    label === 'Moderate' ? 'text-yellow-700 dark:text-yellow-400' :
                           'text-red-600 dark:text-red-400';

  return (
    <div className="flex items-center gap-2">
      <div className={`flex-1 bg-gray-200 dark:bg-neutral-600 rounded-full ${h} overflow-hidden`}>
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
