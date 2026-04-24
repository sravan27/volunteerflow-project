import type { PostType } from '@/lib/forum.types';

const CONFIG: Record<PostType, { label: string; className: string }> = {
  discussion  : { label: 'Discussion',   className: 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300' },
  question    : { label: 'Question',     className: 'bg-warning-50 dark:bg-warning-900/30 text-warning-700 dark:text-warning-300' },
  announcement: { label: 'Announcement', className: 'bg-success-50 dark:bg-success-900/30 text-success-700 dark:text-success-300' },
  resource    : { label: 'Resource',     className: 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400' },
};

export default function PostTypeBadge({ type }: { type: PostType }) {
  const cfg = CONFIG[type] ?? CONFIG.discussion;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold tracking-wide ${cfg.className}`}>
      {cfg.label}
    </span>
  );
}
