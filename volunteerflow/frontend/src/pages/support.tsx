import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Layout from '@/components/Layout';
import { api, ApiError } from '@/lib/api';

// ── types ──────────────────────────────────────────────────────────────────

interface Ticket {
  id: string;
  subject: string;
  status: 'open' | 'pending' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  category: string;
  message_count: number;
  assigned_name: string | null;
  created_at: string;
  updated_at: string;
}

// ── badge helpers ──────────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
  open: 'Open', pending: 'Pending reply', in_progress: 'In progress',
  resolved: 'Resolved', closed: 'Closed',
};

const STATUS_COLOR: Record<string, string> = {
  open:        'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400',
  pending:     'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  in_progress: 'bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-400',
  resolved:    'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  closed:      'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-500',
};

const PRIORITY_DOT: Record<string, string> = {
  urgent: 'bg-red-500', high: 'bg-orange-500', normal: 'bg-gray-400', low: 'bg-gray-600',
};

function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ── new ticket form ────────────────────────────────────────────────────────

function NewTicketForm({ onCreated }: { onCreated: () => void }) {
  const [open,        setOpen]        = useState(false);
  const [subject,     setSubject]     = useState('');
  const [description, setDescription] = useState('');
  const [priority,    setPriority]    = useState('normal');
  const [category,    setCategory]    = useState('general');
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState('');
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    setSaving(true);
    setError('');
    try {
      const result = await api.post<{ ticket: { id: string } }>('/tickets', {
        subject: subject.trim(),
        description: description.trim(),
        priority,
        category,
      });
      setOpen(false);
      setSubject(''); setDescription(''); setPriority('normal'); setCategory('general');
      onCreated();
      router.push(`/support/${result.ticket.id}`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to create ticket';
      setError(msg);
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white font-semibold rounded-lg text-sm"
      >
        + New Ticket
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-lg shadow-2xl">
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white mb-4">Open a Support Ticket</h2>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 block mb-1">Subject</label>
            <input
              required
              className="w-full border border-neutral-200 dark:border-neutral-700 bg-transparent rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Brief summary of your issue"
              value={subject}
              onChange={e => setSubject(e.target.value)}
            />
          </div>

          <div>
            <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 block mb-1">Description</label>
            <textarea
              required
              rows={5}
              className="w-full border border-neutral-200 dark:border-neutral-700 bg-transparent rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Describe your issue in detail. Include steps to reproduce if applicable."
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 block mb-1">Category</label>
              <select
                className="w-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                value={category}
                onChange={e => setCategory(e.target.value)}
              >
                <option value="general">General</option>
                <option value="billing">Billing</option>
                <option value="technical">Technical</option>
                <option value="account">Account</option>
                <option value="feature_request">Feature Request</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300 block mb-1">Priority</label>
              <select
                className="w-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                value={priority}
                onChange={e => setPriority(e.target.value)}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          {error && <p className="text-red-500 text-sm">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex-1 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !subject.trim() || !description.trim()}
              className="flex-1 py-2 rounded-lg bg-primary-600 hover:bg-primary-500 text-white font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Creating…' : 'Create Ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── main page ──────────────────────────────────────────────────────────────

export default function SupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [total,   setTotal]   = useState(0);
  const [page,    setPage]    = useState(1);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const LIMIT = 20;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (filterStatus) params.set('status', filterStatus);

      const data = await api.get<{ tickets: Ticket[]; total: number }>(`/tickets?${params}`);
      setTickets(data.tickets ?? []);
      setTotal(data.total ?? 0);
    } catch {
      setError('Failed to load support tickets');
    } finally {
      setLoading(false);
    }
  }, [page, filterStatus]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.ceil(total / LIMIT);

  return (
    <Layout>
      <Head><title>Support — VolunteerFlow</title></Head>
      <div className="p-6 max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">Support</h1>
            <p className="text-sm text-neutral-500 mt-0.5">Get help from our team. We typically respond within 1 business day.</p>
          </div>
          <NewTicketForm onCreated={load} />
        </div>

        {/* Filter tabs */}
        <div className="flex gap-1 border-b border-neutral-200 dark:border-neutral-800">
          {[
            ['', 'All Tickets'],
            ['open', 'Open'],
            ['in_progress', 'In Progress'],
            ['pending', 'Awaiting Reply'],
            ['resolved', 'Resolved'],
          ].map(([val, label]) => (
            <button
              key={val}
              onClick={() => { setFilterStatus(val); setPage(1); }}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition -mb-px ${
                filterStatus === val
                  ? 'border-primary-600 text-primary-600 dark:text-primary-400'
                  : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {loading && (
          <div className="text-center py-12 text-neutral-400">Loading tickets…</div>
        )}

        {!loading && tickets.length === 0 && (
          <div className="text-center py-16">
            <div className="text-4xl mb-3">🎫</div>
            <p className="text-neutral-500 text-sm">
              {filterStatus ? 'No tickets with this status.' : 'No support tickets yet.'}
            </p>
            {!filterStatus && (
              <p className="text-neutral-400 text-xs mt-1">Click &ldquo;New Ticket&rdquo; to get help from our team.</p>
            )}
          </div>
        )}

        {!loading && tickets.length > 0 && (
          <div className="space-y-2">
            {tickets.map(t => (
              <Link
                key={t.id}
                href={`/support/${t.id}`}
                className="flex items-start gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 hover:border-primary-300 dark:hover:border-primary-700 transition group"
              >
                {/* Priority dot */}
                <div className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${PRIORITY_DOT[t.priority] ?? 'bg-gray-400'}`} />

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-neutral-900 dark:text-white group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate">
                    {t.subject}
                  </p>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="text-xs capitalize text-neutral-400">{t.category.replace('_', ' ')}</span>
                    {t.message_count > 0 && (
                      <span className="text-xs text-neutral-400">· {t.message_count} message{t.message_count !== 1 ? 's' : ''}</span>
                    )}
                    {t.assigned_name && (
                      <span className="text-xs text-neutral-400">· Assigned to {t.assigned_name}</span>
                    )}
                  </div>
                </div>

                {/* Right: status + time */}
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[t.status] ?? STATUS_COLOR.closed}`}>
                    {STATUS_LABEL[t.status] ?? t.status}
                  </span>
                  <span className="text-xs text-neutral-400">{relTime(t.updated_at)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* Pagination */}
        {pages > 1 && (
          <div className="flex items-center justify-between text-sm text-neutral-500 pt-2">
            <span>{total} total</span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => p - 1)}
                className="px-3 py-1 rounded border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed"
              >Prev</button>
              <span className="px-2 py-1">{page} / {pages}</span>
              <button
                disabled={page >= pages}
                onClick={() => setPage(p => p + 1)}
                className="px-3 py-1 rounded border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed"
              >Next</button>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
