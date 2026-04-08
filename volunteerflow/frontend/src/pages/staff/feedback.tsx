import { useCallback, useEffect, useState } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';

// ─── Types ────────────────────────────────────────────────────────────────────

interface FeedbackItem {
  id: string;
  org_id: string;
  org_name: string;
  type: 'suggestion' | 'feedback';
  message: string;
  status: 'new' | 'reviewed';
  created_at: string;
}

interface Testimonial {
  id: string;
  org_id: string;
  org_name: string;
  rating: number;
  message: string;
  status: 'pending' | 'approved' | 'rejected';
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

type Tab = 'feedback' | 'testimonials';
type TmslFilter = 'all' | 'pending' | 'approved' | 'rejected';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function Stars({ rating }: { rating: number }) {
  return (
    <span className="text-yellow-400 text-sm tracking-tight" aria-label={`${rating} out of 5 stars`}>
      {'★'.repeat(rating)}{'☆'.repeat(5 - rating)}
    </span>
  );
}

function Badge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending:  'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
    approved: 'bg-green-100  text-green-800  dark:bg-green-900/30  dark:text-green-300',
    rejected: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400',
    new:      'bg-blue-100   text-blue-800   dark:bg-blue-900/30   dark:text-blue-300',
    reviewed: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-700 dark:text-neutral-400',
  };
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium capitalize ${map[status] ?? ''}`}>
      {status}
    </span>
  );
}

// ─── Feedback tab (existing behaviour preserved) ──────────────────────────────

function FeedbackTab() {
  const [items, setItems]           = useState<FeedbackItem[]>([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await staffApi.get('/feedback') as { data: FeedbackItem[] };
      setItems(res.data ?? []);
    } catch {
      setError('Failed to load feedback.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadItems(); }, [loadItems]);

  async function toggleStatus(item: FeedbackItem) {
    const newStatus = item.status === 'new' ? 'reviewed' : 'new';
    setTogglingId(item.id);
    try {
      await staffApi.patch(`/feedback/${item.id}/status`, { status: newStatus });
      await loadItems();
    } catch {
      await loadItems();
    } finally {
      setTogglingId(null);
    }
  }

  if (loading) return <p className="text-sm text-neutral-400 py-8 text-center">Loading…</p>;
  if (error)   return <p className="text-sm text-red-500 py-4">{error}</p>;
  if (!items.length) return <p className="text-sm text-neutral-400 py-8 text-center">No feedback yet.</p>;

  return (
    <div className="space-y-2">
      {items.map(item => (
        <div key={item.id} className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 overflow-hidden">
          <button
            className="w-full flex items-center justify-between px-5 py-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
            onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Badge status={item.status} />
              <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200 truncate">
                {item.org_name || item.org_id}
              </span>
              <span className="text-xs text-neutral-400 hidden sm:block">{item.type}</span>
            </div>
            <span className="text-xs text-neutral-400 shrink-0 ml-4">
              {new Date(item.created_at).toLocaleDateString()}
            </span>
          </button>
          {expandedId === item.id && (
            <div className="px-5 pb-4 border-t border-neutral-100 dark:border-neutral-700 pt-3 space-y-3">
              <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">{item.message}</p>
              <button
                onClick={() => toggleStatus(item)}
                disabled={togglingId === item.id}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
              >
                {togglingId === item.id ? 'Saving…' : item.status === 'new' ? 'Mark reviewed' : 'Mark as new'}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Testimonials tab ─────────────────────────────────────────────────────────

function TestimonialsTab() {
  const [items, setItems]       = useState<Testimonial[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [filter, setFilter]     = useState<TmslFilter>('all');
  const [actingId, setActingId] = useState<string | null>(null);

  const loadItems = useCallback(async (f: TmslFilter) => {
    setLoading(true);
    setError('');
    try {
      const query = f !== 'all' ? `?status=${f}` : '';
      const res = await staffApi.get(`/onboarding/testimonials${query}`) as { data: Testimonial[] };
      setItems(res.data ?? []);
    } catch {
      setError('Failed to load testimonials.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadItems(filter); }, [loadItems, filter]);

  async function setStatus(id: string, status: 'approved' | 'rejected') {
    setActingId(id);
    try {
      await staffApi.patch(`/onboarding/testimonials/${id}/status`, { status });
      await loadItems(filter);
    } catch {
      await loadItems(filter);
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="flex gap-2 flex-wrap">
        {(['all','pending','approved','rejected'] as TmslFilter[]).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 rounded-full text-xs font-medium capitalize transition-colors ${
              filter === f
                ? 'bg-blue-600 text-white'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading && <p className="text-sm text-neutral-400 py-8 text-center">Loading…</p>}
      {error   && <p className="text-sm text-red-500 py-4">{error}</p>}
      {!loading && !error && !items.length && (
        <p className="text-sm text-neutral-400 py-8 text-center">No testimonials yet.</p>
      )}

      {!loading && !error && items.map(t => (
        <div
          key={t.id}
          className={`rounded-xl border p-5 space-y-2 bg-white dark:bg-neutral-900 transition-opacity ${
            t.status === 'rejected'
              ? 'border-neutral-200 dark:border-neutral-700 opacity-50'
              : t.status === 'approved'
              ? 'border-l-4 border-l-green-500 border-neutral-200 dark:border-neutral-700'
              : 'border-neutral-200 dark:border-neutral-700'
          }`}
        >
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{t.org_name}</span>
              <Stars rating={t.rating} />
              <Badge status={t.status} />
            </div>
            <span className="text-xs text-neutral-400">{new Date(t.submitted_at).toLocaleDateString()}</span>
          </div>

          <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">{t.message}</p>

          {t.status === 'pending' && (
            <div className="flex gap-3 pt-1">
              <button
                onClick={() => setStatus(t.id, 'approved')}
                disabled={actingId === t.id}
                className="text-xs font-semibold text-green-600 dark:text-green-400 hover:underline disabled:opacity-50"
              >
                {actingId === t.id ? '…' : 'Approve'}
              </button>
              <button
                onClick={() => setStatus(t.id, 'rejected')}
                disabled={actingId === t.id}
                className="text-xs font-semibold text-red-500 dark:text-red-400 hover:underline disabled:opacity-50"
              >
                {actingId === t.id ? '…' : 'Reject'}
              </button>
            </div>
          )}

          {t.reviewed_by && (
            <p className="text-xs text-neutral-400">
              Reviewed by {t.reviewed_by}{t.reviewed_at ? ` · ${new Date(t.reviewed_at).toLocaleDateString()}` : ''}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StaffFeedbackPage() {
  const [tab, setTab] = useState<Tab>('feedback');

  return (
    <StaffLayout>
      <div className="max-w-3xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-6">
          Feedback &amp; Testimonials
        </h1>

        {/* Tab bar */}
        <div className="flex gap-1 mb-6 border-b border-neutral-200 dark:border-neutral-700">
          {(['feedback','testimonials'] as Tab[]).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium capitalize border-b-2 transition-colors -mb-px ${
                tab === t
                  ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'feedback'     && <FeedbackTab />}
        {tab === 'testimonials' && <TestimonialsTab />}
      </div>
    </StaffLayout>
  );
}
