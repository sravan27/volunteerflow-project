import { useState, useEffect, useCallback } from 'react';
import { api } from '@/lib/api';
import Head from 'next/head';
import Link from 'next/link';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import { PlanGate } from '@/components/PlanGate';
import {
  ArrowLeftRight,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Search,
  ChevronDown,
  User,
  Calendar,
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────────────────

interface SwapRequest {
  id: string;
  eventId: string;
  eventTitle: string | null;
  shiftId: string;
  shiftName: string | null;
  shiftDate: string | null;
  shiftStartTime: string | null;
  shiftEndTime: string | null;
  requesterId: string;
  requesterName: string | null;
  requesterAppId: string;
  acceptorId: string | null;
  acceptorName: string | null;
  reason: string;
  status: string;
  adminNote: string;
  createdAt: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function statusMeta(status: string): { label: string; icon: typeof Clock; bg: string; text: string } {
  switch (status) {
    case 'open':          return { label: 'Open',             icon: Clock,         bg: 'bg-blue-100 dark:bg-blue-900/30',    text: 'text-blue-700 dark:text-blue-400' };
    case 'pending_admin': return { label: 'Pending Approval', icon: AlertCircle,   bg: 'bg-amber-100 dark:bg-amber-900/30',  text: 'text-amber-700 dark:text-amber-400' };
    case 'approved':      return { label: 'Approved',         icon: CheckCircle,   bg: 'bg-success-100 dark:bg-success-900/30', text: 'text-success-700 dark:text-success-400' };
    case 'rejected':      return { label: 'Rejected',         icon: XCircle,       bg: 'bg-danger-100 dark:bg-danger-900/30',   text: 'text-danger-700 dark:text-danger-400' };
    case 'cancelled':     return { label: 'Cancelled',        icon: XCircle,       bg: 'bg-neutral-100 dark:bg-neutral-700',    text: 'text-neutral-500 dark:text-neutral-400' };
    default:              return { label: status,             icon: AlertCircle,   bg: 'bg-neutral-100 dark:bg-neutral-700',    text: 'text-neutral-500 dark:text-neutral-400' };
  }
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Action Modal ──────────────────────────────────────────────────────────────

function ActionModal({
  swap, action, onConfirm, onClose,
}: {
  swap: SwapRequest;
  action: 'approve' | 'reject';
  onConfirm: (note: string) => Promise<void>;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    setSaving(true);
    try { await onConfirm(note); } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl p-6 space-y-4">
        <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
          {action === 'approve' ? 'Approve Swap Request' : 'Reject Swap Request'}
        </h3>

        <div className="rounded-xl bg-neutral-50 dark:bg-neutral-700/50 p-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-neutral-500 dark:text-neutral-400">Event</span>
            <span className="font-medium text-neutral-800 dark:text-neutral-100">{swap.eventTitle ?? swap.eventId}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-500 dark:text-neutral-400">Shift</span>
            <span className="font-medium text-neutral-800 dark:text-neutral-100">
              {swap.shiftName ?? swap.shiftId}{swap.shiftDate ? ` · ${swap.shiftDate}` : ''}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-500 dark:text-neutral-400">Offered by</span>
            <span className="font-medium text-neutral-800 dark:text-neutral-100">{swap.requesterName ?? swap.requesterId}</span>
          </div>
          {swap.acceptorName && (
            <div className="flex justify-between">
              <span className="text-neutral-500 dark:text-neutral-400">Accepted by</span>
              <span className="font-medium text-neutral-800 dark:text-neutral-100">{swap.acceptorName}</span>
            </div>
          )}
        </div>

        {action === 'approve' && (
          <div className="rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3">
            <p className="text-xs text-blue-700 dark:text-blue-400">
              This will cancel <strong>{swap.requesterName ?? 'the requester'}</strong>&apos;s signup and create a new approved signup for <strong>{swap.acceptorName ?? 'the acceptor'}</strong> on this shift.
            </p>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
            Admin note <span className="font-normal text-neutral-400">(optional)</span>
          </label>
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder={action === 'approve' ? 'e.g. Swap approved per coordinator request' : 'e.g. Insufficient advance notice'}
            rows={2}
            className="w-full text-sm border border-neutral-200 dark:border-neutral-600 rounded-xl p-3 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 resize-none focus:outline-none focus:ring-2 focus:ring-primary-400"
          />
        </div>

        <div className="flex gap-3 pt-1">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl text-sm font-semibold border border-neutral-200 dark:border-neutral-600 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors">
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving}
            className={`flex-1 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-60 transition-colors ${action === 'approve' ? 'bg-success-600 hover:bg-success-700' : 'bg-danger-600 hover:bg-danger-700'}`}
          >
            {saving ? '…' : action === 'approve' ? 'Approve' : 'Reject'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Swap Row ──────────────────────────────────────────────────────────────────

function SwapRow({ swap, onAction }: { swap: SwapRequest; onAction: (s: SwapRequest, a: 'approve' | 'reject') => void }) {
  const [expanded, setExpanded] = useState(false);
  const meta = statusMeta(swap.status);
  const StatusIcon = meta.icon;
  const canAct = swap.status === 'pending_admin';

  return (
    <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden">
      {/* Main row */}
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center gap-3 p-4 text-left hover:bg-neutral-50 dark:hover:bg-neutral-700/30 transition-colors"
      >
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${meta.bg}`}>
          <StatusIcon className={`w-4 h-4 ${meta.text}`} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
            {swap.eventTitle ?? swap.eventId}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
            {swap.shiftName ?? swap.shiftId}{swap.shiftDate ? ` · ${swap.shiftDate}` : ''}{swap.shiftStartTime ? ` · ${swap.shiftStartTime}–${swap.shiftEndTime}` : ''}
          </p>
        </div>
        <span className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${meta.bg} ${meta.text}`}>
          {meta.label}
        </span>
        <ChevronDown className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-neutral-100 dark:border-neutral-700 px-4 pb-4 pt-3 space-y-3">
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
            <div className="flex items-center gap-2">
              <User className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <span className="text-neutral-500 dark:text-neutral-400">Offered by</span>
              <Link href={`/volunteers/${swap.requesterId}`} className="font-medium text-primary-600 dark:text-primary-400 hover:underline truncate">
                {swap.requesterName ?? swap.requesterId}
              </Link>
            </div>
            {swap.acceptorId && (
              <div className="flex items-center gap-2">
                <User className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                <span className="text-neutral-500 dark:text-neutral-400">Accepted by</span>
                <Link href={`/volunteers/${swap.acceptorId}`} className="font-medium text-primary-600 dark:text-primary-400 hover:underline truncate">
                  {swap.acceptorName ?? swap.acceptorId}
                </Link>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <span className="text-neutral-500 dark:text-neutral-400">Requested</span>
              <span className="font-medium text-neutral-700 dark:text-neutral-200">{fmtDate(swap.createdAt)}</span>
            </div>
          </div>

          {swap.reason && (
            <div className="rounded-lg bg-neutral-50 dark:bg-neutral-700/40 px-3 py-2">
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Reason: <span className="italic text-neutral-600 dark:text-neutral-300">{swap.reason}</span></p>
            </div>
          )}

          {swap.adminNote && (
            <div className="rounded-lg bg-neutral-50 dark:bg-neutral-700/40 px-3 py-2">
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Admin note: <span className="text-neutral-600 dark:text-neutral-300">{swap.adminNote}</span></p>
            </div>
          )}

          {swap.status === 'open' && !swap.acceptorId && (
            <p className="text-xs text-neutral-400 dark:text-neutral-500 italic">Waiting for a volunteer to accept this swap offer.</p>
          )}

          {canAct && (
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => onAction(swap, 'approve')}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-success-600 hover:bg-success-700 text-white transition-colors"
              >
                <CheckCircle className="w-4 h-4" /> Approve
              </button>
              <button
                onClick={() => onAction(swap, 'reject')}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-danger-50 dark:bg-danger-900/20 text-danger-600 dark:text-danger-400 hover:bg-danger-100 dark:hover:bg-danger-900/40 border border-danger-200 dark:border-danger-800 transition-colors"
              >
                <XCircle className="w-4 h-4" /> Reject
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ShiftSwaps() {
  const [swaps, setSwaps]         = useState<SwapRequest[]>([]);
  const [loading, setLoading]     = useState(true);
  const [statusFilter, setStatus] = useState('all');
  const [search, setSearch]       = useState('');
  const [modal, setModal]         = useState<{ swap: SwapRequest; action: 'approve' | 'reject' } | null>(null);
  const [toast, setToast]         = useState<string | null>(null);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000); };

  const load = useCallback(() => {
    setLoading(true);
    const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
    api.get<SwapRequest[]>(`/swap-requests${qs}`)
      .then(d => setSwaps(Array.isArray(d) ? d : []))
      .catch(() => setSwaps([]))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  const filtered = swaps.filter(s => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      (s.eventTitle ?? '').toLowerCase().includes(q) ||
      (s.requesterName ?? '').toLowerCase().includes(q) ||
      (s.acceptorName ?? '').toLowerCase().includes(q) ||
      (s.shiftName ?? '').toLowerCase().includes(q)
    );
  });

  const counts = {
    all:           swaps.length,
    open:          swaps.filter(s => s.status === 'open').length,
    pending_admin: swaps.filter(s => s.status === 'pending_admin').length,
    approved:      swaps.filter(s => s.status === 'approved').length,
    rejected:      swaps.filter(s => s.status === 'rejected').length,
  };

  const handleAction = async (note: string) => {
    if (!modal) return;
    await api.post(`/swap-requests/${modal.swap.id}/${modal.action}`, { note });
    showToast(modal.action === 'approve' ? 'Swap approved' : 'Swap rejected');
    setModal(null);
    load();
  };

  const STATUS_TABS = [
    { id: 'all',           label: 'All' },
    { id: 'open',          label: 'Open' },
    { id: 'pending_admin', label: 'Pending Approval' },
    { id: 'approved',      label: 'Approved' },
    { id: 'rejected',      label: 'Rejected' },
  ];

  return (
    <Layout>
      <Head>
        <title>Shift Swaps — VolunteerFlow</title>
      </Head>
      <PlanGate feature="shift_swapping">
      <div className="max-w-4xl mx-auto space-y-5">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <ArrowLeftRight className="w-6 h-6 text-primary-500" />
              Shift Swaps
            </h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">Review and approve volunteer shift swap requests</p>
          </div>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Open',             count: counts.open,          color: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400' },
            { label: 'Pending Approval', count: counts.pending_admin, color: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400' },
            { label: 'Approved',         count: counts.approved,      color: 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400' },
            { label: 'Rejected',         count: counts.rejected,      color: 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300' },
          ].map(c => (
            <Card key={c.label} className="p-4 text-center">
              <p className={`text-2xl font-bold tabular-nums ${c.color.split(' ').filter(s => s.startsWith('text')).join(' ')}`}>{c.count}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{c.label}</p>
            </Card>
          ))}
        </div>

        <Card className="p-5 space-y-4">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by event, volunteer, or shift…"
                className="w-full pl-9 pr-4 py-2.5 text-sm border border-neutral-200 dark:border-neutral-600 rounded-xl bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-400"
              />
            </div>
            <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-700/60 rounded-xl p-1 flex-wrap">
              {STATUS_TABS.map(t => (
                <button
                  key={t.id}
                  onClick={() => setStatus(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    statusFilter === t.id
                      ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-sm'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                  }`}
                >
                  {t.label}{t.id !== 'all' ? ` (${counts[t.id as keyof typeof counts] ?? 0})` : ''}
                </button>
              ))}
            </div>
          </div>

          {/* List */}
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => <div key={i} className="h-16 rounded-xl bg-neutral-100 dark:bg-neutral-700 animate-pulse" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center">
              <ArrowLeftRight className="w-10 h-10 text-neutral-300 dark:text-neutral-600 mx-auto mb-3" />
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                {search ? 'No swap requests match your search' : 'No swap requests yet'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map(s => (
                <SwapRow key={s.id} swap={s} onAction={(swap, action) => setModal({ swap, action })} />
              ))}
            </div>
          )}
        </Card>
      </div>

      {modal && (
        <ActionModal
          swap={modal.swap}
          action={modal.action}
          onConfirm={handleAction}
          onClose={() => setModal(null)}
        />
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-neutral-900 dark:bg-neutral-700 text-white text-sm font-medium px-5 py-3 rounded-xl shadow-xl z-[200] whitespace-nowrap">
          {toast}
        </div>
      )}
      </PlanGate>
    </Layout>
  );
}
