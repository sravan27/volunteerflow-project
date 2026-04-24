import { Lock, AlertTriangle } from 'lucide-react';
import type { PostStatus } from '@/lib/forum.types';

interface Props {
  status: PostStatus;
  reason?: string | null;
}

export default function ModerationNotice({ status, reason }: Props) {
  if (status === 'active') return null;

  if (status === 'locked') {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 text-sm">
        <Lock className="w-4 h-4 shrink-0" />
        <span>This post is locked. No new comments can be added.</span>
      </div>
    );
  }

  if (status === 'pending_review') {
    return (
      <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-warning-50 dark:bg-warning-900/20 text-warning-700 dark:text-warning-400 text-sm border border-warning-200 dark:border-warning-800">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>This content is under review and may have limited visibility.</span>
      </div>
    );
  }

  if (status === 'removed') {
    return (
      <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-danger-50 dark:bg-danger-900/20 text-danger-700 dark:text-danger-400 text-sm border border-danger-200 dark:border-danger-800">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          This content was removed.{reason ? ` Reason: ${reason}` : ''}
        </span>
      </div>
    );
  }

  return null;
}
