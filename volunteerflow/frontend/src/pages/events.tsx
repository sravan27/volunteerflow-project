// frontend/src/pages/events.tsx
import { useState, useRef, useEffect, useCallback } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { api, ApiError } from '@/lib/api';
import { PlanGate } from '@/components/PlanGate';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Plus,
  Trash2,
  Edit3,
  ArrowLeft,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  Filter,
  Image as ImageIcon,
  X,
  Shield,
  Tag,
  Globe,
  Lock,
  AlertCircle,
  Copy,
  Eye,
  QrCode,
  CalendarDays,
  UserCheck,
  UserX,
  Hourglass,
  FileText,
  Megaphone,
  Briefcase,
  Hash,
  Upload,
  RefreshCw,
  LayoutList,
  Zap,
  ExternalLink,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

interface ShiftPermissions {
  allowSelfSignup: boolean;
  requireLeaderApproval: boolean;
  restrictToRoles: string[];
  visibleToPublic: boolean;
  allowWaitlist: boolean;
}

interface Shift {
  id: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  signedUp: number;
  role: string;
  description?: string;
  permissions: ShiftPermissions;
}

type VolunteerStatus = 'approved' | 'pending' | 'rejected';

interface EligibilitySettings {
  allowedStatuses: VolunteerStatus[];
  requireApplication: boolean;
  applicationTemplateId?: string;
  minimumAge?: number;
  requireBackgroundCheck: boolean;
  customRequirements: string[];
}

interface ShiftSignupEntry {
  id: string;
  status: string;
  signedUpAt: string;
  volunteer: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    avatar: string | null;
  };
}

type EventStatus = 'draft' | 'published' | 'cancelled' | 'completed';
type EventCategory =
  | 'community'
  | 'fundraising'
  | 'education'
  | 'environment'
  | 'health'
  | 'animals'
  | 'seniors'
  | 'youth'
  | 'disaster_relief'
  | 'other';

interface VolunteerEvent {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  coverImage?: string;
  images: string[];
  location: string;
  address?: string;
  startDate: string;
  endDate: string;
  status: EventStatus;
  visibility: 'public' | 'private';
  maxVolunteers?: number;
  registrationDeadline?: string;
  shifts: Shift[];
  eligibility: EligibilitySettings;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  needLead?: boolean;
  leadTag?: string;
  locationId?: string | null;
  programId?: string | null;
  recurrenceType?: 'daily' | 'weekly' | 'monthly' | 'yearly' | null;
  recurrenceInterval?: number;
  recurrenceDays?: string[];
  recurrenceEndDate?: string | null;
  recurrenceCount?: number;
  recurrenceSeriesId?: string | null;
}

type PageView = 'list' | 'builder' | 'detail';

// ─── Conflict detection ───────────────────────────────────────────────────────

function shiftToMinutes(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d) / 60000 + h * 60 + min;
}

function shiftsOverlap(a: Shift, b: Shift): boolean {
  const aStart = shiftToMinutes(a.date, a.startTime);
  const aEnd   = shiftToMinutes(a.date, a.endTime);
  const bStart = shiftToMinutes(b.date, b.startTime);
  const bEnd   = shiftToMinutes(b.date, b.endTime);
  return aStart < bEnd && bStart < aEnd;
}

// Returns a Set of volunteer IDs that are double-booked across overlapping shifts
function detectConflicts(
  shifts: Shift[],
  signups: Record<string, { loading: boolean; data: ShiftSignupEntry[] }>,
): Set<string> {
  const conflicted = new Set<string>();
  for (let i = 0; i < shifts.length; i++) {
    for (let j = i + 1; j < shifts.length; j++) {
      if (!shiftsOverlap(shifts[i], shifts[j])) continue;
      const aIds = new Set((signups[shifts[i].id]?.data ?? []).map((e) => e.volunteer.id));
      for (const entry of signups[shifts[j].id]?.data ?? []) {
        if (aIds.has(entry.volunteer.id)) conflicted.add(entry.volunteer.id);
      }
    }
  }
  return conflicted;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const generateId = () => Math.random().toString(36).substring(2, 10);

const CATEGORIES: { value: EventCategory; label: string; icon: typeof Calendar }[] = [
  { value: 'community', label: 'Community', icon: Users },
  { value: 'fundraising', label: 'Fundraising', icon: Megaphone },
  { value: 'education', label: 'Education', icon: FileText },
  { value: 'environment', label: 'Environment', icon: Globe },
  { value: 'health', label: 'Health', icon: Shield },
  { value: 'animals', label: 'Animals', icon: Shield },
  { value: 'seniors', label: 'Seniors', icon: Users },
  { value: 'youth', label: 'Youth', icon: Users },
  { value: 'disaster_relief', label: 'Disaster Relief', icon: AlertCircle },
  { value: 'other', label: 'Other', icon: Tag },
];

const EVENT_STATUS_CONFIG: Record<EventStatus, { color: string; bg: string; label: string }> = {
  draft: { color: 'text-warning-600 dark:text-warning-400', bg: 'bg-warning-100 dark:bg-warning-900/40', label: 'Draft' },
  published: { color: 'text-success-600 dark:text-success-400', bg: 'bg-success-100 dark:bg-success-900/40', label: 'Published' },
  cancelled: { color: 'text-danger-600 dark:text-danger-400', bg: 'bg-danger-100 dark:bg-danger-900/40', label: 'Cancelled' },
  completed: { color: 'text-neutral-600 dark:text-neutral-400', bg: 'bg-neutral-100 dark:bg-neutral-700', label: 'Completed' },
};

const VOLUNTEER_STATUS_CONFIG: Record<VolunteerStatus, { label: string; icon: typeof UserCheck; color: string }> = {
  approved: { label: 'Approved Volunteers', icon: UserCheck, color: 'text-success-600 dark:text-success-400' },
  pending: { label: 'Pending Volunteers', icon: Hourglass, color: 'text-warning-600 dark:text-warning-400' },
  rejected: { label: 'Rejected Volunteers', icon: UserX, color: 'text-danger-600 dark:text-danger-400' },
};

const DEFAULT_ELIGIBILITY: EligibilitySettings = {
  allowedStatuses: ['approved'],
  requireApplication: false,
  requireBackgroundCheck: false,
  customRequirements: [],
};

// TODO: Replace with real data from your application templates API/store
const APPLICATION_TEMPLATES = [
  { id: 'tmpl_1', name: 'General Volunteer Application' },
  { id: 'tmpl_2', name: 'Youth Mentorship Program' },
  { id: 'tmpl_3', name: 'Emergency Response Team' },
];

const formatDate = (d: string) =>
  new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

const formatTime = (t: string) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${m.toString().padStart(2, '0')} ${ampm}`;
};

const defaultShiftPermissions = (): ShiftPermissions => ({
  allowSelfSignup: true,
  requireLeaderApproval: false,
  restrictToRoles: [],
  visibleToPublic: true,
  allowWaitlist: false,
});

// ─── Mock Data ───────────────────────────────────────────────────────────────

const MOCK_EVENTS: VolunteerEvent[] = [];

// ─── Check-in types ──────────────────────────────────────────────────────────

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

// ─── Dynamic QR component (check-in) ─────────────────────────────────────────

const CheckinQRCode = dynamic(
  () => import('qrcode.react').then((m) => m.QRCodeSVG),
  { ssr: false, loading: () => <div className="w-full aspect-square bg-neutral-100 dark:bg-neutral-700 animate-pulse rounded-lg" /> },
);

// ─── Check-in Panel ───────────────────────────────────────────────────────────

function CheckinPanel({ event, onClose }: { event: { id: string; title: string }; onClose: () => void }) {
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
      const r = await api.get<{ data: CheckinToken[] }>(`/checkin/tokens?eventId=${event.id}`);
      const list = r.data ?? [];
      setTokens(list);
      const first = list.find(t => t.is_active) ?? list[0] ?? null;
      setActiveToken(first);
    } catch { /* ignore */ } finally { setLoadingTokens(false); }
  }, [event.id]);

  const fetchLog = useCallback(async () => {
    setLoadingLog(true);
    try {
      const r = await api.get<{ data: CheckinEntry[] }>(`/checkin/log?eventId=${event.id}`);
      setLog(r.data ?? []);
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
    } catch { /* ignore */ } finally { setCreatingToken(false); }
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

// ─── Sub-components ──────────────────────────────────────────────────────────

function Badge({ color, bg, label }: { color: string; bg: string; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${bg} ${color}`}>
      {label}
    </span>
  );
}

function SectionHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between flex-wrap gap-3">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{title}</h1>
        {subtitle && <p className="text-neutral-600 dark:text-neutral-400 mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Collapsible section used inside the event builder */
function BuilderSection({
  title,
  subtitle,
  icon: Icon,
  defaultOpen = false,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: typeof Calendar;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors"
      >
        <div className="w-9 h-9 rounded-lg bg-primary-50 dark:bg-primary-900/30 flex items-center justify-center flex-shrink-0">
          <Icon className="w-5 h-5 text-primary-600 dark:text-primary-400" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{title}</h3>
          {subtitle && <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{subtitle}</p>}
        </div>
        {open ? (
          <ChevronDown className="w-5 h-5 text-neutral-400 flex-shrink-0" />
        ) : (
          <ChevronRight className="w-5 h-5 text-neutral-400 flex-shrink-0" />
        )}
      </button>
      {open && (
        <div className="px-5 pb-5 pt-2 border-t border-neutral-100 dark:border-neutral-700 space-y-4">
          {children}
        </div>
      )}
    </Card>
  );
}

/** Reusable form field wrapper */
function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
        {label}
        {required && <span className="text-danger-500 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

const inputClass =
  'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500';

const selectClass =
  'px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none';

// ─── Shift Editor Row ────────────────────────────────────────────────────────

function ShiftRow({
  shift,
  onUpdate,
  onDelete,
}: {
  shift: Shift;
  onUpdate: (s: Shift) => void;
  onDelete: () => void;
}) {
  const [showPerms, setShowPerms] = useState(false);

  const updatePerm = (key: keyof ShiftPermissions, value: boolean) =>
    onUpdate({ ...shift, permissions: { ...shift.permissions, [key]: value } });

  return (
    <div className="group border border-neutral-200 dark:border-neutral-700 rounded-lg p-4 bg-white dark:bg-neutral-800 space-y-3 hover:shadow-sm transition-shadow">
      <div className="flex items-center justify-between">
        <input
          type="text"
          value={shift.name}
          onChange={(e) => onUpdate({ ...shift, name: e.target.value })}
          placeholder="Shift name (e.g. Morning Shift)"
          className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 bg-transparent border-b border-transparent hover:border-neutral-300 dark:hover:border-neutral-600 focus:border-primary-500 outline-none pb-0.5 flex-1 mr-3 placeholder-neutral-400 dark:placeholder-neutral-500"
        />
        <button
          onClick={onDelete}
          className="p-1 rounded text-neutral-400 hover:text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-900/30 transition-colors opacity-0 group-hover:opacity-100"
          title="Remove shift"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Date</label>
          <input
            type="date"
            value={shift.date}
            onChange={(e) => onUpdate({ ...shift, date: e.target.value })}
            className={inputClass + ' !py-2 !text-xs'}
          />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Start Time</label>
          <input
            type="time"
            value={shift.startTime}
            onChange={(e) => onUpdate({ ...shift, startTime: e.target.value })}
            className={inputClass + ' !py-2 !text-xs'}
          />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">End Time</label>
          <input
            type="time"
            value={shift.endTime}
            onChange={(e) => onUpdate({ ...shift, endTime: e.target.value })}
            className={inputClass + ' !py-2 !text-xs'}
          />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Capacity</label>
          <input
            type="number"
            min={1}
            value={shift.capacity}
            onChange={(e) => onUpdate({ ...shift, capacity: parseInt(e.target.value) || 1 })}
            className={inputClass + ' !py-2 !text-xs'}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Role / Position</label>
          <input
            type="text"
            value={shift.role}
            onChange={(e) => onUpdate({ ...shift, role: e.target.value })}
            placeholder="e.g. Team Lead, General Volunteer"
            className={inputClass + ' !py-2 !text-xs'}
          />
        </div>
        <div>
          <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Description (optional)</label>
          <input
            type="text"
            value={shift.description ?? ''}
            onChange={(e) => onUpdate({ ...shift, description: e.target.value || undefined })}
            placeholder="Brief description of duties..."
            className={inputClass + ' !py-2 !text-xs'}
          />
        </div>
      </div>

      {/* Shift Permissions toggle */}
      <div>
        <button
          type="button"
          onClick={() => setShowPerms(v => !v)}
          className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
        >
          <Lock className="w-3.5 h-3.5" />
          Shift permissions
          {showPerms ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </button>

        {showPerms && (
          <PlanGate feature="shift_permissions" mode="blur">
          <div className="mt-2 p-3 bg-neutral-50 dark:bg-neutral-700/40 rounded-lg space-y-2 border border-neutral-200 dark:border-neutral-700">
            {([
              { key: 'allowSelfSignup', label: 'Allow volunteers to self-signup' },
              { key: 'requireLeaderApproval', label: 'Require leader approval before confirming' },
              { key: 'visibleToPublic', label: 'Visible on public volunteer portal' },
              { key: 'allowWaitlist', label: 'Allow waitlist when at capacity' },
            ] as { key: keyof ShiftPermissions; label: string }[]).map(({ key, label }) => (
              <label key={key} className="flex items-center justify-between cursor-pointer">
                <span className="text-xs text-neutral-700 dark:text-neutral-300">{label}</span>
                <button
                  type="button"
                  onClick={() => updatePerm(key, !(shift.permissions[key] as boolean))}
                  className={`relative w-8 h-4 rounded-full transition-colors flex-shrink-0 ${
                    (shift.permissions[key] as boolean) ? 'bg-primary-500' : 'bg-neutral-300 dark:bg-neutral-600'
                  }`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform ${
                    (shift.permissions[key] as boolean) ? 'translate-x-4' : ''
                  }`} />
                </button>
              </label>
            ))}
          </div>
          </PlanGate>
        )}
      </div>
    </div>
  );
}

// ─── API <-> Frontend adapter ─────────────────────────────────────────────────

interface ApiEvent {
  id: string;
  title: string;
  description?: string;
  category?: string;
  location?: string;
  address?: string;
  startDate?: string;
  endDate?: string;
  status: string;
  visibility?: string;
  maxVolunteers?: number;
  spotsAvailable?: number;
  tags?: string[];
  coverImage?: string;
  images?: string[];
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  needLead?: boolean;
  leadTag?: string;
  registrationDeadline?: string;
  shifts?: Shift[];
  eligibility?: EligibilitySettings;
  createdAt?: string;
  updatedAt?: string;
  locationId?: string | null;
  programId?: string | null;
  recurrenceType?: string | null;
  recurrenceInterval?: number;
  recurrenceDays?: string[];
  recurrenceEndDate?: string | null;
  recurrenceSeriesId?: string | null;
}

const API_TO_EVENT_STATUS: Record<string, EventStatus> = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  UPCOMING: 'published',
  ONGOING: 'published',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

const EVENT_TO_API_STATUS: Record<EventStatus, string> = {
  draft: 'DRAFT',
  published: 'PUBLISHED',
  cancelled: 'CANCELLED',
  completed: 'COMPLETED',
};

function mapApiEvent(v: ApiEvent): VolunteerEvent {
  const today = new Date().toISOString().split('T')[0];
  return {
    id: v.id,
    title: v.title,
    description: v.description ?? '',
    category: (v.category?.toLowerCase() as EventCategory) ?? 'other',
    coverImage: v.coverImage,
    images: v.images ?? [],
    location: v.location ?? '',
    address: v.address,
    startDate: v.startDate?.split('T')[0] ?? '',
    endDate: v.endDate?.split('T')[0] ?? '',
    status: API_TO_EVENT_STATUS[v.status] ?? 'draft',
    visibility: (v.visibility?.toLowerCase() as 'public' | 'private') ?? 'public',
    maxVolunteers: v.maxVolunteers ?? v.spotsAvailable,
    registrationDeadline: v.registrationDeadline,
    shifts: v.shifts ?? [],
    eligibility: v.eligibility ?? { ...DEFAULT_ELIGIBILITY, customRequirements: [] },
    tags: v.tags ?? [],
    createdAt: v.createdAt ?? today,
    updatedAt: v.updatedAt ?? today,
    contactName: v.contactName,
    contactEmail: v.contactEmail,
    contactPhone: v.contactPhone,
    notes: v.notes,
    needLead: v.needLead ?? false,
    leadTag: v.leadTag,
    locationId: v.locationId ?? null,
    programId: v.programId ?? null,
    recurrenceType: (v.recurrenceType as VolunteerEvent['recurrenceType']) ?? null,
    recurrenceInterval: v.recurrenceInterval ?? 1,
    recurrenceDays: v.recurrenceDays ?? [],
    recurrenceEndDate: v.recurrenceEndDate ?? null,
    recurrenceSeriesId: v.recurrenceSeriesId ?? null,
  };
}

function toApiEvent(ev: VolunteerEvent): Record<string, unknown> {
  return {
    title: ev.title,
    description: ev.description,
    category: ev.category,
    location: ev.location,
    address: ev.address,
    startDate: ev.startDate,
    endDate: ev.endDate,
    status: EVENT_TO_API_STATUS[ev.status] ?? 'DRAFT',
    visibility: ev.visibility?.toUpperCase() ?? 'PUBLIC',
    maxVolunteers: ev.maxVolunteers,
    spotsAvailable: ev.maxVolunteers,
    tags: ev.tags,
    coverImage: ev.coverImage ?? '',
    images: ev.images,
    contactName: ev.contactName ?? '',
    contactEmail: ev.contactEmail ?? '',
    contactPhone: ev.contactPhone ?? '',
    notes: ev.notes ?? '',
    registrationDeadline: ev.registrationDeadline ?? '',
    shifts: ev.shifts,
    eligibility: ev.eligibility,
    needLead: ev.needLead ?? false,
    leadTag: ev.leadTag ?? '',
    programId: ev.programId ?? null,
    recurrenceType: ev.recurrenceType ?? null,
    recurrenceInterval: ev.recurrenceInterval ?? 1,
    recurrenceDays: ev.recurrenceDays ?? [],
    recurrenceEndDate: ev.recurrenceEndDate ?? null,
    recurrenceCount: ev.recurrenceCount,
  };
}

// ─── Calendar View ───────────────────────────────────────────────────────────

const CAL_STATUS_CLS: Record<string, string> = {
  PUBLISHED: 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-300 border-success-200 dark:border-success-800',
  DRAFT:     'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-600',
  CANCELLED: 'bg-danger-100 dark:bg-danger-900/30 text-danger-600 dark:text-danger-400 border-danger-200 dark:border-danger-800',
  COMPLETED: 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 border-primary-200 dark:border-primary-800',
};

// ─── Calendar export helpers ─────────────────────────────────────────────────

function icsDateStr(dateStr: string | null): string {
  if (!dateStr) { const d = new Date(); return d.getFullYear().toString() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0'); }
  return dateStr.slice(0, 10).replace(/-/g, '');
}

function icsNextDay(dateStr: string | null): string {
  const base = dateStr ? dateStr.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const d = new Date(base + 'T00:00:00');
  d.setDate(d.getDate() + 1);
  return d.getFullYear().toString() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
}

function getGoogleCalUrl(title: string, startDate: string | null, endDate: string | null, description: string, location: string): string {
  const start = icsDateStr(startDate);
  const end   = endDate ? icsDateStr(endDate) : icsNextDay(startDate);
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: title, dates: start + '/' + end, details: description || '', location: location || '' }).toString();
}

function getOutlookUrl(title: string, startDate: string | null, endDate: string | null, description: string, location: string): string {
  const start = startDate?.slice(0,10) ?? new Date().toISOString().slice(0,10);
  const end   = endDate?.slice(0,10) ?? start;
  return 'https://outlook.live.com/calendar/0/deeplink/compose?' + new URLSearchParams({ subject: title, startdt: start, enddt: end, body: description || '', location: location || '', path: '/calendar/action/compose', rru: 'addevent' }).toString();
}

function downloadICS(title: string, startDate: string | null, endDate: string | null, description: string, location: string, uid: string): void {
  const dtStart = icsDateStr(startDate);
  const dtEnd   = endDate ? icsNextDay(endDate) : icsNextDay(startDate);
  const dtstamp = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15) + 'Z';
  const esc     = (s: string) => (s || '').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n');
  const lines   = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//VolunteerFlow//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH',
    'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${dtStart}`, `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${esc(title)}`, description ? `DESCRIPTION:${esc(description)}` : '', location ? `LOCATION:${esc(location)}` : '',
    `UID:${uid}@volunteerflow`, `DTSTAMP:${dtstamp}`, 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean);
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = title.replace(/[^a-z0-9]/gi, '-').toLowerCase() + '.ics';
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
}

function AddToCalendarMenu({ title, startDate, endDate, description, location, uid }: {
  title: string; startDate: string | null; endDate: string | null;
  description: string; location: string; uid: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos]   = useState({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 6, left: r.right - 176 });
    }
    setOpen(o => !o);
  };

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node) &&
          btnRef.current && !btnRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={btnRef}
        onClick={handleOpen}
        className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
        title="Add to calendar"
      >
        <CalendarDays className="w-3.5 h-3.5" />
        Add to Calendar
      </button>
      {open && (
        <div
          ref={menuRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
          className="w-44 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg overflow-hidden py-1"
        >
          <a href={getGoogleCalUrl(title, startDate, endDate, description, location)} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2.5 px-4 py-2 text-sm text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
            onClick={() => setOpen(false)}>
            <span className="font-bold text-[#4285F4] w-4 text-center">G</span>Google Calendar
          </a>
          <a href={getOutlookUrl(title, startDate, endDate, description, location)} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2.5 px-4 py-2 text-sm text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
            onClick={() => setOpen(false)}>
            <span className="font-bold text-[#0072C6] w-4 text-center">O</span>Outlook
          </a>
          <button onClick={() => { downloadICS(title, startDate, endDate, description, location, uid); setOpen(false); }}
            className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors border-t border-neutral-100 dark:border-neutral-700">
            <CalendarDays className="w-3.5 h-3.5 text-neutral-400 flex-shrink-0" />.ics file
          </button>
        </div>
      )}
    </div>
  );
}

function CalendarView({
  events,
  calViewMode,
  onEdit,
}: {
  events: VolunteerEvent[];
  calViewMode: 'month' | 'week';
  onEdit: (ev: VolunteerEvent) => void;
}) {
  const [anchor, setAnchor] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });

  const toDateStr = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const eventsOnDay = (day: Date): VolunteerEvent[] => {
    const ds = toDateStr(day);
    return events.filter(ev => {
      const start = (ev.startDate ?? '').slice(0, 10);
      const end   = (ev.endDate   ?? start).slice(0, 10);
      return start <= ds && ds <= end;
    });
  };

  const today = toDateStr(new Date());

  // ── Month view ────────────────────────────────────────────────────────────
  if (calViewMode === 'month') {
    const year  = anchor.getFullYear();
    const month = anchor.getMonth();
    const firstDow    = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthLabel  = new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const cells: (number | null)[] = [
      ...Array(firstDow).fill(null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ];
    while (cells.length % 7 !== 0) cells.push(null);

    return (
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-100 dark:border-neutral-800">
          <button
            onClick={() => setAnchor(new Date(year, month - 1, 1))}
            className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{monthLabel}</span>
          <button
            onClick={() => setAnchor(new Date(year, month + 1, 1))}
            className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 border-b border-neutral-100 dark:border-neutral-800">
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
            <div key={d} className="py-2 text-center text-xs font-semibold text-neutral-400 dark:text-neutral-500">{d}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-neutral-100 dark:divide-neutral-800">
          {cells.map((day, i) => {
            if (!day) return <div key={`blank-${i}`} className="min-h-[96px] bg-neutral-50/60 dark:bg-neutral-900/40" />;
            const cellDate = new Date(year, month, day);
            const ds = toDateStr(cellDate);
            const isToday = ds === today;
            const evs = eventsOnDay(cellDate);
            return (
              <div key={ds} className="min-h-[96px] p-1.5 bg-white dark:bg-neutral-800">
                <div className={`text-xs font-semibold mb-1 w-6 h-6 flex items-center justify-center rounded-full mx-auto ${
                  isToday ? 'bg-primary-600 text-white' : 'text-neutral-500 dark:text-neutral-400'
                }`}>
                  {day}
                </div>
                <div className="space-y-0.5">
                  {evs.slice(0, 3).map(ev => (
                    <button
                      key={ev.id}
                      onClick={() => onEdit(ev)}
                      title={ev.title}
                      className={`w-full text-left text-[10px] font-medium px-1.5 py-0.5 rounded border truncate leading-tight transition-opacity hover:opacity-75 ${CAL_STATUS_CLS[ev.status] ?? CAL_STATUS_CLS.DRAFT}`}
                    >
                      {ev.title}
                    </button>
                  ))}
                  {evs.length > 3 && (
                    <div className="text-[10px] text-neutral-400 dark:text-neutral-500 px-1">+{evs.length - 3} more</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    );
  }

  // ── Week view ─────────────────────────────────────────────────────────────
  const weekStart = new Date(anchor);
  weekStart.setDate(anchor.getDate() - anchor.getDay()); // back to Sunday
  weekStart.setHours(0, 0, 0, 0);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

  const weekLabel = `${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-100 dark:border-neutral-800">
        <button
          onClick={() => { const d = new Date(anchor); d.setDate(d.getDate() - 7); setAnchor(d); }}
          className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <span className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{weekLabel}</span>
        <button
          onClick={() => { const d = new Date(anchor); d.setDate(d.getDate() + 7); setAnchor(d); }}
          className="p-1.5 rounded hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-500 transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <div className="grid grid-cols-7 divide-x divide-neutral-100 dark:divide-neutral-800">
        {weekDays.map(day => {
          const ds = toDateStr(day);
          const isToday = ds === today;
          const evs = eventsOnDay(day);
          return (
            <div key={ds} className="flex flex-col">
              <div className={`text-center py-2.5 border-b border-neutral-100 dark:border-neutral-800 ${isToday ? 'bg-primary-50 dark:bg-primary-900/20' : ''}`}>
                <div className="text-[10px] font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wide">
                  {day.toLocaleDateString('en-US', { weekday: 'short' })}
                </div>
                <div className={`text-lg font-bold mt-0.5 leading-none ${isToday ? 'text-primary-600 dark:text-primary-400' : 'text-neutral-800 dark:text-neutral-200'}`}>
                  {day.getDate()}
                </div>
              </div>
              <div className="p-1 space-y-1 min-h-[140px]">
                {evs.map(ev => (
                  <button
                    key={ev.id}
                    onClick={() => onEdit(ev)}
                    title={ev.title}
                    className={`w-full text-left text-[10px] font-medium px-1.5 py-1 rounded border leading-snug transition-opacity hover:opacity-75 ${CAL_STATUS_CLS[ev.status] ?? CAL_STATUS_CLS.DRAFT}`}
                  >
                    <div className="truncate font-semibold">{ev.title}</div>
                    {ev.startDate && (
                      <div className="opacity-60 mt-0.5">{formatDate(ev.startDate)}</div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Events() {
  const [view, setView] = useState<PageView>('list');
  const [listViewMode, setListViewMode] = useState<'cards' | 'month' | 'week'>('cards');
  const [events, setEvents] = useState<VolunteerEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [usingMockData, setUsingMockData] = useState(false);
  const [locationMap, setLocationMap] = useState<Record<string, { name: string; color: string }>>({});
  const [editingEvent, setEditingEvent] = useState<VolunteerEvent | null>(null);
  const [activeEvent, setActiveEvent] = useState<VolunteerEvent | null>(null);
  const [checkinEvent, setCheckinEvent] = useState<{ id: string; title: string } | null>(null);
  const [seriesDeleteTarget, setSeriesDeleteTarget] = useState<VolunteerEvent | null>(null);
  const [openShiftId, setOpenShiftId] = useState<string | null>(null);
  const [shiftSignups, setShiftSignups] = useState<Record<string, { loading: boolean; data: ShiftSignupEntry[] }>>({});

  const toggleShift = async (eventId: string, shiftId: string) => {
    if (openShiftId === shiftId) { setOpenShiftId(null); return; }
    setOpenShiftId(shiftId);
    if (shiftSignups[shiftId]) return; // already loaded
    setShiftSignups(prev => ({ ...prev, [shiftId]: { loading: true, data: [] } }));
    try {
      const data = await api.get<ShiftSignupEntry[]>(`/events/${eventId}/shifts/${shiftId}/signups`);
      setShiftSignups(prev => ({ ...prev, [shiftId]: { loading: false, data: data ?? [] } }));
    } catch {
      setShiftSignups(prev => ({ ...prev, [shiftId]: { loading: false, data: [] } }));
    }
  };

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [filterCategory, setFilterCategory] = useState<string>('all');

  // Image URL input
  const [imageUrlInput, setImageUrlInput] = useState('');
  const coverFileRef = useRef<HTMLInputElement>(null);
  const galleryFileRef = useRef<HTMLInputElement>(null);

  // Event tag input (for the event's own tags array)
  const [tagInput, setTagInput] = useState('');

  // Custom requirement input
  const [requirementInput, setRequirementInput] = useState('');

  // Programs
  const [programs, setPrograms] = useState<{ id: string; name: string; color: string; icon: string }[]>([]);

  // Org volunteer tags (for lead tag picker)
  const [orgVolunteerTags, setOrgVolunteerTags] = useState<string[]>([]);
  const [leadTagInput, setLeadTagInput] = useState('');
  const [showLeadTagDropdown, setShowLeadTagDropdown] = useState(false);

  // Skills matching
  interface SuggestedVolunteer {
    id: string; firstName: string; lastName: string; email: string;
    avatar: string; skills: string[]; tags: string[];
    hoursContributed: number; status: string; score: number; matchedOn: string[];
  }
  const [skillsMatchingEnabled, setSkillsMatchingEnabled] = useState(false);
  const [suggestedVolunteers, setSuggestedVolunteers] = useState<SuggestedVolunteer[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  // Load feature flag once
  useEffect(() => {
    api.get<{ data: { skillsMatchingEnabled: boolean } }>('/settings/features')
      .then((r) => setSkillsMatchingEnabled((r as any)?.data?.skillsMatchingEnabled === true))
      .catch(() => {});
  }, []);

  // Load suggestions when opening an event detail
  useEffect(() => {
    if (!activeEvent || !skillsMatchingEnabled) { setSuggestedVolunteers([]); return; }
    setLoadingSuggestions(true);
    api.get<{ data: SuggestedVolunteer[] }>(`/events/${activeEvent.id}/suggested-volunteers`)
      .then((r) => setSuggestedVolunteers((r as any)?.data ?? []))
      .catch(() => setSuggestedVolunteers([]))
      .finally(() => setLoadingSuggestions(false));
  }, [activeEvent?.id, skillsMatchingEnabled]);

  // Fetch locations for badge display
  useEffect(() => {
    api.get<{ data: { id: string; name: string; color: string }[] }>('/locations')
      .then((r) => {
        const map: Record<string, { name: string; color: string }> = {};
        (r.data ?? []).forEach((l) => { map[l.id] = { name: l.name, color: l.color }; });
        setLocationMap(map);
      })
      .catch(() => {});
  }, []);

  const fetchEvents = (locationId?: string | null) => {
    const locId = locationId !== undefined ? locationId : (sessionStorage.getItem('vf_location_id') || null);
    const qs = locId ? `/events?limit=100&locationId=${encodeURIComponent(locId)}` : '/events?limit=100';
    setLoading(true);
    api.get<ApiEvent[]>(qs)
      .then((data) => { setEvents(data.map(mapApiEvent)); setUsingMockData(false); })
      .catch(() => { setEvents(MOCK_EVENTS); setUsingMockData(true); })
      .finally(() => setLoading(false));
  };

  // Fetch events on mount and whenever the sidebar location filter changes
  useEffect(() => {
    fetchEvents();
    const handler = () => fetchEvents();
    window.addEventListener('vf:locationchange', handler);
    return () => window.removeEventListener('vf:locationchange', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load org's volunteer tags for the lead-tag picker
  useEffect(() => {
    api.get<{ data: string[] }>('/volunteers/tags')
      .then(res => setOrgVolunteerTags((res as unknown as { data: string[] }).data ?? []))
      .catch(() => {});
  }, []);

  // Load programs for the program selector
  useEffect(() => {
    api.get<{ data: { id: string; name: string; color: string; icon: string }[] }>('/programs')
      .then(res => setPrograms((res as any).data ?? []))
      .catch(() => {});
  }, []);

  // ── Builder helpers ────────────────────────────────────────────────────

  const createBlankEvent = (): VolunteerEvent => ({
    id: generateId(),
    title: '',
    description: '',
    category: 'community',
    images: [],
    location: '',
    startDate: '',
    endDate: '',
    status: 'draft',
    visibility: 'public',
    shifts: [],
    eligibility: { ...DEFAULT_ELIGIBILITY, allowedStatuses: ['approved'], customRequirements: [] },
    tags: [],
    needLead: false,
    programId: null,
    createdAt: new Date().toISOString().split('T')[0],
    updatedAt: new Date().toISOString().split('T')[0],
  });

  const openBuilder = (event?: VolunteerEvent) => {
    const e = event
      ? { ...event, shifts: event.shifts.map((s) => ({ ...s })), eligibility: { ...event.eligibility, allowedStatuses: [...event.eligibility.allowedStatuses], customRequirements: [...event.eligibility.customRequirements] }, tags: [...event.tags], images: [...event.images] }
      : createBlankEvent();
    setEditingEvent(e);
    setImageUrlInput('');
    setTagInput('');
    setRequirementInput('');
    setView('builder');
  };

  const saveEvent = async () => {
    if (!editingEvent) return;
    const updated = { ...editingEvent, updatedAt: new Date().toISOString().split('T')[0] };
    const isNew = !events.some((ev) => ev.id === updated.id);

    if (usingMockData) {
      setEvents((prev) => {
        const idx = prev.findIndex((ev) => ev.id === updated.id);
        return idx >= 0 ? prev.map((ev, i) => (i === idx ? updated : ev)) : [...prev, updated];
      });
      setEditingEvent(null);
      setView('list');
      import('react-hot-toast').then(({ default: toast }) =>
        toast('⚠️ Backend offline — changes saved locally only. Reconnect and re-save to make shifts visible in the volunteer portal.', { duration: 8000 })
      );
      return;
    }

    try {
      if (isNew) {
        const result = await api.post<ApiEvent | ApiEvent[]>('/events', toApiEvent(updated));
        if (Array.isArray(result)) {
          setEvents((prev) => [...prev, ...result.map(mapApiEvent)]);
        } else {
          setEvents((prev) => [...prev, mapApiEvent(result)]);
        }
      } else {
        const saved = await api.put<ApiEvent>(`/events/${updated.id}`, toApiEvent(updated));
        setEvents((prev) => prev.map((ev) => (ev.id === updated.id ? mapApiEvent(saved) : ev)));
      }
      setEditingEvent(null);
      setView('list');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to save event';
      import('react-hot-toast').then(({ default: toast }) => toast.error(msg));
    }
  };

  const deleteEvent = (id: string) => {
    const ev = events.find((e) => e.id === id);
    if (ev?.recurrenceSeriesId) {
      setSeriesDeleteTarget(ev);
    } else {
      confirmDeleteEvent(id, 'this');
    }
  };

  const confirmDeleteEvent = async (id: string, scope: 'this' | 'future' | 'series') => {
    setSeriesDeleteTarget(null);
    if (!usingMockData) {
      try {
        await api.delete(`/events/${id}?scope=${scope}`);
      } catch {
        import('react-hot-toast').then(({ default: toast }) => toast.error('Failed to delete event'));
        return;
      }
    }
    if (scope === 'series') {
      const seriesId = events.find((e) => e.id === id)?.recurrenceSeriesId;
      setEvents((prev) => prev.filter((e) => e.recurrenceSeriesId !== seriesId));
    } else if (scope === 'future') {
      const target = events.find((e) => e.id === id);
      if (target) {
        const seriesId = target.recurrenceSeriesId;
        setEvents((prev) => prev.filter((e) =>
          !(e.recurrenceSeriesId === seriesId && e.startDate >= target.startDate)
        ));
      }
    } else {
      setEvents((prev) => prev.filter((e) => e.id !== id));
    }
    if (activeEvent?.id === id || scope !== 'this') setActiveEvent(null);
    if (view === 'detail') setView('list');
  };

  const duplicateEvent = async (ev: VolunteerEvent) => {
    const dup: VolunteerEvent = {
      ...ev,
      id: generateId(),
      title: `${ev.title} (Copy)`,
      status: 'draft',
      createdAt: new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString().split('T')[0],
      shifts: ev.shifts.map((s) => ({ ...s, id: generateId(), signedUp: 0 })),
      eligibility: { ...ev.eligibility, allowedStatuses: [...ev.eligibility.allowedStatuses], customRequirements: [...ev.eligibility.customRequirements] },
      tags: [...ev.tags],
      images: [...ev.images],
    };
    if (usingMockData) {
      setEvents((prev) => [...prev, dup]);
      return;
    }
    try {
      const created = await api.post<ApiEvent>('/events', toApiEvent(dup));
      setEvents((prev) => [...prev, mapApiEvent(created)]);
    } catch {
      import('react-hot-toast').then(({ default: toast }) => toast.error('Failed to duplicate event'));
    }
  };

  // Editing helpers — all use functional updater
  const updateField = <K extends keyof VolunteerEvent>(key: K, value: VolunteerEvent[K]) => {
    setEditingEvent((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateEligibility = <K extends keyof EligibilitySettings>(key: K, value: EligibilitySettings[K]) => {
    setEditingEvent((prev) =>
      prev ? { ...prev, eligibility: { ...prev.eligibility, [key]: value } } : prev,
    );
  };

  const addShift = () => {
    setEditingEvent((prev) => {
      if (!prev) return prev;
      const newShift: Shift = {
        id: generateId(),
        name: `Shift ${prev.shifts.length + 1}`,
        date: prev.startDate || '',
        startTime: '09:00',
        endTime: '12:00',
        capacity: 10,
        signedUp: 0,
        role: 'Volunteer',
        permissions: defaultShiftPermissions(),
      };
      return { ...prev, shifts: [...prev.shifts, newShift] };
    });
  };

  const updateShift = (shiftId: string, updated: Shift) => {
    setEditingEvent((prev) =>
      prev ? { ...prev, shifts: prev.shifts.map((s) => (s.id === shiftId ? updated : s)) } : prev,
    );
  };

  const deleteShift = (shiftId: string) => {
    setEditingEvent((prev) =>
      prev ? { ...prev, shifts: prev.shifts.filter((s) => s.id !== shiftId) } : prev,
    );
  };

  const addImage = () => {
    if (!imageUrlInput.trim()) return;
    setEditingEvent((prev) =>
      prev ? { ...prev, images: [...prev.images, imageUrlInput.trim()] } : prev,
    );
    setImageUrlInput('');
  };

  const removeImage = (idx: number) => {
    setEditingEvent((prev) =>
      prev ? { ...prev, images: prev.images.filter((_, i) => i !== idx) } : prev,
    );
  };

  const fileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    updateField('coverImage', dataUrl);
    if (coverFileRef.current) coverFileRef.current.value = '';
  };

  const handleGalleryFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const urls = await Promise.all(Array.from(files).map(fileToDataUrl));
    setEditingEvent((prev) =>
      prev ? { ...prev, images: [...prev.images, ...urls] } : prev,
    );
    if (galleryFileRef.current) galleryFileRef.current.value = '';
  };

  const addTag = () => {
    if (!tagInput.trim()) return;
    setEditingEvent((prev) => {
      if (!prev || prev.tags.includes(tagInput.trim().toLowerCase())) return prev;
      return { ...prev, tags: [...prev.tags, tagInput.trim().toLowerCase()] };
    });
    setTagInput('');
  };

  const removeTag = (t: string) => {
    setEditingEvent((prev) =>
      prev ? { ...prev, tags: prev.tags.filter((tag) => tag !== t) } : prev,
    );
  };

  const addRequirement = () => {
    if (!requirementInput.trim()) return;
    updateEligibility('customRequirements', [
      ...(editingEvent?.eligibility.customRequirements ?? []),
      requirementInput.trim(),
    ]);
    setRequirementInput('');
  };

  const removeRequirement = (idx: number) => {
    setEditingEvent((prev) =>
      prev
        ? { ...prev, eligibility: { ...prev.eligibility, customRequirements: prev.eligibility.customRequirements.filter((_, i) => i !== idx) } }
        : prev,
    );
  };

  // ── Filtering ──────────────────────────────────────────────────────────

  const EVENT_PAGE_SIZE = 12;

  const filtered = events.filter((ev) => {
    const q = searchTerm.toLowerCase();
    const matchSearch = !q || ev.title.toLowerCase().includes(q) || ev.location.toLowerCase().includes(q) || ev.category.includes(q);
    const matchStatus = filterStatus === 'all' || ev.status === filterStatus;
    const matchCat = filterCategory === 'all' || ev.category === filterCategory;
    return matchSearch && matchStatus && matchCat;
  });

  const eventTotalPages = Math.max(1, Math.ceil(filtered.length / EVENT_PAGE_SIZE));
  const eventSafePage = Math.min(page, eventTotalPages);
  const paginatedEvents = filtered.slice((eventSafePage - 1) * EVENT_PAGE_SIZE, eventSafePage * EVENT_PAGE_SIZE);

  // Reset page when filters change
  useEffect(() => { setPage(1); }, [searchTerm, filterStatus, filterCategory]);

  const totalVolunteers = (ev: VolunteerEvent) => ev.shifts.reduce((sum, s) => sum + s.signedUp, 0);
  const totalCapacity = (ev: VolunteerEvent) => ev.shifts.reduce((sum, s) => sum + s.capacity, 0);

  // ── Renders ────────────────────────────────────────────────────────────

  /** EVENT LIST VIEW */
  const renderList = () => (
    <div className="space-y-6">
      <SectionHeader
        title="Events"
        subtitle="Create, manage, and track volunteer events"
        action={
          <Button onClick={() => openBuilder()}>
            <Plus className="w-4 h-4 mr-2" />
            Create Event
          </Button>
        }
      />

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400 dark:text-neutral-500" />
            <input
              type="text"
              placeholder="Search events by name, location, or category..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={inputClass + ' !pl-10'}
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Filter className="w-5 h-5 text-neutral-500 dark:text-neutral-400 flex-shrink-0" />
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={selectClass}>
              <option value="all">All Status</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="cancelled">Cancelled</option>
              <option value="completed">Completed</option>
            </select>
            <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className={selectClass}>
              <option value="all">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
            {/* View mode toggle */}
            <div className="flex items-center border border-neutral-200 dark:border-neutral-700 rounded-lg p-0.5 gap-0.5 ml-auto sm:ml-0">
              {([
                { mode: 'cards', icon: <LayoutList className="w-4 h-4" />, title: 'List view' },
                { mode: 'month', icon: <CalendarDays className="w-4 h-4" />, title: 'Month view' },
                { mode: 'week',  icon: <Calendar className="w-4 h-4" />,     title: 'Week view' },
              ] as const).map(({ mode, icon, title }) => (
                <button
                  key={mode}
                  onClick={() => setListViewMode(mode)}
                  title={title}
                  className={`p-1.5 rounded transition-colors ${
                    listViewMode === mode
                      ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                      : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                  }`}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Offline banner */}
      {usingMockData && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-warning-50 dark:bg-warning-900/20 border border-warning-200 dark:border-warning-700 rounded-lg text-sm text-warning-700 dark:text-warning-400">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>Backend offline — showing demo data. Changes will not be saved.</span>
        </div>
      )}

      {/* Calendar or Cards */}
      {!loading && listViewMode !== 'cards' ? (
        filtered.length === 0 ? (
          <Card className="p-12 text-center">
            <Calendar className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mx-auto mb-3" />
            <p className="text-neutral-600 dark:text-neutral-400 mb-4">No events found</p>
            <Button onClick={() => openBuilder()}><Plus className="w-4 h-4 mr-2" />Create your first event</Button>
          </Card>
        ) : (
          <CalendarView
            events={filtered}
            calViewMode={listViewMode}
            onEdit={(ev) => openBuilder(ev)}
          />
        )
      ) : loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-5 animate-pulse space-y-3">
              <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-3/4" />
              <div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-full" />
              <div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-5/6" />
              <div className="flex gap-2 pt-2">
                <div className="h-5 w-16 bg-neutral-200 dark:bg-neutral-700 rounded-full" />
                <div className="h-5 w-20 bg-neutral-200 dark:bg-neutral-700 rounded-full" />
              </div>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <Calendar className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mx-auto mb-3" />
          <p className="text-neutral-600 dark:text-neutral-400 mb-4">No events found</p>
          <Button onClick={() => openBuilder()}>
            <Plus className="w-4 h-4 mr-2" />
            Create your first event
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {paginatedEvents.map((ev) => {
            const statusBadge = EVENT_STATUS_CONFIG[ev.status];
            const catMeta = CATEGORIES.find((c) => c.value === ev.category);
            const vol = totalVolunteers(ev);
            const cap = totalCapacity(ev);

            return (
              <Card key={ev.id} className="overflow-hidden hover:shadow-md transition-shadow flex flex-col">
                {/* Cover image */}
                {ev.coverImage ? (
                  <div className="h-40 bg-neutral-200 dark:bg-neutral-700 relative overflow-hidden">
                    <img src={ev.coverImage} alt="" className="w-full h-full object-cover" />
                    <div className="absolute top-3 right-3">
                      <Badge {...statusBadge} />
                    </div>
                  </div>
                ) : (
                  <div className="h-24 bg-gradient-to-br from-primary-100 to-primary-50 dark:from-primary-900/30 dark:to-neutral-800 flex items-center justify-center relative">
                    <Calendar className="w-8 h-8 text-primary-300 dark:text-primary-700" />
                    <div className="absolute top-3 right-3">
                      <Badge {...statusBadge} />
                    </div>
                  </div>
                )}

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
                      {ev.title || 'Untitled Event'}
                    </h3>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {ev.recurrenceSeriesId && (
                        <span title="Recurring event" className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-900/30 px-2 py-0.5 rounded">
                          <RefreshCw className="w-3 h-3" />
                          Recurring
                        </span>
                      )}
                      {catMeta && (
                        <span className="text-xs font-medium text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded">
                          {catMeta.label}
                        </span>
                      )}
                    </div>
                  </div>

                  {ev.locationId && locationMap[ev.locationId] && (
                    <div className="mb-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: locationMap[ev.locationId].color }} />
                        {locationMap[ev.locationId].name}
                      </span>
                    </div>
                  )}

                  <p className="text-sm text-neutral-500 dark:text-neutral-400 line-clamp-2 mb-3">
                    {ev.description || 'No description'}
                  </p>

                  {/* Meta info */}
                  <div className="space-y-1.5 mb-4 text-xs text-neutral-500 dark:text-neutral-400">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{formatDate(ev.startDate)}{ev.endDate !== ev.startDate ? ` – ${formatDate(ev.endDate)}` : ''}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="truncate">{ev.location}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{vol} / {cap} volunteers · {ev.shifts.length} shift{ev.shifts.length !== 1 ? 's' : ''}</span>
                    </div>
                    {ev.eligibility.allowedStatuses.length > 0 && (
                      <div className="flex items-center gap-2">
                        <Shield className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>
                          {ev.eligibility.allowedStatuses.map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(', ')} volunteers only
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Capacity bar */}
                  {cap > 0 && (
                    <div className="mb-4">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-neutral-500 dark:text-neutral-400">Capacity</span>
                        <span className="font-medium text-neutral-700 dark:text-neutral-300">{Math.round((vol / cap) * 100)}%</span>
                      </div>
                      <div className="h-2 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${vol / cap >= 0.9 ? 'bg-danger-500' : vol / cap >= 0.6 ? 'bg-warning-500' : 'bg-success-500'}`}
                          style={{ width: `${Math.min(100, (vol / cap) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Tags */}
                  {ev.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-4">
                      {ev.tags.map((t) => (
                        <span key={t} className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 text-[10px] rounded-full font-medium">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Action buttons */}
                  <div className="mt-auto pt-4 border-t border-neutral-100 dark:border-neutral-700 flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => openBuilder(ev)}>
                      <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                      Edit
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => { setActiveEvent(ev); setView('detail'); }}>
                      <Eye className="w-3.5 h-3.5 mr-1.5" />
                      View
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => duplicateEvent(ev)}>
                      <Copy className="w-3.5 h-3.5 mr-1.5" />
                      Duplicate
                    </Button>
                    <AddToCalendarMenu
                      title={ev.title || 'Untitled Event'}
                      startDate={ev.startDate || null}
                      endDate={ev.endDate || null}
                      description={ev.description || ''}
                      location={ev.location || ''}
                      uid={ev.id}
                    />
                    <button
                      onClick={() => deleteEvent(ev.id)}
                      className="ml-auto p-1.5 rounded hover:bg-danger-50 dark:hover:bg-danger-900/30 text-neutral-400 hover:text-danger-600 dark:hover:text-danger-400 transition-colors"
                      title="Delete event"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!loading && filtered.length > EVENT_PAGE_SIZE && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Showing {(eventSafePage - 1) * EVENT_PAGE_SIZE + 1}–{Math.min(eventSafePage * EVENT_PAGE_SIZE, filtered.length)} of {filtered.length} events
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={eventSafePage === 1}
            >
              Previous
            </Button>
            <span className="text-sm text-neutral-700 dark:text-neutral-300 px-2">
              {eventSafePage} / {eventTotalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(eventTotalPages, p + 1))}
              disabled={eventSafePage === eventTotalPages}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  /** EVENT BUILDER VIEW */
  const renderBuilder = () => {
    if (!editingEvent) return null;

    return (
      <div className="space-y-5">
        <SectionHeader
          title={editingEvent.title || 'New Event'}
          subtitle="Configure every detail of your event"
          action={
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => { setEditingEvent(null); setView('list'); }}>
                <ArrowLeft className="w-4 h-4 mr-2" />
                Cancel
              </Button>
              <Button onClick={saveEvent}>
                <CheckCircle className="w-4 h-4 mr-2" />
                Save Event
              </Button>
            </div>
          }
        />

        {/* ── Section 1: Basic Info ─────────────────────────────────────────── */}
        <BuilderSection title="Basic Information" subtitle="Name, description, and category" icon={FileText} defaultOpen>
          <Field label="Event Title" required>
            <input
              type="text"
              value={editingEvent.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="e.g. Community Clean-up Drive"
              className={inputClass}
            />
          </Field>

          <Field label="Description" required>
            <textarea
              value={editingEvent.description}
              onChange={(e) => updateField('description', e.target.value)}
              placeholder="Describe the event, expectations, and what volunteers can look forward to..."
              rows={4}
              className={inputClass + ' resize-none'}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Category">
              <select
                value={editingEvent.category}
                onChange={(e) => updateField('category', e.target.value as EventCategory)}
                className={selectClass + ' w-full'}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                value={editingEvent.status}
                onChange={(e) => updateField('status', e.target.value as EventStatus)}
                className={selectClass + ' w-full'}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="cancelled">Cancelled</option>
                <option value="completed">Completed</option>
              </select>
            </Field>
          </div>

          {programs.length > 0 && (
            <Field label="Program">
              <select
                value={editingEvent.programId ?? ''}
                onChange={(e) => updateField('programId', e.target.value || null)}
                className={selectClass + ' w-full'}
              >
                <option value="">— No program —</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>{p.icon} {p.name}</option>
                ))}
              </select>
            </Field>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Visibility">
              <div className="flex gap-3">
                {[
                  { value: 'public' as const, icon: Globe, label: 'Public' },
                  { value: 'private' as const, icon: Lock, label: 'Private' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => updateField('visibility', opt.value)}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border-2 text-sm font-medium transition-colors ${
                      editingEvent.visibility === opt.value
                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                        : 'border-neutral-200 dark:border-neutral-600 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-500'
                    }`}
                  >
                    <opt.icon className="w-4 h-4" />
                    {opt.label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Max Volunteers (overall)">
              <input
                type="number"
                min={0}
                value={editingEvent.maxVolunteers ?? ''}
                onChange={(e) => updateField('maxVolunteers', e.target.value ? parseInt(e.target.value) : undefined)}
                placeholder="Leave blank for no limit"
                className={inputClass}
              />
            </Field>
          </div>

          {/* Tags */}
          <Field label="Tags">
            <div className="flex flex-wrap gap-1.5 mb-2">
              {editingEvent.tags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs rounded-full font-medium">
                  #{t}
                  <button onClick={() => removeTag(t)} className="text-neutral-400 hover:text-danger-500">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
                placeholder="Add a tag..."
                className={inputClass + ' flex-1'}
              />
              <Button size="sm" variant="outline" onClick={addTag}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          </Field>

          {/* Lead */}
          <PlanGate feature="leader_user_type" mode="blur">
          <div className="border-t border-neutral-100 dark:border-neutral-700 pt-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Event Lead</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {editingEvent.needLead
                    ? 'Volunteers with the required role can claim this lead in the portal'
                    : 'Toggle on if this event requires a designated lead'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={editingEvent.needLead ?? false}
                onClick={() => updateField('needLead', !(editingEvent.needLead ?? false))}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors focus:outline-none ${
                  editingEvent.needLead ? 'bg-primary-500' : 'bg-neutral-200 dark:bg-neutral-600'
                }`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${editingEvent.needLead ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>

            {editingEvent.needLead && (
              <div className="space-y-3">
                <Field label="Required Tag to Lead">
                  <div className="relative">
                    <input
                      type="text"
                      value={leadTagInput !== '' ? leadTagInput : (editingEvent.leadTag ?? '')}
                      onChange={(e) => {
                        setLeadTagInput(e.target.value);
                        setShowLeadTagDropdown(true);
                        if (!e.target.value) updateField('leadTag', undefined);
                      }}
                      onFocus={() => setShowLeadTagDropdown(true)}
                      onBlur={() => setTimeout(() => setShowLeadTagDropdown(false), 150)}
                      placeholder="Search or type a tag…"
                      className={inputClass}
                    />
                    {showLeadTagDropdown && (
                      <div className="absolute z-50 w-full mt-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {orgVolunteerTags
                          .filter(t => !leadTagInput || t.toLowerCase().includes(leadTagInput.toLowerCase()))
                          .map(tag => (
                            <button
                              key={tag}
                              type="button"
                              onMouseDown={() => {
                                updateField('leadTag', tag);
                                setLeadTagInput('');
                                setShowLeadTagDropdown(false);
                              }}
                              className={`w-full text-left px-3 py-2 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-700 ${editingEvent.leadTag === tag ? 'text-primary-600 dark:text-primary-400 font-medium' : 'text-neutral-700 dark:text-neutral-300'}`}
                            >
                              {tag}
                            </button>
                          ))}
                        {leadTagInput.trim() && !orgVolunteerTags.some(t => t.toLowerCase() === leadTagInput.toLowerCase()) && (
                          <button
                            type="button"
                            onMouseDown={() => {
                              updateField('leadTag', leadTagInput.trim());
                              setLeadTagInput('');
                              setShowLeadTagDropdown(false);
                            }}
                            className="w-full text-left px-3 py-2 text-sm text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20"
                          >
                            Use &ldquo;{leadTagInput.trim()}&rdquo;
                          </button>
                        )}
                        {orgVolunteerTags.length === 0 && !leadTagInput && (
                          <p className="px-3 py-2 text-xs text-neutral-400">No volunteer tags yet — type to set one</p>
                        )}
                      </div>
                    )}
                  </div>
                  {editingEvent.leadTag && (
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="flex items-center gap-1.5 px-2.5 py-1 bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 text-xs font-medium rounded-md border border-violet-200 dark:border-violet-800">
                        {editingEvent.leadTag}
                        <button type="button" onClick={() => { updateField('leadTag', undefined); setLeadTagInput(''); }} className="hover:text-red-500">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    </div>
                  )}
                </Field>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-3">
              <Field label="Lead Name">
                <input type="text" value={editingEvent.contactName ?? ''} onChange={(e) => updateField('contactName', e.target.value || undefined)} placeholder="Jane Doe" className={inputClass} />
              </Field>
              <Field label="Lead Email">
                <input type="email" value={editingEvent.contactEmail ?? ''} onChange={(e) => updateField('contactEmail', e.target.value || undefined)} placeholder="jane@example.com" className={inputClass} />
              </Field>
              <Field label="Lead Phone">
                <input type="tel" value={editingEvent.contactPhone ?? ''} onChange={(e) => updateField('contactPhone', e.target.value || undefined)} placeholder="(555) 123-4567" className={inputClass} />
              </Field>
            </div>
          </div>
          </PlanGate>
        </BuilderSection>

        {/* ── Section 2: Images ─────────────────────────────────────────────── */}
        <BuilderSection title="Images" subtitle="Cover photo and gallery" icon={ImageIcon}>
          {/* Cover image */}
          <Field label="Cover Image">
            {editingEvent.coverImage ? (
              <div className="relative rounded-lg overflow-hidden h-44 bg-neutral-100 dark:bg-neutral-700 mb-2">
                <img src={editingEvent.coverImage} alt="Cover preview" className="w-full h-full object-cover" />
                <button
                  onClick={() => updateField('coverImage', undefined)}
                  className="absolute top-2 right-2 p-1.5 bg-black/60 rounded-full text-white hover:bg-black/80 transition-colors"
                  title="Remove cover image"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div
                onClick={() => coverFileRef.current?.click()}
                className="flex flex-col items-center justify-center h-36 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg cursor-pointer hover:border-primary-400 dark:hover:border-primary-500 transition-colors mb-2"
              >
                <Upload className="w-8 h-8 text-neutral-400 dark:text-neutral-500 mb-2" />
                <p className="text-sm text-neutral-500 dark:text-neutral-400">Click to upload a cover image</p>
                <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">or paste a URL below</p>
              </div>
            )}
            <input
              ref={coverFileRef}
              type="file"
              accept="image/*"
              onChange={handleCoverFileChange}
              className="hidden"
            />
            <div className="flex gap-2">
              <input
                type="url"
                value={editingEvent.coverImage?.startsWith('data:') ? '' : editingEvent.coverImage ?? ''}
                onChange={(e) => updateField('coverImage', e.target.value || undefined)}
                placeholder="Or paste an image URL..."
                className={inputClass + ' flex-1'}
              />
              <Button size="sm" variant="outline" onClick={() => coverFileRef.current?.click()}>
                <Upload className="w-4 h-4 mr-1.5" />
                Upload
              </Button>
            </div>
          </Field>

          {/* Additional images */}
          <Field label="Additional Images">
            <div className="flex gap-2 mb-3">
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addImage())}
                placeholder="Paste image URL..."
                className={inputClass + ' flex-1'}
              />
              <Button size="sm" variant="outline" onClick={addImage}>
                <Plus className="w-4 h-4 mr-1.5" />
                URL
              </Button>
              <Button size="sm" variant="outline" onClick={() => galleryFileRef.current?.click()}>
                <Upload className="w-4 h-4 mr-1.5" />
                Upload
              </Button>
              <input
                ref={galleryFileRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleGalleryFilesChange}
                className="hidden"
              />
            </div>

            {editingEvent.images.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {editingEvent.images.map((img, idx) => (
                  <div key={idx} className="relative group rounded-lg overflow-hidden h-24 bg-neutral-100 dark:bg-neutral-700">
                    <img src={img} alt="" className="w-full h-full object-cover" />
                    <button
                      onClick={() => removeImage(idx)}
                      className="absolute top-1 right-1 p-1 bg-black/60 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {/* Add more tile */}
                <button
                  onClick={() => galleryFileRef.current?.click()}
                  className="h-24 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg flex flex-col items-center justify-center hover:border-primary-400 dark:hover:border-primary-500 transition-colors"
                >
                  <Plus className="w-5 h-5 text-neutral-400 dark:text-neutral-500" />
                  <span className="text-[10px] text-neutral-400 dark:text-neutral-500 mt-0.5">Add more</span>
                </button>
              </div>
            ) : (
              <div
                onClick={() => galleryFileRef.current?.click()}
                className="flex flex-col items-center justify-center py-8 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg cursor-pointer hover:border-primary-400 dark:hover:border-primary-500 transition-colors"
              >
                <ImageIcon className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mb-2" />
                <p className="text-sm text-neutral-500 dark:text-neutral-400">Drop images here or click to upload</p>
                <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">You can also paste URLs above</p>
              </div>
            )}
          </Field>
        </BuilderSection>

        {/* ── Section 3: Location & Dates ───────────────────────────────────── */}
        <BuilderSection title="Location & Schedule" subtitle="Where and when the event takes place" icon={CalendarDays}>
          <Field label="Location Name" required>
            <input
              type="text"
              value={editingEvent.location}
              onChange={(e) => updateField('location', e.target.value)}
              placeholder="e.g. Central Park — West Entrance"
              className={inputClass}
            />
          </Field>
          <Field label="Full Address">
            <input
              type="text"
              value={editingEvent.address ?? ''}
              onChange={(e) => updateField('address', e.target.value || undefined)}
              placeholder="123 Park Ave, New York, NY 10001"
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Start Date" required>
              <input type="date" value={editingEvent.startDate} onChange={(e) => updateField('startDate', e.target.value)} className={inputClass} />
            </Field>
            <Field label="End Date" required>
              <input type="date" value={editingEvent.endDate} onChange={(e) => updateField('endDate', e.target.value)} className={inputClass} />
            </Field>
            <Field label="Registration Deadline">
              <input
                type="date"
                value={editingEvent.registrationDeadline ?? ''}
                onChange={(e) => updateField('registrationDeadline', e.target.value || undefined)}
                className={inputClass}
              />
            </Field>
          </div>

        </BuilderSection>

        {/* ── Section 3b: Recurrence ─────────────────────────────────────────── */}
        <BuilderSection title="Recurrence" subtitle="Make this event repeat on a schedule" icon={RefreshCw}>
          <Field label="Repeat">
            <select
              value={editingEvent.recurrenceType ?? ''}
              onChange={(e) => updateField('recurrenceType', (e.target.value || null) as VolunteerEvent['recurrenceType'])}
              className={inputClass}
            >
              <option value="">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </Field>

          {editingEvent.recurrenceType && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Repeat every">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={editingEvent.recurrenceInterval ?? 1}
                      onChange={(e) => updateField('recurrenceInterval', Math.max(1, parseInt(e.target.value) || 1))}
                      className={inputClass + ' w-20'}
                    />
                    <span className="text-sm text-neutral-500">
                      {editingEvent.recurrenceType === 'daily' ? 'day(s)' :
                       editingEvent.recurrenceType === 'weekly' ? 'week(s)' :
                       editingEvent.recurrenceType === 'monthly' ? 'month(s)' : 'year(s)'}
                    </span>
                  </div>
                </Field>
                <Field label="End date">
                  <input
                    type="date"
                    value={editingEvent.recurrenceEndDate ?? ''}
                    onChange={(e) => updateField('recurrenceEndDate', e.target.value || null)}
                    className={inputClass}
                  />
                </Field>
              </div>

              {editingEvent.recurrenceType === 'weekly' && (
                <Field label="Repeat on">
                  <div className="flex flex-wrap gap-2">
                    {(['sun','mon','tue','wed','thu','fri','sat'] as const).map((d) => {
                      const labels = { sun: 'Su', mon: 'Mo', tue: 'Tu', wed: 'We', thu: 'Th', fri: 'Fr', sat: 'Sa' };
                      const selected = (editingEvent.recurrenceDays ?? []).includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            const days = editingEvent.recurrenceDays ?? [];
                            updateField('recurrenceDays', selected ? days.filter((x) => x !== d) : [...days, d]);
                          }}
                          className={`w-9 h-9 rounded-full text-xs font-semibold transition-colors ${
                            selected
                              ? 'bg-primary-600 text-white'
                              : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600'
                          }`}
                        >
                          {labels[d]}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              )}

              {!editingEvent.recurrenceEndDate && (
                <Field label="Or after">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={editingEvent.recurrenceCount ?? ''}
                      onChange={(e) => updateField('recurrenceCount', e.target.value ? parseInt(e.target.value) : undefined)}
                      placeholder="e.g. 12"
                      className={inputClass + ' w-24'}
                    />
                    <span className="text-sm text-neutral-500">occurrences</span>
                  </div>
                </Field>
              )}

              <p className="text-xs text-neutral-400 bg-neutral-50 dark:bg-neutral-800 rounded-lg px-3 py-2">
                Saving will create multiple event instances — one for each occurrence. Each can be edited or deleted individually.
              </p>
            </>
          )}
        </BuilderSection>

        {/* ── Section 4: Shifts ──────────────────────────────────────────────── */}
        <BuilderSection title="Shifts" subtitle={`${editingEvent.shifts.length} shift${editingEvent.shifts.length !== 1 ? 's' : ''} configured`} icon={Clock}>
          {editingEvent.shifts.length === 0 ? (
            <div className="text-center py-6 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg">
              <Clock className="w-8 h-8 text-neutral-300 dark:text-neutral-600 mx-auto mb-2" />
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-3">No shifts added yet</p>
              <Button size="sm" onClick={addShift}>
                <Plus className="w-4 h-4 mr-1.5" />
                Add Shift
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {editingEvent.shifts.map((s) => (
                <ShiftRow
                  key={s.id}
                  shift={s}
                  onUpdate={(updated) => updateShift(s.id, updated)}
                  onDelete={() => deleteShift(s.id)}
                />
              ))}
              <button
                onClick={addShift}
                className="w-full flex items-center justify-center gap-2 py-2.5 border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-lg text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:border-primary-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add Another Shift
              </button>
            </div>
          )}
        </BuilderSection>

        {/* ── Section 5: Eligibility ─────────────────────────────────────────── */}
        <BuilderSection title="Eligibility & Requirements" subtitle="Control who can sign up" icon={Shield}>
          {/* Allowed volunteer statuses */}
          <Field label="Allowed Volunteer Statuses" required>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">Select which volunteer statuses are permitted to register for this event.</p>
            <div className="space-y-2">
              {(['approved', 'pending', 'rejected'] as VolunteerStatus[]).map((status) => {
                const cfg = VOLUNTEER_STATUS_CONFIG[status];
                const StatusIcon = cfg.icon;
                const checked = editingEvent.eligibility.allowedStatuses.includes(status);
                return (
                  <label
                    key={status}
                    className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                      checked
                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                        : 'border-neutral-200 dark:border-neutral-700 hover:border-neutral-300 dark:hover:border-neutral-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const current = editingEvent.eligibility.allowedStatuses;
                        const next = checked ? current.filter((s) => s !== status) : [...current, status];
                        updateEligibility('allowedStatuses', next);
                      }}
                      className="rounded border-neutral-300 dark:border-neutral-600 text-primary-600 focus:ring-primary-500"
                    />
                    <StatusIcon className={`w-5 h-5 ${cfg.color}`} />
                    <div className="flex-1">
                      <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">{cfg.label}</span>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {status === 'approved' && 'Volunteers whose application has been approved'}
                        {status === 'pending' && 'Volunteers with pending applications — not yet reviewed'}
                        {status === 'rejected' && 'Volunteers whose application was denied'}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </Field>

          {/* Require application */}
          <div className="flex items-center justify-between p-4 rounded-lg bg-neutral-50 dark:bg-neutral-700/30 border border-neutral-200 dark:border-neutral-700">
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-primary-600 dark:text-primary-400" />
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Require Application Form</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Volunteers must complete a specific application before registering</p>
              </div>
            </div>
            <button
              onClick={() => updateEligibility('requireApplication', !editingEvent.eligibility.requireApplication)}
              className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
                editingEvent.eligibility.requireApplication ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                  editingEvent.eligibility.requireApplication ? 'translate-x-5' : ''
                }`}
              />
            </button>
          </div>

          {editingEvent.eligibility.requireApplication && (
            <Field label="Application Form">
              <select
                value={editingEvent.eligibility.applicationTemplateId ?? ''}
                onChange={(e) => updateEligibility('applicationTemplateId', e.target.value || undefined)}
                className={selectClass + ' w-full'}
              >
                <option value="">Select an application form...</option>
                {APPLICATION_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </Field>
          )}

          {/* Background check */}
          <div className="flex items-center justify-between p-4 rounded-lg bg-neutral-50 dark:bg-neutral-700/30 border border-neutral-200 dark:border-neutral-700">
            <div className="flex items-center gap-3">
              <Shield className="w-5 h-5 text-warning-600 dark:text-warning-400" />
              <div>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Require Background Check</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Only volunteers with a completed background check can sign up</p>
              </div>
            </div>
            <button
              onClick={() => updateEligibility('requireBackgroundCheck', !editingEvent.eligibility.requireBackgroundCheck)}
              className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
                editingEvent.eligibility.requireBackgroundCheck ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                  editingEvent.eligibility.requireBackgroundCheck ? 'translate-x-5' : ''
                }`}
              />
            </button>
          </div>

          {/* Minimum age */}
          <Field label="Minimum Age">
            <input
              type="number"
              min={0}
              value={editingEvent.eligibility.minimumAge ?? ''}
              onChange={(e) => updateEligibility('minimumAge', e.target.value ? parseInt(e.target.value) : undefined)}
              placeholder="Leave blank for no age requirement"
              className={inputClass}
            />
          </Field>

          {/* Custom requirements */}
          <Field label="Custom Requirements">
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-2">Add any additional requirements volunteers must meet.</p>
            {editingEvent.eligibility.customRequirements.length > 0 && (
              <div className="space-y-1.5 mb-3">
                {editingEvent.eligibility.customRequirements.map((req, idx) => (
                  <div key={idx} className="flex items-center gap-2 p-2.5 bg-neutral-50 dark:bg-neutral-700/30 rounded-lg">
                    <AlertCircle className="w-4 h-4 text-warning-500 flex-shrink-0" />
                    <span className="flex-1 text-sm text-neutral-700 dark:text-neutral-300">{req}</span>
                    <button
                      onClick={() => removeRequirement(idx)}
                      className="p-0.5 rounded text-neutral-400 hover:text-danger-500 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={requirementInput}
                onChange={(e) => setRequirementInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addRequirement())}
                placeholder="e.g. Must wear closed-toe shoes"
                className={inputClass + ' flex-1'}
              />
              <Button size="sm" variant="outline" onClick={addRequirement}>
                <Plus className="w-4 h-4 mr-1" />
                Add
              </Button>
            </div>
          </Field>
        </BuilderSection>

        {/* ── Section 6: Notes ───────────────────────────────────────────────── */}
        <BuilderSection title="Internal Notes" subtitle="Private notes for organizers only" icon={Briefcase}>
          <Field label="Organizer Notes">
            <textarea
              value={editingEvent.notes ?? ''}
              onChange={(e) => updateField('notes', e.target.value || undefined)}
              placeholder="Internal notes, reminders, or special instructions for the organizing team..."
              rows={4}
              className={inputClass + ' resize-none'}
            />
          </Field>
        </BuilderSection>
      </div>
    );
  };

  /** EVENT DETAIL VIEW */
  const renderDetail = () => {
    if (!activeEvent) return null;
    const statusBadge = EVENT_STATUS_CONFIG[activeEvent.status];
    const catMeta = CATEGORIES.find((c) => c.value === activeEvent.category);
    const vol = totalVolunteers(activeEvent);
    const cap = totalCapacity(activeEvent);

    return (
      <div className="space-y-6">
        <SectionHeader
          title={activeEvent.title}
          action={
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => { setActiveEvent(null); setView('list'); }}>
                <ArrowLeft className="w-4 h-4 mr-2" />
                Back
              </Button>
              <Button variant="outline" onClick={() => setCheckinEvent({ id: activeEvent.id, title: activeEvent.title })}>
                <QrCode className="w-4 h-4 mr-2" />
                Check-in
              </Button>
              <Button onClick={() => openBuilder(activeEvent)}>
                <Edit3 className="w-4 h-4 mr-2" />
                Edit Event
              </Button>
            </div>
          }
        />

        {/* Cover image */}
        {activeEvent.coverImage && (
          <div className="rounded-xl overflow-hidden h-56 bg-neutral-200 dark:bg-neutral-700">
            <img src={activeEvent.coverImage} alt="" className="w-full h-full object-cover" />
          </div>
        )}

        {/* Status & meta */}
        <Card className="p-5">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <Badge {...statusBadge} />
            {catMeta && (
              <span className="text-xs font-medium text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded">
                {catMeta.label}
              </span>
            )}
            <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
              {activeEvent.visibility === 'public' ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {activeEvent.visibility === 'public' ? 'Public' : 'Private'}
            </span>
            {activeEvent.tags.map((t) => (
              <span key={t} className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400 text-[10px] rounded-full font-medium">#{t}</span>
            ))}
          </div>

          <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap mb-4">{activeEvent.description}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">Date</p>
              <p className="font-medium text-neutral-900 dark:text-neutral-100">{formatDate(activeEvent.startDate)}{activeEvent.endDate !== activeEvent.startDate ? ` – ${formatDate(activeEvent.endDate)}` : ''}</p>
            </div>
            <div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">Location</p>
              <p className="font-medium text-neutral-900 dark:text-neutral-100">{activeEvent.location}</p>
              {activeEvent.address && <p className="text-xs text-neutral-400 dark:text-neutral-500">{activeEvent.address}</p>}
            </div>
            <div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">Volunteers</p>
              <p className="font-medium text-neutral-900 dark:text-neutral-100">{vol} / {cap}</p>
            </div>
            {activeEvent.registrationDeadline && (
              <div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-0.5">Registration Deadline</p>
                <p className="font-medium text-neutral-900 dark:text-neutral-100">{formatDate(activeEvent.registrationDeadline)}</p>
              </div>
            )}
          </div>

          {/* Lead */}
          {(activeEvent.needLead || activeEvent.contactName || activeEvent.contactEmail) && (
            <div className="mt-4 pt-4 border-t border-neutral-100 dark:border-neutral-700">
              <div className="flex items-center gap-2 mb-1.5">
                <UserCheck className="w-3.5 h-3.5 text-primary-500" />
                <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">Event Lead</p>
                {activeEvent.needLead && !activeEvent.contactName && (
                  <span className="ml-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-warning-100 dark:bg-warning-900/40 text-warning-700 dark:text-warning-400">
                    Lead Needed
                  </span>
                )}
              </div>
              {activeEvent.needLead && !activeEvent.contactName ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Open to volunteers
                  {activeEvent.leadTag ? (
                    <> with tag <span className="font-semibold text-violet-600 dark:text-violet-400">{activeEvent.leadTag}</span></>
                  ) : null}
                </p>
              ) : (
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {activeEvent.contactName}
                  {activeEvent.contactEmail ? ` · ${activeEvent.contactEmail}` : ''}
                  {activeEvent.contactPhone ? ` · ${activeEvent.contactPhone}` : ''}
                </p>
              )}
            </div>
          )}
        </Card>

        {/* Shifts */}
        <div>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3">
            Shifts ({activeEvent.shifts.length})
          </h2>
          <PlanGate feature="conflict_detection" mode="hide">
          {(() => {
            const conflicts = detectConflicts(activeEvent.shifts, shiftSignups);
            if (conflicts.size > 0) {
              return (
                <div className="flex items-start gap-2 mb-3 px-3 py-2.5 rounded-lg bg-warning-50 dark:bg-warning-900/20 border border-warning-200 dark:border-warning-800 text-warning-700 dark:text-warning-400 text-sm">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span><strong>{conflicts.size} volunteer{conflicts.size !== 1 ? 's' : ''}</strong> {conflicts.size !== 1 ? 'are' : 'is'} double-booked across overlapping shifts.</span>
                </div>
              );
            }
            return null;
          })()}
          </PlanGate>
          <div className="space-y-3">
            {activeEvent.shifts.map((s) => {
              const isOpen = openShiftId === s.id;
              const rosterEntry = shiftSignups[s.id];
              const conflicts = detectConflicts(activeEvent.shifts, shiftSignups);
              return (
                <Card key={s.id} className="overflow-hidden">
                  <button
                    type="button"
                    className="w-full text-left p-4 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors"
                    onClick={() => toggleShift(activeEvent.id, s.id)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          {isOpen
                            ? <ChevronDown className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                            : <ChevronRight className="w-4 h-4 text-neutral-400 flex-shrink-0" />}
                          <h4 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{s.name}</h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400 mt-1 ml-6">
                          <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" />{formatDate(s.date)}</span>
                          <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{formatTime(s.startTime)} – {formatTime(s.endTime)}</span>
                          <span className="flex items-center gap-1"><Briefcase className="w-3.5 h-3.5" />{s.role}</span>
                        </div>
                        {s.description && <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1 ml-6">{s.description}</p>}
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        <div className="text-right">
                          <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{s.signedUp} / {s.capacity}</p>
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400">volunteers</p>
                        </div>
                        <div className="w-20 h-2 bg-neutral-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${s.signedUp / s.capacity >= 0.9 ? 'bg-danger-500' : s.signedUp / s.capacity >= 0.6 ? 'bg-warning-500' : 'bg-success-500'}`}
                            style={{ width: `${Math.min(100, (s.signedUp / s.capacity) * 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-neutral-100 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50 px-4 py-3">
                      {rosterEntry?.loading ? (
                        <div className="flex items-center gap-2 text-sm text-neutral-400 py-2">
                          <div className="w-4 h-4 border-2 border-neutral-300 border-t-primary-500 rounded-full animate-spin" />
                          Loading…
                        </div>
                      ) : !rosterEntry?.data.length ? (
                        <p className="text-sm text-neutral-400 dark:text-neutral-500 py-2">No one signed up yet.</p>
                      ) : (
                        <ul className="divide-y divide-neutral-100 dark:divide-neutral-700">
                          {rosterEntry.data.map((entry) => (
                            <li key={entry.id} className="flex items-center gap-3 py-2">
                              {entry.volunteer.avatar
                                ? <img src={entry.volunteer.avatar} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                                : <div className="w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-xs font-bold text-primary-600 dark:text-primary-400 flex-shrink-0">
                                    {entry.volunteer.firstName[0]}{entry.volunteer.lastName[0]}
                                  </div>
                              }
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                                  {entry.volunteer.firstName} {entry.volunteer.lastName}
                                </p>
                                <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{entry.volunteer.email}</p>
                              </div>
                              <PlanGate feature="conflict_detection" mode="hide">
                                {conflicts.has(entry.volunteer.id) && (
                                  <span title="Double-booked: this volunteer is signed up for an overlapping shift" className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400">
                                    <AlertCircle className="w-3 h-3" /> Conflict
                                  </span>
                                )}
                              </PlanGate>
                              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${
                                entry.status === 'APPROVED'
                                  ? 'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400'
                                  : entry.status === 'PENDING'
                                  ? 'bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400'
                                  : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-400'
                              }`}>
                                {entry.status}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>

        {/* Eligibility summary */}
        <div>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Eligibility</h2>
          <Card className="p-5 space-y-3">
            <div>
              <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide mb-2">Allowed Statuses</p>
              <div className="flex flex-wrap gap-2">
                {activeEvent.eligibility.allowedStatuses.map((s) => {
                  const cfg = VOLUNTEER_STATUS_CONFIG[s];
                  const SIcon = cfg.icon;
                  return (
                    <span key={s} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${cfg.color} bg-neutral-50 dark:bg-neutral-700/50`}>
                      <SIcon className="w-3.5 h-3.5" />
                      {cfg.label}
                    </span>
                  );
                })}
              </div>
            </div>

            {activeEvent.eligibility.requireApplication && (
              <p className="text-sm text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary-500" />
                Application form required{activeEvent.eligibility.applicationTemplateId ? ` — ${APPLICATION_TEMPLATES.find((t) => t.id === activeEvent.eligibility.applicationTemplateId)?.name ?? activeEvent.eligibility.applicationTemplateId}` : ''}
              </p>
            )}
            {activeEvent.eligibility.requireBackgroundCheck && (
              <p className="text-sm text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                <Shield className="w-4 h-4 text-warning-500" />
                Background check required
              </p>
            )}
            {activeEvent.eligibility.minimumAge && (
              <p className="text-sm text-neutral-700 dark:text-neutral-300 flex items-center gap-2">
                <Users className="w-4 h-4 text-neutral-500" />
                Minimum age: {activeEvent.eligibility.minimumAge}
              </p>
            )}
            {activeEvent.eligibility.customRequirements.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide mb-1.5">Additional Requirements</p>
                <ul className="space-y-1">
                  {activeEvent.eligibility.customRequirements.map((req, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-neutral-700 dark:text-neutral-300">
                      <AlertCircle className="w-4 h-4 text-warning-500 mt-0.5 flex-shrink-0" />
                      {req}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>

        {/* Suggested volunteers */}
        {skillsMatchingEnabled && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Zap className="w-4 h-4 text-primary-500" />
              <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">Suggested Volunteers</h2>
              {!loadingSuggestions && (
                <span className="text-xs text-neutral-400 dark:text-neutral-500">
                  {suggestedVolunteers.length === 0
                    ? activeEvent.tags.length === 0 ? '— add tags to the event to match' : '— no matches'
                    : `${suggestedVolunteers.length} match${suggestedVolunteers.length !== 1 ? 'es' : ''}`}
                </span>
              )}
            </div>
            <Card className="p-4">
              {loadingSuggestions ? (
                <div className="flex items-center gap-2 py-4 justify-center">
                  <div className="w-4 h-4 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-sm text-neutral-500 dark:text-neutral-400">Finding matches…</span>
                </div>
              ) : suggestedVolunteers.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400 text-center py-4">
                  {activeEvent.tags.length === 0
                    ? 'Add tags to this event to automatically match volunteers with relevant skills.'
                    : 'No volunteers with matching skills or tags found.'}
                </p>
              ) : (
                <div className="divide-y divide-neutral-100 dark:divide-neutral-700">
                  {suggestedVolunteers.map((v) => (
                    <div key={v.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      {v.avatar ? (
                        <img src={v.avatar} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center flex-shrink-0 text-xs font-semibold text-primary-600 dark:text-primary-400">
                          {v.firstName[0]}{v.lastName[0]}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {v.firstName} {v.lastName}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{v.email}</p>
                        {v.matchedOn.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {v.matchedOn.map((t) => (
                              <span key={t} className="px-1.5 py-0.5 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 text-[10px] rounded font-medium">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {v.score > 0 && (
                          <span className="text-xs font-semibold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded-full">
                            {v.score} match{v.score !== 1 ? 'es' : ''}
                          </span>
                        )}
                        <a
                          href={`/volunteers/${v.id}`}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                          title="View volunteer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* Internal notes */}
        {activeEvent.notes && (
          <div>
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-3">Internal Notes</h2>
            <Card className="p-5">
              <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">{activeEvent.notes}</p>
            </Card>
          </div>
        )}
      </div>
    );
  };

  // ── Page ─────────────────────────────────────────────────────────────────

  return (
    <Layout>
      <Head><title>Events — VolunteerFlow</title></Head>
      <div className="space-y-6 max-w-6xl mx-auto">
        {view === 'list' && renderList()}
        {view === 'builder' && renderBuilder()}
        {view === 'detail' && renderDetail()}
      </div>
      {checkinEvent && <CheckinPanel event={checkinEvent} onClose={() => setCheckinEvent(null)} />}

      {/* Series delete modal */}
      {seriesDeleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mx-auto mb-4">
              <RefreshCw className="w-6 h-6 text-red-500" />
            </div>
            <h3 className="text-lg font-bold text-neutral-900 dark:text-neutral-100 text-center mb-1">Delete recurring event</h3>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 text-center mb-6">
              &ldquo;{seriesDeleteTarget.title}&rdquo; is part of a recurring series. What would you like to delete?
            </p>
            <div className="space-y-2">
              <button
                onClick={() => confirmDeleteEvent(seriesDeleteTarget.id, 'this')}
                className="w-full px-4 py-2.5 text-sm font-semibold text-neutral-700 dark:text-neutral-200 border border-neutral-300 dark:border-neutral-600 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left"
              >
                This event only
              </button>
              <button
                onClick={() => confirmDeleteEvent(seriesDeleteTarget.id, 'future')}
                className="w-full px-4 py-2.5 text-sm font-semibold text-neutral-700 dark:text-neutral-200 border border-neutral-300 dark:border-neutral-600 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left"
              >
                This and all following events
              </button>
              <button
                onClick={() => confirmDeleteEvent(seriesDeleteTarget.id, 'series')}
                className="w-full px-4 py-2.5 text-sm font-semibold text-red-600 border border-red-200 dark:border-red-800 rounded-xl hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors text-left"
              >
                All events in the series
              </button>
            </div>
            <button
              onClick={() => setSeriesDeleteTarget(null)}
              className="w-full mt-3 px-4 py-2 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </Layout>
  );
}
