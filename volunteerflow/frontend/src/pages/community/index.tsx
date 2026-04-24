import { useState, useEffect } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Users2, MessageSquare } from 'lucide-react';
import Layout from '@/components/Layout';
import { api } from '@/lib/api';
import type { Community } from '@/lib/forum.types';

export default function CommunityDirectory() {
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState<string | null>(null);

  useEffect(() => {
    api.get<Community[]>('/forum/communities')
      .then(setCommunities)
      .catch((err) => setError(err.message ?? 'Failed to load communities.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Layout>
      <Head><title>Community · VolunteerFlow</title></Head>

      <div className="max-w-3xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <Users2 className="w-5 h-5 text-primary-600" />
              Community
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              Discussions, questions, and resources for volunteers and organizations.
            </p>
          </div>
        </div>

        {loading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
            ))}
          </div>
        )}

        {error && (
          <p className="text-sm text-danger-600 dark:text-danger-400">{error}</p>
        )}

        {!loading && !error && communities.length === 0 && (
          <p className="text-sm text-neutral-400 dark:text-neutral-500 text-center py-12">
            No communities available yet.
          </p>
        )}

        <div className="space-y-3">
          {communities.map((c) => (
            <Link
              key={c.id}
              href={`/community/${c.slug}`}
              className="block bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 p-5 hover:border-neutral-200 dark:hover:border-neutral-700 hover:shadow-sm transition-all"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-lg shrink-0">
                  {c.icon ?? '💬'}
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{c.name}</h2>
                  {c.description && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 line-clamp-2">{c.description}</p>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    <span className="flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500">
                      <MessageSquare className="w-3.5 h-3.5" />
                      {c.postCount ?? 0} posts
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </Layout>
  );
}
