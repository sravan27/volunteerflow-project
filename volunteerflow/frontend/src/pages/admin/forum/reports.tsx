import { useEffect, useState, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { ChevronLeft, Flag, CheckCircle, XCircle, RefreshCw } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import Layout from '@/components/Layout';
import { useAdminGuard } from '@/hooks/useAdminGuard';
import { api } from '@/lib/api';
import toast from 'react-hot-toast';

interface Report {
  id              : string;
  reporterUserId  : string;
  reporterName    : string | null;
  postId          : string | null;
  commentId       : string | null;
  reason          : string;
  details         : string | null;
  status          : 'pending' | 'reviewed' | 'dismissed' | 'actioned';
  contentPreview  : string | null;
  createdAt       : string;
  reviewedAt      : string | null;
  reviewedBy      : string | null;
}

type StatusFilter = 'pending' | 'reviewed' | 'dismissed' | 'actioned';

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'pending',   label: 'Pending' },
  { value: 'reviewed',  label: 'Reviewed' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'actioned',  label: 'Actioned' },
];

const REASON_LABELS: Record<string, string> = {
  spam         : 'Spam or scam',
  harassment   : 'Harassment',
  hate_speech  : 'Hate speech',
  misinformation: 'Misinformation',
  doxxing      : 'Sharing personal info',
  off_topic    : 'Off-topic',
  other        : 'Other',
};

function ReviewModal({
  report,
  onClose,
  onReviewed,
}: {
  report    : Report;
  onClose   : () => void;
  onReviewed: (id: string, status: string) => void;
}) {
  const [action, setAction] = useState<'reviewed' | 'dismissed' | 'actioned'>('reviewed');
  const [notes,  setNotes]  = useState('');
  const [busy,   setBusy]   = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/forum/admin/reports/${report.id}/review`, { status: action, notes: notes.trim() || undefined });
      toast.success(`Report marked as ${action}.`);
      onReviewed(report.id, action);
      onClose();
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message ?? 'Failed to update report.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-md">
        <div className="px-5 pt-5 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <Flag className="w-4 h-4 text-danger-500" />
            Review report
          </h2>
        </div>
        <div className="p-5 space-y-4">
          <div className="bg-neutral-50 dark:bg-neutral-800 rounded-xl p-3 text-sm">
            <p className="font-medium text-neutral-700 dark:text-neutral-300">{REASON_LABELS[report.reason] ?? report.reason}</p>
            {report.details && <p className="text-neutral-500 dark:text-neutral-400 mt-1 text-xs">{report.details}</p>}
            {report.contentPreview && (
              <p className="text-neutral-500 dark:text-neutral-400 mt-2 text-xs border-t border-neutral-200 dark:border-neutral-700 pt-2 line-clamp-3">
                Reported content: "{report.contentPreview}"
              </p>
            )}
          </div>

          <form onSubmit={submit} className="space-y-3">
            <div>
              <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-2">Action</p>
              <div className="space-y-2">
                {([
                  { value: 'reviewed',  label: 'Mark reviewed',  description: 'Reviewed — content stays' },
                  { value: 'actioned',  label: 'Actioned',       description: 'Content was moderated' },
                  { value: 'dismissed', label: 'Dismiss',        description: 'Report was unfounded' },
                ] as const).map((opt) => (
                  <label key={opt.value} className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="action"
                      value={opt.value}
                      checked={action === opt.value}
                      onChange={() => setAction(opt.value)}
                      className="mt-0.5 accent-primary-600"
                    />
                    <div>
                      <p className="text-sm text-neutral-700 dark:text-neutral-300 font-medium">{opt.label}</p>
                      <p className="text-xs text-neutral-400 dark:text-neutral-500">{opt.description}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">Notes (optional)</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={500}
                className="w-full text-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none"
                placeholder="Internal notes…"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Submit'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function ReportsAdmin() {
  const guard = useAdminGuard();
  const [reports,  setReports]  = useState<Report[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [filter,   setFilter]   = useState<StatusFilter>('pending');
  const [reviewing, setReviewing] = useState<Report | null>(null);

  const load = useCallback(() => {
    if (guard !== 'allowed') return;
    setLoading(true);
    api.get<Report[]>(`/forum/admin/reports?status=${filter}`)
      .then(setReports)
      .catch(() => toast.error('Failed to load reports.'))
      .finally(() => setLoading(false));
  }, [guard, filter]);

  useEffect(() => { load(); }, [load]);

  function handleReviewed(id: string, status: string) {
    setReports((prev) => prev.filter((r) => r.id !== id || status === filter));
  }

  if (guard === 'loading') {
    return <Layout><div className="flex items-center justify-center h-64 text-neutral-400">Checking access…</div></Layout>;
  }

  return (
    <Layout>
      <Head><title>Reports · Forum Admin · VolunteerFlow</title></Head>

      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <Link href="/admin/forum" className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 mb-2 transition-colors">
              <ChevronLeft className="w-3.5 h-3.5" /> Forum Admin
            </Link>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">User Reports</h1>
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

        {/* Status tabs */}
        <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl p-1 mb-5 w-fit">
          {STATUS_TABS.map((t) => (
            <button
              key={t.value}
              onClick={() => setFilter(t.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === t.value
                  ? 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-20 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />)}
          </div>
        )}

        {!loading && reports.length === 0 && (
          <div className="text-center py-12 flex flex-col items-center gap-2">
            <CheckCircle className="w-8 h-8 text-success-400" />
            <p className="text-sm text-neutral-400 dark:text-neutral-500">No {filter} reports.</p>
          </div>
        )}

        <div className="space-y-3">
          {reports.map((r) => (
            <div key={r.id} className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-100 dark:border-neutral-800 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-danger-50 dark:bg-danger-900/20 text-danger-600 dark:text-danger-400 text-[11px] font-medium">
                      <Flag className="w-2.5 h-2.5" />
                      {REASON_LABELS[r.reason] ?? r.reason}
                    </span>
                    <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                      {r.postId ? 'post' : 'comment'}
                    </span>
                  </div>
                  {r.contentPreview && (
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2 mb-1 italic">
                      "{r.contentPreview}"
                    </p>
                  )}
                  {r.details && (
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">Details: {r.details}</p>
                  )}
                  <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-1">
                    Reported by {r.reporterName ?? 'unknown'} · {formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.postId && (
                    <Link
                      href={`/community/${r.postId}`}
                      className="text-xs text-primary-600 dark:text-primary-400 hover:underline"
                    >
                      View post
                    </Link>
                  )}
                  {r.status === 'pending' && (
                    <button
                      onClick={() => setReviewing(r)}
                      className="px-3 py-1.5 text-xs font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
                    >
                      Review
                    </button>
                  )}
                  {r.status !== 'pending' && (
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                      r.status === 'actioned'
                        ? 'bg-success-50 dark:bg-success-900/20 text-success-600 dark:text-success-400'
                        : r.status === 'dismissed'
                        ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'
                        : 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400'
                    }`}>
                      {r.status === 'actioned' ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {r.status}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {reviewing && (
        <ReviewModal
          report={reviewing}
          onClose={() => setReviewing(null)}
          onReviewed={handleReviewed}
        />
      )}
    </Layout>
  );
}
