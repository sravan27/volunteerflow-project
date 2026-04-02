'use client';

import { format, parseISO } from 'date-fns';
import { Award } from 'lucide-react';
import type { Badge } from '@/hooks/useProfile';
import { useState } from 'react';
import clsx from 'clsx';

interface Props {
  badge: Badge;
  size?: 'sm' | 'md';
}

export default function BadgeDisplay({ badge, size = 'sm' }: Props) {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div className="relative">
      <button
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
        onClick={() => setShowTooltip((v) => !v)}
        className={clsx(
          'flex flex-col items-center rounded-2xl bg-yellow-50 ring-1 ring-yellow-200 transition hover:ring-yellow-400',
          size === 'sm' ? 'w-16 p-2 gap-1' : 'w-24 p-3 gap-1.5',
        )}
        aria-label={badge.name}
      >
        {badge.iconUrl ? (
          <img
            src={badge.iconUrl}
            alt={badge.name}
            className={clsx(size === 'sm' ? 'h-7 w-7' : 'h-10 w-10')}
          />
        ) : (
          <Award
            className={clsx(
              'text-yellow-500',
              size === 'sm' ? 'h-7 w-7' : 'h-10 w-10',
            )}
          />
        )}
        <span
          className={clsx(
            'truncate text-center font-medium text-yellow-800',
            size === 'sm' ? 'w-full text-[10px]' : 'w-full text-xs',
          )}
        >
          {badge.name}
        </span>
      </button>

      {/* Tooltip */}
      {showTooltip && (
        <div className="absolute bottom-full left-1/2 z-50 mb-2 w-44 -translate-x-1/2 rounded-xl bg-gray-900 px-3 py-2 text-center shadow-lg">
          <p className="text-xs font-semibold text-white">{badge.name}</p>
          <p className="mt-0.5 text-[11px] text-gray-300">{badge.description}</p>
          {badge.earnedAt && (
            <p className="mt-1 text-[10px] text-gray-400">
              Earned {format(parseISO(badge.earnedAt), 'MMM d, yyyy')}
            </p>
          )}
          {/* Arrow */}
          <div className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-gray-900" />
        </div>
      )}
    </div>
  );
}
