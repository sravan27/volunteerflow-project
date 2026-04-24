import { useEffect, useState, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { ChevronLeft, CheckCircle, Trash2, Lock, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import Layout from '@/components/Layout';
import { useAdminGuard } from '@/hooks/useAdminGuard';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';
import type { ForumPost, ForumComment } from '@/lib/forum.types';

interface ModPost extends ForumPost {
  communityName           ?: string;
  automatedModerationResult?: unknown;
  aiModerationResult       ?: unknown;
}
interface ModComment extends ForumComment {
  postTitle                ?: string;
  communityName            ?: string;
  automatedModerationResult?: unknown;
  aiModerationResult       ?: unknown;
}
interface QueueData {
  posts   : ModPost[];
  comments: ModComment[];
}

type ContentAction = 'approve' | 'remove' | 'lock' | 'restore' | 'pending_review';

const ACTION_CONFIG: Record<ContentAction, { label: string; icon: React.ElementType; className: string; targetTypes: ('post' | 'comment')[] }> = {
  approve       : { label: 'Approve',  icon: CheckCircle, className: 'text-success-600 dark:text-success-400 hover:bg-success-50 dark:hover:bg-success-900/20',  targetTypes: ['post', 'comment'] },
  remove        : { label: 'Remove',   icon: Trash2,      className: 'text-danger-600 dark:text-danger-400 hover:bg-danger-50 dark:hover:bg-danger-900/20',      targetTypes: ['post', 'comment'] },
  lock          : { label: 'Lock',     icon: Lock,        className: 'text-warning-600 dark:text-warning-400 hover:bg-warning-50 dark:hover:bg-warning-900/20',  targetTypes: ['post'] },
  restore       : { label: 'Restore',  icon: RefreshCw,   className: 'text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20', targetTypes: ['post', 'comment'] },
  pending_review: { label: 'Re-queue', icon: RefreshCw,   className: 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800',   targetTypes: ['post', 'comment'] },
};

function RationaleAccordion({ auto, ai }: { auto: unknown; ai: unknown }) {
  const [open, setOpen] = useState(false);
  if (!auto && !ai) return null;

  const autoResult = auto as { decision?: string; rationale?: string; categories?: string[] } | null;
  const aiResult   = ai   as { decision?: string; rationale?: string; severity?: string; confidence?: number } | null;

  return (
    <div className="mt-2">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors"
      >
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        Moderation rationale
      </button>
      {open && (
        <div className="mt-1.5 text-xs space-y-1.5 pl-3 border-l-2 border-neutral-100 dark:border-neutral-800">
          {autoResult && (
            <p className="text-neutral-500 dark:text-neutral-400">
              <span className="font-medium">Rules:</span> {autoResult.rationale ?? autoResult.decision ?? '—'}
              {autoResult.categories?.length ? ` [${autoResult.categories.join(', ')}]` : ''}
            </p>
          )}
          {aiResult && (
            <p className="text-neutral-500 dark:text-neutral-400">
              <span className="font-medium">AI:</span> {aiResult.rationale ?? aiResult.decision ?? '—'}
              {aiResult.severity ? ` · severity: ${aiResult.severity}` : ''}
              {aiResult.confidence != null ? ` · confidence: ${Math.round(aiResult.confidence * 100)}%` : ''}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ActionButtons({
  targetType,
  targetId,
  onAction,
}: {
  targetType: 'post' | 'comment';
  targetId  : string;
  onAction  : (targetType: 'post' | 'comment', targetId: string, action: ContentAction) => void;
}) {
  const actions = (Object.entries(ACTION_CONFIG) as [ContentAction, typeof ACTION_CONFIG[ContentAction]][])
    .filter(([, cfg]) => cfg.targetTypes.includes(targetType));

  return (
    <div className="flex items-center gap-1 flex-wrap mt-3">
      {actions.map(([action, cfg]) => {
        const Icon = cfg.icon;
        return (
          <button
            key={action}
            onClick={() => onAction(targetType, targetId, action)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-transparent transition-colors ${cfg.className}`}
          >
            <Icon className="w-3.5 h-3.5" />
            {cfg.label}
          </button>
        );
      })}
    </div>
  );
}

export default function ModerationQueue() {
  const guard = useAdminGuard();
  const [data,    setData]    = useState<QueueData>({ posts: [], comments: [] });
  const [loading, setLoading] = useState(true);
  const [actioned, setActioned] = useState<Set<string>>(new Set());
  const [tab,     setTab]     = useState<'posts' | 'comments'>('posts');

  const load = useCallback(() => {
    if (guard !== 'allowed') return;
    setLoading(true);
    api.get<QueueData>('/forum/admin/moderation')
      .then(setData)
      .catch(() => toast.error('Failed to load moderation queue.'))
      .finally(() => setLoading(false));
  }, [guard]);

  useEffect(() => { load(); }, [load]);

  async function handleAction(targetType: 'post' | 'comment', targetId: string, action: ContentAction) {
    try {
      await api.post('/forum/moderate', {
        ...(targetType === 'post' ? { post_id: targetId } : { comment_id: targetId }),
        action,
        source: 'manual',
      });
      toast.success(`${ACTION_CONFIG[action].label} applied.`);
      setActioned((prev) => new Set([...prev, targetId]));
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message ?? 'Action failed.');
    }
  }

  if (guard === 'loading') {
    return <Layout><div className="flex items-center justify-center h-64 text-neutral-400">Checking access…</div></Layout>;
  }

  const visiblePosts    = data.posts.filter((p) => !actioned.has(p.id));
  const visibleComments = data.comments.filter((c) => !actioned.has(c.id));

  return (
    <Layout>
      <Head><title>Moderation Queue · Forum Admin · VolunteerFlow</title></Head>

      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <Link href="/admin/forum" className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 mb-2 transition-colors">
              <ChevronLeft className="w-3.5 h-3.5" /> Forum Admin
            </Link>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Moderation Queue</h1>
            <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">Pending-review content flagged by rules or AI.</p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl p-1 mb-5 w-fit">
          {(['posts', 'comments'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                tab === t
                  ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              {t === 'posts' ? 'Posts' : 'Comments'}{' '}
              <span className="text-xs">({t === 'posts' ? visiblePosts.length : visibleComments.length})</span>
            </button>
          ))}
        </div>

        {loading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-28 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />)}
          </div>
        )}

        {!loading && tab === 'posts' && (
          visiblePosts.length === 0
            ? <p className="text-sm text-neutral-400 dark:text-neutral-500 text-center py-12">No posts pending review.</p>
            : (
              <div className="space-y-4">
                {visiblePosts.map((p) => (
                  <div key={p.id} className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 p-5">
                    <div className="flex items-start justify-between gap-3 mb-1">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 line-clamp-2">{p.title}</p>
                      <span className="text-[11px] text-neutral-400 dark:text-neutral-500 shrink-0">
                        {formatDistanceToNow(new Date(p.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      by {p.authorName ?? 'Unknown'} ·{' '}
                      {p.communityName ?? '—'}
                    </p>
                    <p className="text-sm text-neutral-700 dark:text-neutral-300 mt-2 line-clamp-3 whitespace-pre-wrap">
                      {p.body}
                    </p>
                    <RationaleAccordion auto={p.automatedModerationResult} ai={p.aiModerationResult} />
                    <ActionButtons targetType="post" targetId={p.id} onAction={handleAction} />
                  </div>
                ))}
              </div>
            )
        )}

        {!loading && tab === 'comments' && (
          visibleComments.length === 0
            ? <p className="text-sm text-neutral-400 dark:text-neutral-500 text-center py-12">No comments pending review.</p>
            : (
              <div className="space-y-4">
                {visibleComments.map((c) => (
                  <div key={c.id} className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 p-5">
                    <div className="flex items-start justify-between gap-3 mb-1">
                      <p className="text-xs text-neutral-400 dark:text-neutral-500">
                        Comment on: <span className="font-medium text-neutral-600 dark:text-neutral-300">{c.postTitle ?? '—'}</span>
                        {c.communityName ? ` · ${c.communityName}` : ''}
                      </p>
                      <span className="text-[11px] text-neutral-400 dark:text-neutral-500 shrink-0">
                        {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">by {c.authorName ?? 'Unknown'}</p>
                    <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap line-clamp-4">{c.body}</p>
                    <RationaleAccordion auto={c.automatedModerationResult} ai={c.aiModerationResult} />
                    <ActionButtons targetType="comment" targetId={c.id} onAction={handleAction} />
                  </div>
                ))}
              </div>
            )
        )}
      </div>
    </Layout>
  );
}
