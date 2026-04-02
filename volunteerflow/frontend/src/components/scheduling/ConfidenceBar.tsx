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
  const h     = size === 'sm' ? 'h-1.5' : 'h-2';

  return (
    <div className="flex items-center gap-2">
      <div className={`flex-1 bg-gray-100 rounded-full ${h} overflow-hidden`}>
        <div
          className={`${h} rounded-full transition-all ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <span className="text-xs font-semibold text-gray-600 tabular-nums w-[52px] text-right shrink-0">
          {pct.toFixed(0)}/100
        </span>
      )}
    </div>
  );
}

export { colorForScore, labelForScore };
