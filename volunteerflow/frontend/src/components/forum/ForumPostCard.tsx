import { useState } from 'react';
import Link from 'next/link';
import { MessageCircle, ExternalLink, Flag } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import PostTypeBadge from './PostTypeBadge';
import AuthorBadge from './AuthorBadge';
import VoteControls from './VoteControls';
import ReportModal from './ReportModal';
import type { ForumPost, VoteValue } from '@/lib/forum.types';

interface Props {
  post       : ForumPost;
  communitySlug: string;
  userVote   : VoteValue | null;
}

export default function ForumPostCard({ post, communitySlug, userVote: initialVote }: Props) {
  const [score,    setScore]    = useState(post.voteScore);
  const [userVote, setUserVote] = useState<VoteValue | null>(initialVote);
  const [reporting, setReporting] = useState(false);

  function handleVoted(_id: string, newVote: VoteValue | null, delta: number) {
    setUserVote(newVote);
    setScore((s) => s + delta);
  }

  const timeAgo = formatDistanceToNow(new Date(post.createdAt), { addSuffix: true });

  return (
    <>
      <article className="flex gap-3 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 p-4 hover:border-neutral-200 dark:hover:border-neutral-700 transition-colors">
        <VoteControls
          targetType="post"
          targetId={post.id}
          score={score}
          userVote={userVote}
          onVoted={handleVoted}
        />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <PostTypeBadge type={post.postType} />
            {post.tags.map((tag) => (
              <span key={tag} className="text-[11px] px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 font-medium">
                #{tag}
              </span>
            ))}
          </div>

          <Link
            href={`/community/${communitySlug}/post/${post.id}`}
            className="block group"
          >
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors leading-snug line-clamp-2">
              {post.title}
            </h3>
          </Link>

          {post.externalLink && (
            <a
              href={post.externalLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary-600 dark:text-primary-400 hover:underline mt-0.5"
            >
              <ExternalLink className="w-3 h-3" />
              {(() => {
                try { return new URL(post.externalLink).hostname; }
                catch { return post.externalLink; }
              })()}
            </a>
          )}

          <div className="flex items-center gap-3 mt-2 text-xs text-neutral-400 dark:text-neutral-500">
            <AuthorBadge author={post} />
            <span>·</span>
            <span>{timeAgo}</span>
            <span>·</span>
            <Link
              href={`/community/${communitySlug}/post/${post.id}#comments`}
              className="flex items-center gap-1 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {post.commentCount}
            </Link>
            <button
              onClick={() => setReporting(true)}
              className="ml-auto flex items-center gap-1 hover:text-danger-500 transition-colors"
              aria-label="Report post"
            >
              <Flag className="w-3 h-3" />
            </button>
          </div>
        </div>
      </article>

      {reporting && (
        <ReportModal postId={post.id} onClose={() => setReporting(false)} />
      )}
    </>
  );
}
