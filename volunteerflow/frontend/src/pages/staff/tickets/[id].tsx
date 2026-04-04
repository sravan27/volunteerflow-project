import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { PERMISSIONS } from '@/lib/staffPermissions';

// ── types ──────────────────────────────────────────────────────────────────

interface Ticket {
  id: string; org_id: string; org_name: string; org_email: string; contact_name: string;
  subject: string; description: string;
  status: string; priority: string; category: string; tags: string[];
  assigned_to: string | null; assigned_name: string | null;
  created_at: string; updated_at: string; resolved_at: string | null;
}

interface Message {
  id: string; sender_type: 'staff' | 'org'; sender_name: string;
  message: string; is_internal: boolean; created_at: string;
}

interface StaffMember { id: string; full_name: string; }

// ── helpers ─────────────────────────────────────────────────────────────────

const STATUS_OPTIONS = ['open', 'pending', 'in_progress', 'resolved', 'closed'];
const PRIORITY_OPTIONS = ['low', 'normal', 'high', 'urgent'];
const CATEGORY_OPTIONS = ['general', 'billing', 'technical', 'account', 'feature_request', 'other'];

const STATUS_COLOR: Record<string, string> = {
  open:        'text-blue-400', pending: 'text-amber-400',
  in_progress: 'text-purple-400', resolved: 'text-emerald-400', closed: 'text-gray-500',
};

function fmt(iso: string) {
  return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ── message bubble ───────────────────────────────────────────────────────────

function MessageBubble({ msg }: { msg: Message }) {
  const isStaff = msg.sender_type === 'staff';
  return (
    <div className={`flex gap-3 ${isStaff ? 'flex-row-reverse' : ''}`}>
      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
        isStaff ? 'bg-amber-500 text-gray-900' : 'bg-blue-600 text-white'
      }`}>
        {msg.sender_name.charAt(0).toUpperCase()}
      </div>
      <div className={`max-w-[70%] ${isStaff ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <span className="font-medium text-gray-300">{msg.sender_name}</span>
          {msg.is_internal && (
            <span className="bg-amber-900/40 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded text-[10px]">
              Internal note
            </span>
          )}
          <span>{fmt(msg.created_at)}</span>
        </div>
        <div className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
          msg.is_internal
            ? 'bg-amber-900/20 border border-amber-500/20 text-amber-100'
            : isStaff
              ? 'bg-amber-600 text-white rounded-tr-sm'
              : 'bg-gray-800 text-gray-200 rounded-tl-sm'
        }`}>
          {msg.message}
        </div>
      </div>
    </div>
  );
}

// ── main page ─────────────────────────────────────────────────────────────────

export default function StaffTicketDetailPage() {
  const router     = useRouter();
  const { id }     = router.query as { id: string };
  const { staffUser, canDo } = useStaffAuth();

  const [ticket,      setTicket]      = useState<Ticket | null>(null);
  const [messages,    setMessages]    = useState<Message[]>([]);
  const [staffList,   setStaffList]   = useState<StaffMember[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState('');
  const [reply,       setReply]       = useState('');
  const [isInternal,  setIsInternal]  = useState(false);
  const [sending,     setSending]     = useState(false);
  const [replyError,  setReplyError]  = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const canManage = canDo(PERMISSIONS.TICKETS_MANAGE);
  const canAssign = canDo(PERMISSIONS.TICKETS_ASSIGN);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const [data, empData] = await Promise.all([
        staffApi.get(`/tickets/${id}`) as Promise<{ ticket: Ticket; messages: Message[] }>,
        staffApi.get('/employees?limit=100')  as Promise<{ employees: StaffMember[] }>,
      ]);
      setTicket(data.ticket);
      setMessages(data.messages ?? []);
      setStaffList(empData.employees ?? []);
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
    setReplyError('');
    try {
      await staffApi.post(`/tickets/${id}/messages`, { message: reply.trim(), is_internal: isInternal });
      setReply('');
      await load();
    } catch {
      setReplyError('Failed to send reply');
    } finally {
      setSending(false);
    }
  }

  async function updateField(field: string, value: string | null) {
    if (!ticket) return;
    try {
      const updated = await staffApi.patch(`/tickets/${id}`, { [field]: value }) as { ticket: Ticket };
      setTicket(updated.ticket);
    } catch { /* silently ignore — UI stays in sync */ }
  }

  async function assignTicket(staffId: string | null) {
    if (!ticket) return;
    try {
      await staffApi.patch(`/tickets/${id}/assign`, { assigned_to: staffId });
      setTicket(prev => prev ? { ...prev, assigned_to: staffId, assigned_name: staffList.find(s => s.id === staffId)?.full_name ?? null } : prev);
    } catch { /* ignore */ }
  }

  if (loading) return (
    <StaffLayout requiredPerm={PERMISSIONS.TICKETS_VIEW}>
      <div className="flex items-center justify-center h-64 text-gray-500">Loading…</div>
    </StaffLayout>
  );

  if (error || !ticket) return (
    <StaffLayout requiredPerm={PERMISSIONS.TICKETS_VIEW}>
      <div className="text-red-400 p-4">{error || 'Ticket not found'}</div>
    </StaffLayout>
  );

  return (
    <StaffLayout requiredPerm={PERMISSIONS.TICKETS_VIEW}>
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Link href="/staff/tickets" className="hover:text-amber-400">Support Tickets</Link>
          <span>/</span>
          <span className="text-gray-300 truncate max-w-xs">{ticket.subject}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* ── Left: Conversation ── */}
          <div className="lg:col-span-2 space-y-4">
            {/* Ticket header */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
              <h1 className="text-lg font-bold text-white leading-tight">{ticket.subject}</h1>
              <p className="text-sm text-gray-400 mt-1 whitespace-pre-wrap leading-relaxed">{ticket.description}</p>
              <div className="flex items-center gap-3 mt-3 text-xs text-gray-600">
                <span>Opened by <span className="text-gray-400">{ticket.contact_name || ticket.org_email}</span></span>
                <span>·</span>
                <span>{fmt(ticket.created_at)}</span>
              </div>
            </div>

            {/* Messages */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4 min-h-[300px]">
              {messages.length === 0 && (
                <p className="text-center text-gray-600 text-sm py-8">No replies yet</p>
              )}
              {messages.map(m => <MessageBubble key={m.id} msg={m} />)}
              <div ref={messagesEndRef} />
            </div>

            {/* Reply box */}
            {canManage && !['resolved', 'closed'].includes(ticket.status) && (
              <form onSubmit={handleReply} className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-white">Reply</span>
                  <label className="flex items-center gap-1.5 ml-auto cursor-pointer text-xs text-gray-400 hover:text-amber-400">
                    <input
                      type="checkbox"
                      checked={isInternal}
                      onChange={e => setIsInternal(e.target.checked)}
                      className="rounded"
                    />
                    Internal note
                  </label>
                </div>
                <textarea
                  className={`w-full bg-gray-800 border rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 resize-none focus:outline-none focus:border-amber-500 ${
                    isInternal ? 'border-amber-500/40' : 'border-gray-700'
                  }`}
                  rows={4}
                  placeholder={isInternal ? 'Internal note — not visible to the customer…' : 'Write your reply…'}
                  value={reply}
                  onChange={e => setReply(e.target.value)}
                />
                {replyError && <p className="text-red-400 text-xs">{replyError}</p>}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={sending || !reply.trim()}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {sending ? 'Sending…' : isInternal ? 'Add Note' : 'Send Reply'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* ── Right: Controls ── */}
          <div className="space-y-4">
            {/* Status */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Ticket Details</h3>

              <div className="space-y-2">
                <label className="text-xs text-gray-500">Status</label>
                {canManage ? (
                  <select
                    value={ticket.status}
                    onChange={e => updateField('status', e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                  </select>
                ) : (
                  <p className={`text-sm font-medium capitalize ${STATUS_COLOR[ticket.status] ?? 'text-white'}`}>
                    {ticket.status.replace('_', ' ')}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs text-gray-500">Priority</label>
                {canManage ? (
                  <select
                    value={ticket.priority}
                    onChange={e => updateField('priority', e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    {PRIORITY_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                ) : (
                  <p className="text-sm text-white capitalize">{ticket.priority}</p>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs text-gray-500">Category</label>
                {canManage ? (
                  <select
                    value={ticket.category}
                    onChange={e => updateField('category', e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    {CATEGORY_OPTIONS.map(c => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
                  </select>
                ) : (
                  <p className="text-sm text-white capitalize">{ticket.category.replace('_', ' ')}</p>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs text-gray-500">Assignee</label>
                {canAssign ? (
                  <select
                    value={ticket.assigned_to ?? ''}
                    onChange={e => assignTicket(e.target.value || null)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="">Unassigned</option>
                    {staffList.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                  </select>
                ) : (
                  <p className="text-sm text-white">{ticket.assigned_name ?? <span className="text-gray-600 italic">Unassigned</span>}</p>
                )}
              </div>
            </div>

            {/* Org info */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Organization</h3>
              <Link href={`/staff/orgs/${ticket.org_id}`} className="text-sm text-amber-400 hover:underline font-medium">
                {ticket.org_name}
              </Link>
              {ticket.contact_name && <p className="text-xs text-gray-400">{ticket.contact_name}</p>}
              <p className="text-xs text-gray-500">{ticket.org_email}</p>
            </div>

            {/* Timestamps */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-1 text-xs text-gray-500">
              <div className="flex justify-between"><span>Created</span><span>{fmt(ticket.created_at)}</span></div>
              <div className="flex justify-between"><span>Updated</span><span>{fmt(ticket.updated_at)}</span></div>
              {ticket.resolved_at && (
                <div className="flex justify-between text-emerald-500"><span>Resolved</span><span>{fmt(ticket.resolved_at)}</span></div>
              )}
            </div>
          </div>
        </div>
      </div>
    </StaffLayout>
  );
}
