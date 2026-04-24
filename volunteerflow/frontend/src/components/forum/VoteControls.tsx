import { useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { api } from '@/lib/api';
import type { VoteValue } from '@/lib/forum.types';

interface Props {
  targetType : 'post' | 'comment';
  targetId   : string;
  score      : number;
  userVote   : VoteValue | null;
  onVoted    : (targetId: string, newVote: VoteValue | null, scoreDelta: number) => void;
}

export default function VoteControls({ targetType, targetId, score, userVote, onVoted }: Props) {
  const [busy, setBusy] = useState(false);

  async function handleVote(value: VoteValue) {
    if (busy) return;
    setBusy(true);
    const payload =
      targetType === 'post'
        ? { post_id: targetId, value }
        : { comment_id: targetId, value };

    try {
      const result = await api.post<{ action: 'added' | 'changed' | 'removed'; newScore: number }>(
        '/forum/votes',
        payload,
      );
      // optimistic: derive newVote from action
      const newVote = result.action === 'removed' ? null : value;
      const delta   = result.newScore - score;
      onVoted(targetId, newVote, delta);
    } catch {
      // non-fatal — keep current state
    } finally {
      setBusy(false);
    }
  }

  const btnCls = (active: boolean) =>
    `flex items-center justify-center w-7 h-7 rounded-full transition-colors ${
      active
        ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400'
        : 'text-neutral-400 dark:text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-600 dark:hover:text-neutral-300'
    } disabled:opacity-40`;

  return (
    <div className="flex flex-col items-center gap-0.5">
      <button
        onClick={() => handleVote(1)}
        disabled={busy}
        aria-label="Upvote"
        className={btnCls(userVote === 1)}
      >
        <ChevronUp className="w-4 h-4" />
      </button>
      <span className={`text-xs font-semibold tabular-nums ${
        score > 0 ? 'text-primary-600 dark:text-primary-400'
        : score < 0 ? 'text-danger-600 dark:text-danger-400'
        : 'text-neutral-500 dark:text-neutral-400'
      }`}>
        {score}
      </span>
      <button
        onClick={() => handleVote(-1)}
        disabled={busy}
        aria-label="Downvote"
        className={btnCls(userVote === -1)}
      >
        <ChevronDown className="w-4 h-4" />
      </button>
    </div>
  );
}
