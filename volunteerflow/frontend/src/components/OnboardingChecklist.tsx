import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';

interface OnboardingStep {
  id: string;
  completed: boolean;
  completedAt: string | null;
}

interface ChecklistData {
  percentComplete: number;
  dismissed: boolean;
  steps: OnboardingStep[];
}

const STEP_META: Record<string, { label: string; actionLabel: string; href: string }> = {
  profile:    { label: 'Complete organization profile', actionLabel: 'Go to Settings',  href: '/settings' },
  volunteers: { label: 'Add volunteers',                actionLabel: 'Add Volunteers',  href: '/volunteers' },
  event:      { label: 'Create first event',            actionLabel: 'Create Event',    href: '/events' },
  roles:      { label: 'Assign roles & permissions',   actionLabel: 'Manage Roles',    href: '/settings?tab=roles' },
  reports:    { label: 'Explore reporting dashboard',  actionLabel: 'Go to Reports',   href: '/grant-report' },
};

export default function OnboardingChecklist() {
  const [data, setData]       = useState<ChecklistData | null>(null);
  const [visible, setVisible] = useState(true);
  const dismissFired          = useRef(false);

  useEffect(() => {
    api.get<ChecklistData>('/onboarding/checklist')
      .then(setData)
      .catch(() => {}); // non-blocking: checklist is progressive enhancement
  }, []);

  useEffect(() => {
    if (!data || dismissFired.current) return;
    if (data.percentComplete === 100) {
      dismissFired.current = true;
      api.post('/onboarding/dismiss', {}).catch(() => {});
      // Brief delay so the user sees 100% before it disappears
      const t = setTimeout(() => setVisible(false), 800);
      return () => clearTimeout(t);
    }
  }, [data]);

  if (!data || data.dismissed || !visible) return null;

  return (
    <div className="mb-6 rounded-xl border border-blue-100 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-900 p-5 transition-all duration-300">
      {/* Header row */}
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-blue-900 dark:text-blue-200">
          Get started with VolunteerFlow
        </h2>
        <span className="text-xs font-medium text-blue-700 dark:text-blue-300 tabular-nums">
          {data.percentComplete}% complete
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 bg-blue-200 dark:bg-blue-800 rounded-full overflow-hidden mb-4">
        <div
          className="h-full bg-blue-500 rounded-full transition-all duration-500"
          style={{ width: `${data.percentComplete}%` }}
        />
      </div>

      {/* Steps list */}
      <ul className="space-y-2">
        {data.steps.map((step) => {
          const meta = STEP_META[step.id];
          return (
            <li key={step.id} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                {step.completed ? (
                  <span className="text-green-500 shrink-0 text-base leading-none">✓</span>
                ) : (
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-neutral-300 dark:border-neutral-600 shrink-0" />
                )}
                <span
                  className={`text-sm truncate ${
                    step.completed
                      ? 'text-neutral-400 dark:text-neutral-500 line-through'
                      : 'text-neutral-800 dark:text-neutral-200'
                  }`}
                >
                  {meta?.label ?? step.id}
                </span>
              </div>

              {!step.completed && meta && (
                <Link
                  href={meta.href}
                  className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  {meta.actionLabel} →
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
