import { useState, useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ChevronLeft, ExternalLink, Tag, Lock } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import Layout from '@/components/Layout';
import PostTypeBadge from '@/components/forum/PostTypeBadge';
import AuthorBadge from '@/components/forum/AuthorBadge';
import VoteControls from '@/components/forum/VoteControls';
import ModerationNotice from '@/components/forum/ModerationNotice';
import CommentThread from '@/components/forum/CommentThread';
import { api } from '@/lib/api';
import type { PostDetailResponse, VoteValue } from '@/lib/forum.types';

export default function PostDetail() {
  const router = useRouter();
  const { slug, postId } = router.query as { slug?: string; postId?: string };

  const [data,     setData]     = useState<PostDetailResponse | null>(null);
  const [score,    setScore]    = useState(0);
  const [userVote, setUserVote] = useState<VoteValue | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);

  useEffect(() => {
    if (!postId) return;
    setLoading(true);
    api.get<PostDetailResponse>(`/forum/posts/${postId}`)
      .then((d) => {
        setData(d);
        setScore(d.post.voteScore);
        setUserVote(d.userVotes[d.post.id] ?? null);
      })
      .catch((err) => setError(err.message ?? 'Post not found.'))
      .finally(() => setLoading(false));
  }, [postId]);

  function handleVoted(_id: string, newVote: VoteValue | null, delta: number) {
    setUserVote(newVote);
    setScore((s) => s + delta);
  }

  const post = data?.post;
  const isLocked = post?.status === 'locked';

  return (
    <Layout>
      <Head>
        <title>{post ? `${post.title} · Community` : 'Post'} · VolunteerFlow</title>
      </Head>

      <div className="max-w-3xl mx-auto px-4 py-8">
        <Link
          href={slug ? `/community/${slug}` : '/community'}
          className="inline-flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 mb-5 transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Back to community
        </Link>

        {loading && (
          <div className="space-y-4">
            <div className="h-8 w-2/3 rounded-lg bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
            <div className="h-40 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
          </div>
        )}

        {error && (
          <p className="text-sm text-danger-600 dark:text-danger-400">{error}</p>
        )}

        {post && (
          <article className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 p-6">
            <div className="flex gap-4">
              <VoteControls
                targetType="post"
                targetId={post.id}
                score={score}
                userVote={userVote}
                onVoted={handleVoted}
              />

              <div className="flex-1 min-w-0">
                {/* Meta badges */}
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <PostTypeBadge type={post.postType} />
                  {isLocked && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400">
                      <Lock className="w-3 h-3" /> Locked
                    </span>
                  )}
                  {post.tags.map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 font-medium">
                      <Tag className="w-2.5 h-2.5" />#{tag}
                    </span>
                  ))}
                </div>

                <h1 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 leading-snug mb-3">
                  {post.title}
                </h1>

                <div className="flex items-center gap-2 mb-4 text-xs text-neutral-400 dark:text-neutral-500 flex-wrap">
                  <AuthorBadge author={post} size="md" />
                  <span>·</span>
                  <span>{formatDistanceToNow(new Date(post.createdAt), { addSuffix: true })}</span>
                </div>

                {(post.status === 'pending_review' || post.status === 'removed') && (
                  <div className="mb-4">
                    <ModerationNotice status={post.status} reason={post.moderationReason} />
                  </div>
                )}

                {post.externalLink && (
                  <a
                    href={post.externalLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary-200 dark:border-primary-800 text-primary-600 dark:text-primary-400 text-xs font-medium hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-colors mb-4"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {post.externalLink}
                  </a>
                )}

                <div className="prose prose-sm dark:prose-invert max-w-none text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap break-words">
                  {post.body}
                </div>
              </div>
            </div>
          </article>
        )}

        {data && (
          <CommentThread
            postId={data.post.id}
            comments={data.comments}
            userVotes={data.userVotes as Record<string, VoteValue>}
            locked={isLocked ?? false}
          />
        )}
      </div>
    </Layout>
  );
}
