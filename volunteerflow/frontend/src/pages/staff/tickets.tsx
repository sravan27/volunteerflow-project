import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import { PERMISSIONS } from '@/lib/staffPermissions';

// ── types ──────────────────────────────────────────────────────────────────

interface Ticket {
  id: string;
  org_id: string;
  org_name: string;
  subject: string;
  status: 'open' | 'pending' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  category: string;
  assigned_name: string | null;
  message_count: number;
  updated_at: string;
  created_at: string;
}

interface Stats {
  total: number; open: number; in_progress: number; pending: number;
  resolved: number; urgent: number; unassigned: number;
}

// ── badge helpers ──────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  open:        'bg-blue-500/15 text-blue-400 border-blue-500/30',
  pending:     'bg-amber-500/15 text-amber-400 border-amber-500/30',
  in_progress: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  resolved:    'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  closed:      'bg-gray-700 text-gray-400 border-gray-600',
};

const PRIORITY_COLORS: Record<string, string> = {
  urgent: 'bg-red-500/15 text-red-400 border-red-500/30',
  high:   'bg-orange-500/15 text-orange-400 border-orange-500/30',
  normal: 'bg-gray-700 text-gray-400 border-gray-600',
  low:    'bg-gray-800 text-gray-500 border-gray-700',
};

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${color}`}>
      {label}
    </span>
  );
}

function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 2)   return 'just now';
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)  return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ── stat card ──────────────────────────────────────────────────────────────

function StatCard({ label, value, highlight }: { label: string; value: number | null; highlight?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 flex flex-col justify-between min-h-[80px] ${
      highlight ? 'border-amber-500/40 bg-amber-500/10' : 'border-gray-800 bg-gray-900'
    }`}>
      <span className="text-xs text-gray-500 uppercase tracking-wider">{label}</span>
      <span className={`text-2xl font-bold mt-1 ${highlight ? 'text-amber-400' : 'text-white'}`}>
        {value ?? '—'}
      </span>
    </div>
  );
}

// ── main page ──────────────────────────────────────────────────────────────

export default function StaffTicketsPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [stats,   setStats]   = useState<Stats | null>(null);
  const [total,   setTotal]   = useState(0);
  const [page,    setPage]    = useState(1);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');

  // Filters
  const [filterStatus,   setFilterStatus]   = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [search,         setSearch]         = useState('');

  const LIMIT = 25;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (filterStatus)   params.set('status',   filterStatus);
      if (filterPriority) params.set('priority', filterPriority);
      if (filterCategory) params.set('category', filterCategory);
      if (search)         params.set('q',        search);

      const [data, statsData] = await Promise.all([
        staffApi.get(`/tickets?${params}`) as Promise<{ tickets: Ticket[]; total: number }>,
        staffApi.get('/tickets/meta/stats')  as Promise<{ stats: Stats }>,
      ]);
      setTickets(data.tickets ?? []);
      setTotal(data.total ?? 0);
      setStats(statsData.stats ?? null);
    } catch {
      setError('Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [page, filterStatus, filterPriority, filterCategory, search]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.ceil(total / LIMIT);

  return (
    <StaffLayout requiredPerm={PERMISSIONS.TICKETS_VIEW}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-white">Support Tickets</h1>
            <p className="text-sm text-gray-500 mt-0.5">Manage inbound support requests from organizations</p>
          </div>
        </div>

        {/* Stats row */}
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <StatCard label="Total"       value={stats.total}       />
            <StatCard label="Open"        value={stats.open}        highlight={stats.open > 0} />
            <StatCard label="Pending"     value={stats.pending}     highlight={stats.pending > 0} />
            <StatCard label="In Progress" value={stats.in_progress} />
            <StatCard label="Resolved"    value={stats.resolved}    />
            <StatCard label="Urgent"      value={stats.urgent}      highlight={stats.urgent > 0} />
            <StatCard label="Unassigned"  value={stats.unassigned}  highlight={stats.unassigned > 0} />
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-center">
          <input
            className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-amber-500"
            placeholder="Search subject or org…"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
          />
          {[
            { label: 'Status', value: filterStatus, set: setFilterStatus,
              options: [['', 'All statuses'], ['open','Open'], ['pending','Pending'], ['in_progress','In Progress'], ['resolved','Resolved'], ['closed','Closed']] },
            { label: 'Priority', value: filterPriority, set: setFilterPriority,
              options: [['','All priorities'], ['urgent','Urgent'], ['high','High'], ['normal','Normal'], ['low','Low']] },
            { label: 'Category', value: filterCategory, set: setFilterCategory,
              options: [['','All categories'], ['billing','Billing'], ['technical','Technical'], ['account','Account'], ['general','General'], ['feature_request','Feature Request'], ['other','Other']] },
          ].map(({ value, set, options }) => (
            <select
              key={options[0][0]}
              className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-gray-300 focus:outline-none focus:border-amber-500"
              value={value}
              onChange={e => { set(e.target.value); setPage(1); }}
            >
              {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          ))}
          {(filterStatus || filterPriority || filterCategory || search) && (
            <button
              className="text-xs text-gray-500 hover:text-gray-300 underline"
              onClick={() => { setFilterStatus(''); setFilterPriority(''); setFilterCategory(''); setSearch(''); setPage(1); }}
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Table */}
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <div className="rounded-xl border border-gray-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-900 border-b border-gray-800 text-left">
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Subject</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Organization</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Priority</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Category</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Assigned</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-semibold uppercase tracking-wider">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {loading && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">Loading…</td></tr>
              )}
              {!loading && tickets.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-500">No tickets found</td></tr>
              )}
              {!loading && tickets.map(t => (
                <tr key={t.id} className="bg-gray-950 hover:bg-gray-900 transition">
                  <td className="px-4 py-3 max-w-xs">
                    <Link href={`/staff/tickets/${t.id}`} className="text-white hover:text-amber-400 font-medium truncate block">
                      {t.subject}
                    </Link>
                    {t.message_count > 0 && (
                      <span className="text-xs text-gray-600">{t.message_count} message{t.message_count !== 1 ? 's' : ''}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-300 text-xs">
                    <Link href={`/staff/orgs/${t.org_id}`} className="hover:text-amber-400">{t.org_name}</Link>
                  </td>
                  <td className="px-4 py-3">
                    <Badge label={t.status.replace('_', ' ')} color={STATUS_COLORS[t.status] ?? STATUS_COLORS.closed} />
                  </td>
                  <td className="px-4 py-3">
                    <Badge label={t.priority} color={PRIORITY_COLORS[t.priority] ?? PRIORITY_COLORS.normal} />
                  </td>
                  <td className="px-4 py-3 text-gray-400 text-xs capitalize">{t.category.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-gray-400 text-xs">{t.assigned_name ?? <span className="text-gray-600 italic">Unassigned</span>}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{relTime(t.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pages > 1 && (
          <div className="flex items-center justify-between text-sm text-gray-500">
            <span>{total} total</span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => p - 1)}
                className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >Prev</button>
              <span className="px-2 py-1">{page} / {pages}</span>
              <button
                disabled={page >= pages}
                onClick={() => setPage(p => p + 1)}
                className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >Next</button>
            </div>
          </div>
        )}
      </div>
    </StaffLayout>
  );
}
