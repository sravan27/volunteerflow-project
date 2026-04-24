import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Flag, CornerDownRight } from 'lucide-react';
import AuthorBadge from './AuthorBadge';
import VoteControls from './VoteControls';
import ModerationNotice from './ModerationNotice';
import ReportModal from './ReportModal';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import type { ForumComment, VoteValue } from '@/lib/forum.types';

// ─── Nesting helpers ──────────────────────────────────────────────────────────

type NestedComment = ForumComment & { replies: NestedComment[] };

function nestComments(flat: ForumComment[]): NestedComment[] {
  const map = new Map<string, NestedComment>();
  flat.forEach((c) => map.set(c.id, { ...c, replies: [] }));

  const roots: NestedComment[] = [];
  flat.forEach((c) => {
    const node = map.get(c.id)!;
    if (c.parentCommentId && map.has(c.parentCommentId)) {
      map.get(c.parentCommentId)!.replies.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

// ─── Single comment node ──────────────────────────────────────────────────────

interface CommentNodeProps {
  comment  : NestedComment;
  postId   : string;
  userVotes: Record<string, VoteValue>;
  onAdded  : (comment: ForumComment) => void;
  depth    : number;
}

function CommentNode({ comment, postId, userVotes, onAdded, depth }: CommentNodeProps) {
  const [score,    setScore]    = useState(comment.voteScore);
  const [userVote, setUserVote] = useState<VoteValue | null>(userVotes[comment.id] ?? null);
  const [replying, setReplying] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);

  function handleVoted(_id: string, newVote: VoteValue | null, delta: number) {
    setUserVote(newVote);
    setScore((s) => s + delta);
  }

  async function submitReply() {
    const trimmed = replyText.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const created = await api.post<ForumComment>('/forum/comments', {
        post_id: postId,
        parent_comment_id: comment.id,
        body: trimmed,
      });
      onAdded(created);
      setReplyText('');
      setReplying(false);
      toast.success('Reply posted.');
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message ?? 'Failed to post reply.');
    } finally {
      setBusy(false);
    }
  }

  const timeAgo = formatDistanceToNow(new Date(comment.createdAt), { addSuffix: true });

  if (comment.status === 'removed') {
    return (
      <div className={depth > 0 ? 'ml-6 pl-4 border-l border-neutral-100 dark:border-neutral-800' : ''}>
        <p className="text-xs italic text-neutral-400 dark:text-neutral-500 py-1">[Comment removed]</p>
        {comment.replies.map((r) => (
          <CommentNode key={r.id} comment={r} postId={postId} userVotes={userVotes} onAdded={onAdded} depth={depth + 1} />
        ))}
      </div>
    );
  }

  return (
    <div className={depth > 0 ? 'ml-6 pl-4 border-l border-neutral-100 dark:border-neutral-800' : ''}>
      <div className="flex gap-3 py-3">
        <VoteControls
          targetType="comment"
          targetId={comment.id}
          score={score}
          userVote={userVote}
          onVoted={handleVoted}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <AuthorBadge author={comment} />
            <span className="text-xs text-neutral-400 dark:text-neutral-500">· {timeAgo}</span>
            <button
              onClick={() => setReporting(true)}
              className="ml-auto text-neutral-300 dark:text-neutral-600 hover:text-danger-500 transition-colors"
              aria-label="Report comment"
            >
              <Flag className="w-3 h-3" />
            </button>
          </div>

          {comment.status === 'pending_review' && (
            <div className="mb-1">
              <ModerationNotice status="pending_review" />
            </div>
          )}

          <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap break-words">
            {comment.body}
          </p>

          {depth < 3 && (
            <button
              onClick={() => setReplying((r) => !r)}
              className="mt-1.5 flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
            >
              <CornerDownRight className="w-3 h-3" />
              Reply
            </button>
          )}

          {replying && (
            <div className="mt-2 space-y-2">
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={3}
                maxLength={10000}
                placeholder="Write a reply…"
                className="w-full text-sm rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={submitReply}
                  disabled={!replyText.trim() || busy}
                  className="px-3 py-1.5 text-xs font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-50"
                >
                  {busy ? 'Posting…' : 'Post reply'}
                </button>
                <button
                  onClick={() => { setReplying(false); setReplyText(''); }}
                  className="px-3 py-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {comment.replies.map((r) => (
        <CommentNode key={r.id} comment={r} postId={postId} userVotes={userVotes} onAdded={onAdded} depth={depth + 1} />
      ))}

      {reporting && (
        <ReportModal commentId={comment.id} onClose={() => setReporting(false)} />
      )}
    </div>
  );
}

// ─── Thread root ──────────────────────────────────────────────────────────────

interface ThreadProps {
  postId   : string;
  comments : ForumComment[];
  userVotes: Record<string, VoteValue>;
  locked   : boolean;
}

export default function CommentThread({ postId, comments: initialComments, userVotes, locked }: ThreadProps) {
  const [comments, setComments] = useState<ForumComment[]>(initialComments);
  const [newBody,  setNewBody]  = useState('');
  const [busy,     setBusy]     = useState(false);

  const nested = nestComments(comments);

  function handleAdded(comment: ForumComment) {
    setComments((prev) => [...prev, comment]);
  }

  async function submitComment() {
    const trimmed = newBody.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const created = await api.post<ForumComment>('/forum/comments', {
        post_id: postId,
        body: trimmed,
      });
      setComments((prev) => [...prev, created]);
      setNewBody('');
      toast.success('Comment posted.');
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message ?? 'Failed to post comment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="comments" className="mt-6">
      <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-3">
        {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
      </h2>

      {!locked && (
        <div className="mb-6 space-y-2">
          <textarea
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            rows={4}
            maxLength={10000}
            placeholder="Share your thoughts…"
            className="w-full text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-4 py-3 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
          />
          <button
            onClick={submitComment}
            disabled={!newBody.trim() || busy}
            className="px-4 py-2 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-50"
          >
            {busy ? 'Posting…' : 'Post comment'}
          </button>
        </div>
      )}

      <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
        {nested.length === 0 ? (
          <p className="text-sm text-neutral-400 dark:text-neutral-500 py-4 text-center">
            No comments yet.{!locked && ' Be the first to share your thoughts.'}
          </p>
        ) : (
          nested.map((c) => (
            <CommentNode
              key={c.id}
              comment={c}
              postId={postId}
              userVotes={userVotes}
              onAdded={handleAdded}
              depth={0}
            />
          ))
        )}
      </div>
    </section>
  );
}
