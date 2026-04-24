import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { PenSquare, ChevronLeft, ArrowUpDown, Clock } from 'lucide-react';
import Layout from '@/components/Layout';
import ForumPostCard from '@/components/forum/ForumPostCard';
import { api, buildQuery } from '@/lib/api';
import type { Community, ForumPost, UserVotes } from '@/lib/forum.types';

const PAGE_SIZE = 25;

type SortMode = 'newest' | 'top';

export default function CommunityFeed() {
  const router = useRouter();
  const slug   = router.query.slug as string | undefined;

  const [community, setCommunity] = useState<Community | null>(null);
  const [posts,     setPosts]     = useState<ForumPost[]>([]);
  const [userVotes, setUserVotes] = useState<UserVotes>({});
  const [sort,      setSort]      = useState<SortMode>('newest');
  const [tag,       setTag]       = useState<string>('');
  const [offset,    setOffset]    = useState(0);
  const [hasMore,   setHasMore]   = useState(true);
  const [loading,   setLoading]   = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error,     setError]     = useState<string | null>(null);

  // Fetch community info once
  useEffect(() => {
    if (!slug) return;
    api.get<Community>(`/forum/communities/${slug}`)
      .then(setCommunity)
      .catch((err) => setError(err.message ?? 'Community not found.'));
  }, [slug]);

  // Fetch posts whenever community/sort/tag changes
  const fetchPosts = useCallback(async (newOffset: number, append: boolean) => {
    if (!community) return;
    if (newOffset === 0) setLoading(true); else setLoadingMore(true);
    setError(null);
    try {
      const q = buildQuery({ sort, tag: tag || undefined, limit: PAGE_SIZE, offset: newOffset });
      const data = await api.get<{ posts: ForumPost[]; userVotes: UserVotes }>(
        `/forum/communities/${community.slug}/posts${q}`
      );
      setPosts((prev) => append ? [...prev, ...data.posts] : data.posts);
      setUserVotes((prev) => ({ ...prev, ...data.userVotes }));
      setHasMore(data.posts.length === PAGE_SIZE);
      setOffset(newOffset + data.posts.length);
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to load posts.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [community, sort, tag]);

  useEffect(() => {
    if (!community) return;
    setOffset(0);
    setPosts([]);
    fetchPosts(0, false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [community, sort, tag]);

  if (!slug) return null;

  return (
    <Layout>
      <Head>
        <title>{community ? `${community.name} · Community` : 'Community'} · VolunteerFlow</title>
      </Head>

      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Back + header */}
        <div className="mb-6">
          <Link
            href="/community"
            className="inline-flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 mb-3 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> All communities
          </Link>

          {community && (
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-2xl shrink-0">
                {community.icon ?? '💬'}
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{community.name}</h1>
                {community.description && (
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">{community.description}</p>
                )}
              </div>
              <Link
                href={`/community/new-post?community=${slug}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-xl transition-colors shrink-0"
              >
                <PenSquare className="w-4 h-4" />
                New post
              </Link>
            </div>
          )}
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-3 mb-4 flex-wrap">
          <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl p-1">
            {(['newest', 'top'] as SortMode[]).map((s) => (
              <button
                key={s}
                onClick={() => setSort(s)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  sort === s
                    ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'
                }`}
              >
                {s === 'newest' ? <Clock className="w-3.5 h-3.5" /> : <ArrowUpDown className="w-3.5 h-3.5" />}
                {s === 'newest' ? 'New' : 'Top'}
              </button>
            ))}
          </div>

          <input
            type="text"
            placeholder="Filter by tag…"
            value={tag}
            onChange={(e) => setTag(e.target.value.replace(/\s+/g, '').toLowerCase())}
            className="px-3 py-1.5 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 w-36"
          />
        </div>

        {error && (
          <p className="text-sm text-danger-600 dark:text-danger-400 mb-4">{error}</p>
        )}

        {loading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
            ))}
          </div>
        )}

        {!loading && posts.length === 0 && !error && (
          <div className="text-center py-16">
            <p className="text-sm text-neutral-400 dark:text-neutral-500">No posts yet.</p>
            <Link
              href={`/community/new-post?community=${slug}`}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-xl transition-colors"
            >
              <PenSquare className="w-4 h-4" />
              Be the first to post
            </Link>
          </div>
        )}

        <div className="space-y-3">
          {posts.map((p) => (
            <ForumPostCard
              key={p.id}
              post={p}
              communitySlug={slug}
              userVote={userVotes[p.id] ?? null}
            />
          ))}
        </div>

        {hasMore && !loading && (
          <div className="flex justify-center mt-6">
            <button
              onClick={() => fetchPosts(offset, true)}
              disabled={loadingMore}
              className="px-6 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors disabled:opacity-50"
            >
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </Layout>
  );
}
