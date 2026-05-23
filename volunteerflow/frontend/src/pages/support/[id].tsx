import React, { useCallback, useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Layout from '@/components/Layout';
import { api, ApiError } from '@/lib/api';

// ── types ──────────────────────────────────────────────────────────────────

interface Ticket {
  id: string;
  subject: string;
  description: string;
  status: 'open' | 'pending' | 'in_progress' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  category: string;
  assigned_name: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

interface Message {
  id: string;
  sender_type: 'staff' | 'org';
  sender_name: string;
  message: string;
  created_at: string;
}

// ── helpers ────────────────────────────────────────────────────────────────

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

const PRIORITY_COLOR: Record<string, string> = {
  urgent: 'text-red-500', high: 'text-orange-400', normal: 'text-neutral-400', low: 'text-neutral-500',
};

function fmt(iso: string) {
  return new Date(iso).toLocaleString([], {
    month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

// ── message bubble ─────────────────────────────────────────────────────────

function MessageBubble({ msg }: { msg: Message }) {
  const isStaff = msg.sender_type === 'staff';
  return (
    <div className={`flex gap-3 ${isStaff ? '' : 'flex-row-reverse'}`}>
      {/* Avatar */}
      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
        isStaff
          ? 'bg-primary-600 text-white'
          : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300'
      }`}>
        {msg.sender_name.charAt(0).toUpperCase()}
      </div>

      {/* Bubble */}
      <div className={`max-w-[75%] flex flex-col gap-1 ${isStaff ? 'items-start' : 'items-end'}`}>
        <div className="flex items-center gap-2 text-xs text-neutral-400">
          <span className={`font-medium ${isStaff ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-600 dark:text-neutral-300'}`}>
            {isStaff ? msg.sender_name : 'You'}
          </span>
          <span>{fmt(msg.created_at)}</span>
        </div>
        <div className={`px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
          isStaff
            ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 rounded-tl-sm'
            : 'bg-primary-600 text-white rounded-tr-sm'
        }`}>
          {msg.message}
        </div>
      </div>
    </div>
  );
}

// ── main page ──────────────────────────────────────────────────────────────

export default function SupportTicketDetailPage() {
  const router        = useRouter();
  const { id }        = router.query as { id: string };

  const [ticket,   setTicket]   = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState('');

  const [reply,     setReply]     = useState('');
  const [sending,   setSending]   = useState(false);
  const [sendError, setSendError] = useState('');

  const [closing,   setClosing]   = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.get<{ ticket: Ticket; messages: Message[] }>(`/tickets/${id}`);
      setTicket(data.ticket);
      setMessages(data.messages ?? []);
    } catch {
      setError('Failed to load ticket');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function handleReply(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    setSendError('');
    try {
      await api.post(`/tickets/${id}/messages`, { message: reply.trim() });
      setReply('');
      await load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to send reply';
      setSendError(msg);
    } finally {
      setSending(false);
    }
  }

  async function handleClose() {
    if (!confirm('Are you sure you want to close this ticket?')) return;
    setClosing(true);
    try {
      await api.patch(`/tickets/${id}/close`, {});
      await load();
    } catch { /* ignore */ }
    finally { setClosing(false); }
  }

  if (loading) return (
    <Layout>
      <div className="flex items-center justify-center h-64 text-neutral-400">Loading…</div>
    </Layout>
  );

  if (error || !ticket) return (
    <Layout>
      <div className="p-6">
        <p className="text-red-500">{error || 'Ticket not found'}</p>
        <Link href="/support" className="mt-3 text-sm text-primary-600 hover:underline inline-block">
          ← Back to support
        </Link>
      </div>
    </Layout>
  );

  const isClosed = ['resolved', 'closed'].includes(ticket.status);

  return (
    <Layout>
      <Head><title>{ticket.subject ? `${ticket.subject} · Support — VolunteerFlow` : 'Support — VolunteerFlow'}</title></Head>
      <div className="p-6 max-w-3xl mx-auto space-y-4">

        {/* Breadcrumb */}
        <Link href="/support" className="text-sm text-neutral-500 hover:text-primary-600 dark:hover:text-primary-400 flex items-center gap-1">
          ← Back to all tickets
        </Link>

        {/* Ticket card */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold text-neutral-900 dark:text-white leading-tight">{ticket.subject}</h1>
              <p className="text-sm text-neutral-500 mt-0.5 capitalize">
                {ticket.category.replace('_', ' ')}
                <span className={` · font-medium ${PRIORITY_COLOR[ticket.priority] ?? 'text-neutral-400'}`}>
                  {ticket.priority} priority
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${STATUS_COLOR[ticket.status] ?? STATUS_COLOR.closed}`}>
                {STATUS_LABEL[ticket.status] ?? ticket.status}
              </span>
              {!isClosed && (
                <button
                  onClick={handleClose}
                  disabled={closing}
                  className="px-3 py-1 rounded-full text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:border-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-300 disabled:opacity-50"
                >
                  {closing ? 'Closing…' : 'Close ticket'}
                </button>
              )}
            </div>
          </div>

          {/* Original description */}
          <div className="bg-neutral-50 dark:bg-neutral-800/60 rounded-xl p-4 text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap leading-relaxed">
            {ticket.description}
          </div>

          {/* Meta row */}
          <div className="flex flex-wrap gap-4 text-xs text-neutral-400 pt-1">
            <span>Opened {fmt(ticket.created_at)}</span>
            {ticket.assigned_name && <span>· Assigned to <span className="text-neutral-600 dark:text-neutral-300 font-medium">{ticket.assigned_name}</span></span>}
            {ticket.resolved_at && <span className="text-emerald-600">· Resolved {fmt(ticket.resolved_at)}</span>}
          </div>
        </div>

        {/* Messages */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4 min-h-[200px]">
          {messages.length === 0 && (
            <p className="text-center text-neutral-400 text-sm py-8">
              No replies yet. We&rsquo;ll respond here shortly.
            </p>
          )}
          {messages.map(m => <MessageBubble key={m.id} msg={m} />)}
          <div ref={messagesEndRef} />
        </div>

        {/* Reply form */}
        {!isClosed ? (
          <form onSubmit={handleReply} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-3">
            <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">Add a reply</label>
            <textarea
              rows={4}
              className="w-full border border-neutral-200 dark:border-neutral-700 bg-transparent rounded-xl px-3 py-2 text-sm text-neutral-900 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-primary-500 placeholder-neutral-400"
              placeholder="Describe the issue further or provide any additional context…"
              value={reply}
              onChange={e => setReply(e.target.value)}
            />
            {sendError && <p className="text-red-500 text-sm">{sendError}</p>}
            <button
              type="submit"
              disabled={sending || !reply.trim()}
              className="px-5 py-2 bg-primary-600 hover:bg-primary-500 text-white font-semibold rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {sending ? 'Sending…' : 'Send Reply'}
            </button>
          </form>
        ) : (
          <div className="bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 text-center text-sm text-neutral-500">
            This ticket is {ticket.status}.{' '}
            <Link href="/support" className="text-primary-600 hover:underline">Open a new ticket</Link>{' '}
            if you need further help.
          </div>
        )}
      </div>
    </Layout>
  );
}
