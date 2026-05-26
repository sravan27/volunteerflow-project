// src/components/events/CheckinPanel.tsx
import { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import {
  X,
  QrCode,
  Copy,
  CheckCircle,
  Users,
  Trash2,
} from 'lucide-react';
import Button from '@/components/Button';

const CheckinQRCode = dynamic(
  () => import('qrcode.react').then((m) => m.QRCodeSVG),
  { ssr: false, loading: () => <div className="w-full aspect-square bg-neutral-100 dark:bg-neutral-700 animate-pulse rounded-lg" /> },
);

interface CheckinToken {
  id: string;
  token: string;
  label: string;
  is_active: boolean;
  created_at: string;
  expires_at: string | null;
}

interface CheckinEntry {
  id: string;
  volunteer_id: string | null;
  volunteer_name: string;
  volunteer_email: string;
  checked_in_at: string;
  checked_out_at: string | null;
  hours_logged: number | null;
  method: string;
}

export function CheckinPanel({ event, onClose }: { event: { id: string; title: string }; onClose: () => void }) {
  const [tokens, setTokens]       = useState<CheckinToken[]>([]);
  const [log, setLog]             = useState<CheckinEntry[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(true);
  const [loadingLog, setLoadingLog]       = useState(true);
  const [creatingToken, setCreatingToken] = useState(false);
  const [activeToken, setActiveToken]     = useState<CheckinToken | null>(null);
  const [copied, setCopied]               = useState(false);
  const [tab, setTab]                     = useState<'qr' | 'log'>('qr');

  const frontendUrl = typeof window !== 'undefined'
    ? `${window.location.protocol}//${window.location.host}`
    : '';

  const checkinUrl = activeToken ? `${frontendUrl}/checkin/${activeToken.token}` : '';

  const fetchTokens = useCallback(async () => {
    setLoadingTokens(true);
    try {
      const list = await api.get<CheckinToken[]>(`/checkin/tokens?eventId=${event.id}`);
      const arr = Array.isArray(list) ? list : [];
      setTokens(arr);
      const first = arr.find(t => t.is_active) ?? arr[0] ?? null;
      setActiveToken(first);
    } catch { /* ignore */ } finally { setLoadingTokens(false); }
  }, [event.id]);

  const fetchLog = useCallback(async () => {
    setLoadingLog(true);
    try {
      const list = await api.get<CheckinEntry[]>(`/checkin/log?eventId=${event.id}`);
      setLog(Array.isArray(list) ? list : []);
    } catch { /* ignore */ } finally { setLoadingLog(false); }
  }, [event.id]);

  useEffect(() => {
    fetchTokens();
    fetchLog();
    // Poll log every 15 seconds when on log tab
    const interval = setInterval(fetchLog, 15000);
    return () => clearInterval(interval);
  }, [fetchTokens, fetchLog]);

  const generateToken = async () => {
    setCreatingToken(true);
    try {
      await api.post('/checkin/tokens', { eventId: event.id, label: 'Main entrance' });
      await fetchTokens();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate check-in code';
      const { default: toast } = await import('react-hot-toast');
      toast.error(msg);
    } finally { setCreatingToken(false); }
  };

  const deactivateToken = async (tokenId: string) => {
    await api.delete(`/checkin/tokens/${tokenId}`);
    await fetchTokens();
  };

  const copyUrl = () => {
    if (!checkinUrl) return;
    navigator.clipboard.writeText(checkinUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const checkout = async (entryId: string) => {
    await api.patch(`/checkin/log/${entryId}/checkout`, {});
    await fetchLog();
  };

  const removeEntry = async (entryId: string) => {
    await api.delete(`/checkin/log/${entryId}`);
    setLog(prev => prev.filter(e => e.id !== entryId));
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  };

  const checkedIn = log.filter(e => !e.checked_out_at).length;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-white dark:bg-neutral-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-700">
          <div>
            <p className="font-bold text-neutral-900 dark:text-neutral-100 text-base">Event Check-in</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 truncate max-w-[320px]">{event.title}</p>
          </div>
          <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-neutral-200 dark:border-neutral-700 px-6">
          {(['qr', 'log'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`py-3 mr-6 text-sm font-semibold border-b-2 transition-colors ${tab === t ? 'border-primary-500 text-primary-600 dark:text-primary-400' : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
            >
              {t === 'qr' ? 'QR Code' : `Attendance${log.length ? ` (${log.length})` : ''}`}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">

          {/* ── QR Tab ── */}
          {tab === 'qr' && (
            <div className="space-y-4">
              {loadingTokens ? (
                <div className="h-64 flex items-center justify-center">
                  <div className="w-6 h-6 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : activeToken ? (
                <>
                  <div className="flex justify-center">
                    <div className="p-4 bg-white rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
                      <CheckinQRCode value={checkinUrl} size={200} />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 bg-neutral-50 dark:bg-neutral-900 rounded-lg px-3 py-2">
                    <span className="flex-1 text-xs text-neutral-600 dark:text-neutral-400 truncate font-mono">{checkinUrl}</span>
                    <button
                      onClick={copyUrl}
                      className="flex items-center gap-1 text-xs font-semibold text-primary-600 dark:text-primary-400 hover:text-primary-700 transition-colors shrink-0"
                    >
                      {copied ? <CheckCircle className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied!' : 'Copy'}
                    </button>
                  </div>

                  <p className="text-xs text-neutral-500 dark:text-neutral-400 text-center">
                    Display this QR code at your event. Volunteers scan it to check in instantly — no app needed.
                  </p>

                  {/* Token management */}
                  {tokens.length > 0 && (
                    <div className="border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden">
                      <p className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide px-3 py-2 bg-neutral-50 dark:bg-neutral-900/50">Check-in Links</p>
                      {tokens.map(tk => (
                        <div key={tk.id} className="flex items-center gap-2 px-3 py-2.5 border-t border-neutral-100 dark:border-neutral-700 first:border-0">
                          <button
                            onClick={() => setActiveToken(tk)}
                            className={`flex-1 flex items-center gap-2 text-left text-xs ${activeToken?.id === tk.id ? 'font-semibold text-primary-600 dark:text-primary-400' : 'text-neutral-600 dark:text-neutral-400'}`}
                          >
                            <span className={`w-2 h-2 rounded-full ${tk.is_active ? 'bg-success-500' : 'bg-neutral-300'}`} />
                            {tk.label || 'Untitled'} — {new Date(tk.created_at).toLocaleDateString()}
                          </button>
                          {tk.is_active && (
                            <button
                              onClick={() => deactivateToken(tk.id)}
                              className="text-xs text-danger-600 dark:text-danger-400 hover:underline"
                            >
                              Deactivate
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <Button variant="outline" className="w-full" onClick={generateToken} disabled={creatingToken}>
                    <QrCode className="w-4 h-4 mr-2" />
                    {creatingToken ? 'Generating…' : 'Generate New Link'}
                  </Button>
                </>
              ) : (
                <div className="text-center py-10">
                  <QrCode className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mx-auto mb-3" />
                  <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">No check-in link yet</p>
                  <p className="text-xs text-neutral-400 dark:text-neutral-500 mb-4">Generate a QR code that volunteers can scan to check in at this event.</p>
                  <Button onClick={generateToken} disabled={creatingToken}>
                    <QrCode className="w-4 h-4 mr-2" />
                    {creatingToken ? 'Generating…' : 'Generate QR Code'}
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* ── Attendance Log Tab ── */}
          {tab === 'log' && (
            <div className="space-y-3">
              {/* Summary */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Checked In', value: checkedIn, color: 'text-success-600 dark:text-success-400' },
                  { label: 'Checked Out', value: log.filter(e => !!e.checked_out_at).length, color: 'text-neutral-600 dark:text-neutral-400' },
                  { label: 'Total', value: log.length, color: 'text-primary-600 dark:text-primary-400' },
                ].map(s => (
                  <div key={s.label} className="bg-neutral-50 dark:bg-neutral-900/50 rounded-xl p-3 text-center">
                    <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
                    <p className="text-[10px] text-neutral-400 dark:text-neutral-500 font-medium">{s.label}</p>
                  </div>
                ))}
              </div>

              {loadingLog ? (
                <div className="flex justify-center py-8">
                  <div className="w-6 h-6 border-2 border-primary-400 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : log.length === 0 ? (
                <div className="text-center py-10">
                  <Users className="w-10 h-10 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">No check-ins yet</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {log.map(entry => (
                    <div key={entry.id} className="flex items-center gap-3 bg-neutral-50 dark:bg-neutral-900/50 rounded-xl px-3 py-2.5">
                      <div className={`w-2 h-2 rounded-full shrink-0 ${entry.checked_out_at ? 'bg-neutral-300' : 'bg-success-500'}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 truncate">
                          {entry.volunteer_name || entry.volunteer_email}
                        </p>
                        <p className="text-[10px] text-neutral-400 dark:text-neutral-500">
                          In {formatTime(entry.checked_in_at)}
                          {entry.checked_out_at && ` · Out ${formatTime(entry.checked_out_at)}`}
                          {entry.hours_logged != null && ` · ${entry.hours_logged}h`}
                          {' · '}{entry.method}
                        </p>
                      </div>
                      {!entry.checked_out_at && (
                        <button
                          onClick={() => checkout(entry.id)}
                          className="text-[10px] font-semibold text-primary-600 dark:text-primary-400 hover:underline shrink-0"
                        >
                          Check out
                        </button>
                      )}
                      <button
                        onClick={() => removeEntry(entry.id)}
                        className="text-neutral-300 hover:text-danger-500 dark:text-neutral-600 dark:hover:text-danger-400 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
