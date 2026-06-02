import { useState, useMemo, useEffect } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import { PlanGate } from '@/components/PlanGate';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api } from '@/lib/api';
import {
  FileText,
  Download,
  Printer,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  BarChart2,
  Filter,
  Bell,
  Plus,
  Trash2,
  Pencil,
  Mail,
  Clock,
  X,
  TrendingUp,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface VolunteerRow {
  id: string;
  name: string;
  email: string;
  avatar: string;
  total_hours: number;
  events_attended: number;
  sessions: { event: string; category: string; date: string; hours: number }[];
}

interface CategoryRow {
  category: string;
  total_hours: number;
  volunteers: number;
}

interface ProgramRow {
  program_id: string;
  program_name: string;
  total_hours: number;
  volunteers: number;
  sessions: number;
}

interface ReportData {
  org: {
    org_name: string;
    logo_url: string;
    logo_base64: string;
    address: string;
    org_email: string;
    phone: string;
    tax_id: string;
  };
  summary: {
    total_hours: string;
    unique_volunteers: string;
    total_sessions: string;
  };
  by_volunteer: VolunteerRow[];
  by_category: CategoryRow[];
  by_program: ProgramRow[];
  generated_at: string;
  date_range: { from: string | null; to: string | null };
}

type ReportType = 'session' | 'volunteer' | 'event' | 'category';

interface FieldDef {
  key: string;
  label: string;
  fmt?: (v: unknown) => string;
}

interface ReportSchedule {
  id: string;
  name: string;
  frequency: 'weekly' | 'monthly';
  day_of_week: number;
  day_of_month: number;
  hour: number;
  report_type: ReportType;
  fields: string[];
  filters: Record<string, string>;
  recipients: string[];
  enabled: boolean;
  last_sent_at: string | null;
  created_at: string;
}

interface CustomResult {
  rows: Record<string, unknown>[];
  meta: {
    count: number;
    generated_at: string;
    date_range: { from: string | null; to: string | null };
    type: ReportType;
  };
}

type ReportKind = 'grant' | 'impact' | 'programs' | 'yearend' | 'custom';

interface SavedReportMeta {
  id: string;
  kind: ReportKind;
  title: string;
  params: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
}

interface SavedReportFull extends SavedReportMeta {
  snapshot: unknown;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const THIS_YEAR_START = `${new Date().getFullYear()}-01-01`;
const TODAY = new Date().toISOString().slice(0, 10);

const QUICK_RANGES = [
  { label: 'This year',  from: `${new Date().getFullYear()}-01-01`,     to: TODAY },
  { label: 'Last year',  from: `${new Date().getFullYear() - 1}-01-01`, to: `${new Date().getFullYear() - 1}-12-31` },
  { label: 'Q1', from: `${new Date().getFullYear()}-01-01`, to: `${new Date().getFullYear()}-03-31` },
  { label: 'Q2', from: `${new Date().getFullYear()}-04-01`, to: `${new Date().getFullYear()}-06-30` },
  { label: 'Q3', from: `${new Date().getFullYear()}-07-01`, to: `${new Date().getFullYear()}-09-30` },
  { label: 'Q4', from: `${new Date().getFullYear()}-10-01`, to: `${new Date().getFullYear()}-12-31` },
];

const FIELD_DEFS: Record<ReportType, FieldDef[]> = {
  session: [
    { key: 'volunteer_name',  label: 'Volunteer' },
    { key: 'volunteer_email', label: 'Email' },
    { key: 'volunteer_phone', label: 'Phone' },
    { key: 'event_name',      label: 'Event' },
    { key: 'category',        label: 'Category' },
    { key: 'event_location',  label: 'Location' },
    { key: 'date',            label: 'Date',      fmt: v => v ? String(v).slice(0, 10) : '—' },
    { key: 'hours',           label: 'Hours',     fmt: v => v != null ? Number(v).toFixed(1) + 'h' : '—' },
    { key: 'status',          label: 'Status' },
    { key: 'notes',           label: 'Notes' },
    { key: 'check_in',        label: 'Check-in',  fmt: v => v ? String(v).slice(0, 5) : '—' },
    { key: 'check_out',       label: 'Check-out', fmt: v => v ? String(v).slice(0, 5) : '—' },
  ],
  volunteer: [
    { key: 'volunteer_name',  label: 'Volunteer' },
    { key: 'volunteer_email', label: 'Email' },
    { key: 'volunteer_phone', label: 'Phone' },
    { key: 'total_hours',     label: 'Total Hours', fmt: v => v != null ? Number(v).toFixed(1) + 'h' : '—' },
    { key: 'session_count',   label: 'Sessions' },
    { key: 'event_count',     label: 'Events' },
    { key: 'first_session',   label: 'First Session', fmt: v => v ? String(v).slice(0, 10) : '—' },
    { key: 'last_session',    label: 'Last Session',  fmt: v => v ? String(v).slice(0, 10) : '—' },
  ],
  event: [
    { key: 'event_name',      label: 'Event' },
    { key: 'category',        label: 'Category' },
    { key: 'event_location',  label: 'Location' },
    { key: 'date',            label: 'Date',        fmt: v => v ? String(v).slice(0, 10) : '—' },
    { key: 'total_hours',     label: 'Total Hours', fmt: v => v != null ? Number(v).toFixed(1) + 'h' : '—' },
    { key: 'volunteer_count', label: 'Volunteers' },
    { key: 'session_count',   label: 'Sessions' },
  ],
  category: [
    { key: 'category',        label: 'Category' },
    { key: 'total_hours',     label: 'Total Hours', fmt: v => v != null ? Number(v).toFixed(1) + 'h' : '—' },
    { key: 'volunteer_count', label: 'Volunteers' },
    { key: 'event_count',     label: 'Events' },
    { key: 'session_count',   label: 'Sessions' },
  ],
};

const DEFAULT_FIELDS: Record<ReportType, string[]> = {
  session:   ['volunteer_name', 'event_name', 'category', 'date', 'hours', 'status'],
  volunteer: ['volunteer_name', 'volunteer_email', 'total_hours', 'session_count', 'first_session', 'last_session'],
  event:     ['event_name', 'category', 'date', 'total_hours', 'volunteer_count'],
  category:  ['category', 'total_hours', 'volunteer_count', 'event_count', 'session_count'],
};

const TYPE_DESC: Record<ReportType, string> = {
  session:   'One row per log entry. Best for detailed session audits and compliance.',
  volunteer: 'One row per volunteer. Total hours, attendance, and date range.',
  event:     'One row per event. Participation and hours breakdown by program.',
  category:  'One row per category. High-level impact summary across programs.',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(hours: string | number) {
  return Number(hours).toFixed(1);
}

function fmtDate(d: string | null) {
  if (!d) return '—';
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function fmtTs(iso: string) {
  return new Date(iso).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' });
}

const presetBtn = 'px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors';
const inputCls  = 'px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500';

// ─── Saved Reports (auto-saved snapshots) ───────────────────────────────────────

const KIND_LABEL: Record<ReportKind, string> = {
  grant:    'Grant Report',
  impact:   'Impact Report',
  programs: 'Program Breakdown',
  yearend:  'Year-End Certificates',
  custom:   'Custom Report',
};

function autoTitle(kind: ReportKind, from: string, to: string, extra?: string) {
  const range = `${from || 'all'} to ${to || 'today'}`;
  return `${KIND_LABEL[kind]} · ${range}${extra ? ` · ${extra}` : ''}`;
}

// Fire-and-forget snapshot save. Never blocks or surfaces errors to the user.
function saveRun(
  kind: ReportKind,
  title: string,
  params: Record<string, unknown>,
  snapshot: unknown,
): Promise<void> {
  return api.post('/saved-reports', { kind, title, params, snapshot })
    .then(() => undefined)
    .catch(() => undefined);
}

function SavedRunsList({ kind, reloadKey, onLoad }: {
  kind: ReportKind;
  reloadKey: number;
  onLoad: (full: SavedReportFull) => void;
}) {
  const [items, setItems]     = useState<SavedReportMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId]   = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.get<{ data: SavedReportMeta[] }>(`/saved-reports?kind=${kind}`);
      setItems(r.data ?? []);
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [kind, reloadKey]);

  const open = async (id: string) => {
    setBusyId(id);
    try {
      const r = await api.get<{ data: SavedReportFull }>(`/saved-reports/${id}`);
      if (r.data) onLoad(r.data);
    } catch { /* ignore */ } finally { setBusyId(null); }
  };

  const del = async (id: string) => {
    if (!confirm('Delete this saved report?')) return;
    try {
      await api.delete(`/saved-reports/${id}`);
      setItems(prev => prev.filter(x => x.id !== id));
    } catch { /* ignore */ }
  };

  if (loading) {
    return (
      <div className="space-y-2 print:hidden">
        {[1, 2].map(i => <div key={i} className="h-12 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />)}
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <p className="text-xs text-neutral-400 dark:text-neutral-500 print:hidden">
        No saved reports yet. Each report you run is saved here automatically.
      </p>
    );
  }

  return (
    <div className="space-y-2 print:hidden">
      {items.map(it => {
        const from = (it.params?.from as string) || '';
        const to   = (it.params?.to as string) || '';
        return (
          <div
            key={it.id}
            onClick={() => open(it.id)}
            className="group flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:border-primary-300 dark:hover:border-primary-700 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 cursor-pointer transition-colors"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                {it.title}
              </p>
              <p className="text-xs text-neutral-400 dark:text-neutral-500">
                {(from || to) && <span>{from || '…'} – {to || 'today'} · </span>}
                Saved {fmtTs(it.created_at)}
                {busyId === it.id && <span className="ml-2 text-primary-500">Loading…</span>}
              </p>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); del(it.id); }}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-danger-600 dark:hover:text-danger-400 hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors shrink-0"
              title="Delete saved report"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function SavedRunsSection(props: { kind: ReportKind; reloadKey: number; onLoad: (full: SavedReportFull) => void }) {
  return (
    <div className="mt-8 pt-6 border-t border-neutral-100 dark:border-neutral-800 print:hidden">
      <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-3">
        Saved Reports
      </h3>
      <SavedRunsList {...props} />
    </div>
  );
}

// ─── Printable Grant Report ───────────────────────────────────────────────────

function PrintReport({ data }: { data: ReportData }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setExpanded((p) => ({ ...p, [id]: !p[id] }));

  const logoSrc    = data.org.logo_base64 || data.org.logo_url || null;
  const totalHours = fmt(data.summary.total_hours ?? 0);
  const rangeFrom  = fmtDate(data.date_range.from);
  const rangeTo    = fmtDate(data.date_range.to);

  return (
    <div id="grant-report-print" className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-700 overflow-hidden print:border-0 print:shadow-none print:rounded-none">

      {/* Report header */}
      <div className="px-10 pt-10 pb-8 border-b border-neutral-200 dark:border-neutral-700 print:border-neutral-300">
        <div className="flex items-start justify-between gap-6">
          <div className="flex items-center gap-4">
            {logoSrc && (
              <img src={logoSrc} alt="Logo" className="w-14 h-14 object-contain rounded-lg flex-shrink-0" />
            )}
            <div>
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 print:text-black">
                {data.org.org_name || 'Organization'}
              </h1>
              <p className="text-sm text-neutral-500 print:text-neutral-600 mt-0.5">Volunteer Hours Report</p>
              {data.org.tax_id && (
                <p className="text-xs text-neutral-400 print:text-neutral-500 mt-0.5">EIN / Tax ID: {data.org.tax_id}</p>
              )}
            </div>
          </div>
          <div className="text-right text-sm text-neutral-500 print:text-neutral-600 flex-shrink-0">
            <p className="font-semibold text-neutral-900 dark:text-neutral-100 print:text-black">Reporting Period</p>
            <p>{rangeFrom} – {rangeTo}</p>
            <p className="text-xs mt-2">Generated {fmtTs(data.generated_at)}</p>
          </div>
        </div>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-3 divide-x divide-neutral-200 dark:divide-neutral-700 print:divide-neutral-300">
        {[
          { label: 'Total Confirmed Hours', value: totalHours,                          sub: 'hours contributed' },
          { label: 'Unique Volunteers',     value: data.summary.unique_volunteers ?? '0', sub: 'individual contributors' },
          { label: 'Service Sessions',      value: data.summary.total_sessions ?? '0',   sub: 'logged sessions' },
        ].map((s) => (
          <div key={s.label} className="px-8 py-6 text-center">
            <p className="text-3xl font-bold text-neutral-900 dark:text-neutral-100 print:text-black">{s.value}</p>
            <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 print:text-neutral-800 mt-1">{s.label}</p>
            <p className="text-xs text-neutral-400 print:text-neutral-500">{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Hours by category */}
      {data.by_category.length > 0 && (
        <div className="px-10 py-8 border-t border-neutral-200 dark:border-neutral-700 print:border-neutral-300">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100 print:text-black mb-4">
            Hours by Program / Category
          </h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-700 print:border-neutral-300">
                <th className="pb-2 text-left text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Program</th>
                <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Hours</th>
                <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Volunteers</th>
                <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Share</th>
              </tr>
            </thead>
            <tbody>
              {data.by_category.map((cat) => {
                const pct = data.summary.total_hours
                  ? ((Number(cat.total_hours) / Number(data.summary.total_hours)) * 100).toFixed(1)
                  : '0';
                return (
                  <tr key={cat.category} className="border-b border-neutral-50 dark:border-neutral-800 print:border-neutral-200">
                    <td className="py-3 font-medium text-neutral-900 dark:text-neutral-100 print:text-black capitalize">{cat.category}</td>
                    <td className="py-3 text-right font-bold text-neutral-900 dark:text-neutral-100 print:text-black">{fmt(cat.total_hours)}h</td>
                    <td className="py-3 text-right text-neutral-600 dark:text-neutral-300 print:text-neutral-700">{cat.volunteers}</td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-20 h-1.5 bg-neutral-100 dark:bg-neutral-700 print:bg-neutral-200 rounded-full overflow-hidden">
                          <div className="h-full bg-primary-500 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs text-neutral-500 print:text-neutral-600 w-10 text-right">{pct}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-neutral-300 dark:border-neutral-600 print:border-neutral-400">
                <td className="pt-3 font-bold text-neutral-900 dark:text-neutral-100 print:text-black">Total</td>
                <td className="pt-3 text-right font-bold text-neutral-900 dark:text-neutral-100 print:text-black">{totalHours}h</td>
                <td className="pt-3 text-right font-bold text-neutral-600 dark:text-neutral-300 print:text-neutral-700">{data.summary.unique_volunteers}</td>
                <td className="pt-3 text-right text-xs text-neutral-400">100%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Hours by program */}
      {data.by_program && data.by_program.length > 0 && (
        <div className="px-10 py-8 border-t border-neutral-200 dark:border-neutral-700 print:border-neutral-300">
          <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100 print:text-black mb-4">
            Hours by Program
          </h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-700 print:border-neutral-300">
                <th className="pb-2 text-left text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Program</th>
                <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Hours</th>
                <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Volunteers</th>
                <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Sessions</th>
                <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Share</th>
              </tr>
            </thead>
            <tbody>
              {data.by_program.map((prog) => {
                const pct = data.summary.total_hours
                  ? ((Number(prog.total_hours) / Number(data.summary.total_hours)) * 100).toFixed(1)
                  : '0';
                return (
                  <tr key={prog.program_id} className="border-b border-neutral-50 dark:border-neutral-800 print:border-neutral-200">
                    <td className="py-3 font-medium text-neutral-900 dark:text-neutral-100 print:text-black">{prog.program_name}</td>
                    <td className="py-3 text-right font-bold text-neutral-900 dark:text-neutral-100 print:text-black">{fmt(prog.total_hours)}h</td>
                    <td className="py-3 text-right text-neutral-600 dark:text-neutral-300 print:text-neutral-700">{prog.volunteers}</td>
                    <td className="py-3 text-right text-neutral-600 dark:text-neutral-300 print:text-neutral-700">{prog.sessions}</td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-20 h-1.5 bg-neutral-100 dark:bg-neutral-700 print:bg-neutral-200 rounded-full overflow-hidden">
                          <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs text-neutral-500 print:text-neutral-600 w-10 text-right">{pct}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-neutral-300 dark:border-neutral-600 print:border-neutral-400">
                <td className="pt-3 font-bold text-neutral-900 dark:text-neutral-100 print:text-black">Total</td>
                <td className="pt-3 text-right font-bold text-neutral-900 dark:text-neutral-100 print:text-black">{totalHours}h</td>
                <td className="pt-3 text-right font-bold text-neutral-600 dark:text-neutral-300 print:text-neutral-700">{data.summary.unique_volunteers}</td>
                <td className="pt-3 text-right font-bold text-neutral-600 dark:text-neutral-300 print:text-neutral-700">{data.summary.total_sessions}</td>
                <td className="pt-3 text-right text-xs text-neutral-400">100%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Volunteer detail */}
      <div className="px-10 py-8 border-t border-neutral-200 dark:border-neutral-700 print:border-neutral-300">
        <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100 print:text-black mb-4">
          Volunteer Contribution Detail
        </h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-200 dark:border-neutral-700 print:border-neutral-300">
              <th className="pb-2 text-left text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Volunteer</th>
              <th className="pb-2 text-left text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500 hidden print:table-cell">Email</th>
              <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Total Hours</th>
              <th className="pb-2 text-right text-xs font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-500">Sessions</th>
              <th className="pb-2 print:hidden" />
            </tr>
          </thead>
          <tbody>
            {data.by_volunteer.map((vol) => (
              <>
                <tr
                  key={vol.id}
                  className="border-b border-neutral-50 dark:border-neutral-800 print:border-neutral-200 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800/40 print:cursor-default print:hover:bg-transparent"
                  onClick={() => toggle(vol.id)}
                >
                  <td className="py-3">
                    <div className="flex items-center gap-3">
                      {vol.avatar ? (
                        <img src={vol.avatar} alt={vol.name} className="w-7 h-7 rounded-full object-cover flex-shrink-0 print:hidden" />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center flex-shrink-0 print:hidden">
                          <span className="text-[10px] font-bold text-primary-700 dark:text-primary-400">
                            {vol.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                          </span>
                        </div>
                      )}
                      <span className="font-medium text-neutral-900 dark:text-neutral-100 print:text-black">{vol.name}</span>
                    </div>
                  </td>
                  <td className="py-3 text-neutral-500 print:text-neutral-600 hidden print:table-cell text-xs">{vol.email}</td>
                  <td className="py-3 text-right font-bold text-neutral-900 dark:text-neutral-100 print:text-black">{fmt(vol.total_hours)}h</td>
                  <td className="py-3 text-right text-neutral-500 dark:text-neutral-400 print:text-neutral-600">{vol.events_attended}</td>
                  <td className="py-3 print:hidden">
                    <div className="flex justify-end text-neutral-400">
                      {expanded[vol.id] ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </td>
                </tr>
                {expanded[vol.id] && (
                  <tr key={`${vol.id}-sessions`} className="print:hidden">
                    <td colSpan={5} className="pb-3 px-0">
                      <div className="ml-10 bg-neutral-50 dark:bg-neutral-800/50 rounded-lg overflow-hidden">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-neutral-200 dark:border-neutral-700">
                              <th className="px-4 py-2 text-left font-semibold text-neutral-500">Event</th>
                              <th className="px-4 py-2 text-left font-semibold text-neutral-500">Category</th>
                              <th className="px-4 py-2 text-left font-semibold text-neutral-500">Date</th>
                              <th className="px-4 py-2 text-right font-semibold text-neutral-500">Hours</th>
                            </tr>
                          </thead>
                          <tbody>
                            {vol.sessions?.map((s, i) => (
                              <tr key={i} className="border-b border-neutral-100 dark:border-neutral-700/50">
                                <td className="px-4 py-2 text-neutral-700 dark:text-neutral-300">{s.event ?? '—'}</td>
                                <td className="px-4 py-2 text-neutral-500 capitalize">{s.category ?? 'Uncategorized'}</td>
                                <td className="px-4 py-2 text-neutral-500">{s.date?.slice(0, 10)}</td>
                                <td className="px-4 py-2 text-right font-semibold text-neutral-700 dark:text-neutral-300">{Number(s.hours).toFixed(1)}h</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </td>
                  </tr>
                )}
              </>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <div className="px-10 py-6 border-t border-neutral-200 dark:border-neutral-700 print:border-neutral-300 bg-neutral-50 dark:bg-neutral-800/30 print:bg-white">
        <p className="text-xs text-neutral-400 print:text-neutral-500 text-center">
          This report certifies volunteer service hours recorded in VolunteerFlow.
          {data.org.org_name && ` All hours were contributed to ${data.org.org_name}.`}
          {data.org.address && ` Address: ${data.org.address}.`}
          {data.org.tax_id && ` EIN: ${data.org.tax_id}.`}
        </p>
      </div>
    </div>
  );
}

// ─── Custom Report Builder ────────────────────────────────────────────────────

function CustomBuilderPanel() {
  const [type, setType]               = useState<ReportType>('session');
  const [enabled, setEnabled]         = useState<Set<string>>(new Set(DEFAULT_FIELDS.session));
  const [from, setFrom]               = useState(THIS_YEAR_START);
  const [to, setTo]                   = useState(TODAY);
  const [statusFilter, setStatus]     = useState('');
  const [categoryFilter, setCategory] = useState('');
  const [minHours, setMinHours]       = useState('');
  const [loading, setLoading]         = useState(false);
  const [result, setResult]           = useState<CustomResult | null>(null);
  const [error, setError]             = useState('');
  const [sortKey, setSortKey]         = useState('');
  const [sortDir, setSortDir]         = useState<'asc' | 'desc'>('asc');
  const [savedKey, setSavedKey]       = useState(0);
  const [restore, setRestore]         = useState<{ snapshot: CustomResult; fields: string[] } | null>(null);

  // Reset fields + sort when type changes
  useEffect(() => {
    setEnabled(new Set(DEFAULT_FIELDS[type]));
    setSortKey('');
    setResult(null);
    setError('');
  }, [type]);

  // Apply a restored snapshot. Declared AFTER the type-reset effect so it wins
  // when a restore changes the type (reset clears result/fields first, then this
  // re-applies them).
  useEffect(() => {
    if (!restore) return;
    setEnabled(new Set(restore.fields.length ? restore.fields : DEFAULT_FIELDS[type]));
    setResult(restore.snapshot);
    setSortKey('');
    setError('');
    setRestore(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restore]);

  const toggleField = (key: string) =>
    setEnabled(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  const run = async () => {
    setLoading(true); setError(''); setResult(null);
    try {
      const params = new URLSearchParams({ type });
      if (from) params.set('from', from);
      if (to)   params.set('to', to);
      if (statusFilter) params.set('status', statusFilter);
      if (categoryFilter) params.set('category', categoryFilter);
      if (minHours && type === 'volunteer') params.set('min_hours', minHours);
      const data = await api.get<CustomResult>(`/reports/custom?${params.toString()}`);
      setResult(data);
      setSortKey('');
      // Auto-save this run as a frozen snapshot.
      const fields = [...enabled];
      saveRun(
        'custom',
        autoTitle('custom', from, to, type),
        { type, from, to, status: statusFilter, category: categoryFilter, min_hours: minHours, fields },
        data,
      ).finally(() => setSavedKey(k => k + 1));
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to run report');
    } finally {
      setLoading(false);
    }
  };

  const loadSaved = (full: SavedReportFull) => {
    const p = (full.params ?? {}) as Record<string, string | string[] | undefined>;
    const t = (p.type as ReportType) || 'session';
    setType(t);
    setFrom((p.from as string) || '');
    setTo((p.to as string) || '');
    setStatus((p.status as string) || '');
    setCategory((p.category as string) || '');
    setMinHours((p.min_hours as string) || '');
    setRestore({ snapshot: full.snapshot as CustomResult, fields: (p.fields as string[]) || [] });
  };

  const activeDefs = FIELD_DEFS[type].filter(f => enabled.has(f.key));

  const sortedRows = useMemo(() => {
    if (!result?.rows.length || !sortKey) return result?.rows ?? [];
    return [...result.rows].sort((a, b) => {
      const av = a[sortKey] ?? '';
      const bv = b[sortKey] ?? '';
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [result, sortKey, sortDir]);

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const exportCsv = () => {
    if (!result) return;
    const header = activeDefs.map(f => `"${f.label}"`).join(',');
    const csvRows = sortedRows.map(row =>
      activeDefs.map(f => {
        const v = row[f.key];
        const display = f.fmt ? f.fmt(v) : (v ?? '');
        return `"${String(display).replace(/"/g, '""')}"`;
      }).join(',')
    );
    const csv = [header, ...csvRows].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `report-${type}-${from || 'all'}-to-${to || 'all'}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6">

      {/* ── Builder card ── */}
      <Card className="p-6 space-y-6">

        {/* Report type */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-3">Report Type</p>
          <div className="flex flex-wrap gap-2 mb-2">
            {(['session', 'volunteer', 'event', 'category'] as ReportType[]).map(t => {
              const labels: Record<ReportType, string> = {
                session:   'Session Log',
                volunteer: 'Volunteer Summary',
                event:     'Event Summary',
                category:  'Category Summary',
              };
              return (
                <button
                  key={t}
                  onClick={() => setType(t)}
                  className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
                    type === t
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-600'
                  }`}
                >
                  {labels[t]}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">{TYPE_DESC[type]}</p>
        </div>

        {/* Field picker */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-3">Columns to Include</p>
          <div className="flex flex-wrap gap-2">
            {FIELD_DEFS[type].map(f => {
              const on = enabled.has(f.key);
              return (
                <label
                  key={f.key}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                    on
                      ? 'border-primary-300 dark:border-primary-700 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-600'
                  }`}
                >
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => toggleField(f.key)} />
                  <span className={`w-3.5 h-3.5 rounded border flex-shrink-0 flex items-center justify-center transition-colors ${on ? 'bg-primary-500 border-primary-500' : 'border-neutral-300 dark:border-neutral-600'}`}>
                    {on && (
                      <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 fill-none stroke-white stroke-[1.8]">
                        <path d="M1.5 5l2.5 2.5 5-5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </span>
                  {f.label}
                </label>
              );
            })}
          </div>
        </div>

        {/* Filters */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Filter className="w-3.5 h-3.5 text-neutral-400" />
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Filters</p>
          </div>
          <div className="space-y-3">
            {/* Date range + presets */}
            <div className="flex items-end gap-3 flex-wrap">
              <div>
                <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">From</label>
                <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">To</label>
                <input type="date" value={to} onChange={e => setTo(e.target.value)} className={inputCls} />
              </div>
              <div className="flex flex-wrap gap-1.5 pb-0.5">
                {QUICK_RANGES.map(r => (
                  <button key={r.label} onClick={() => { setFrom(r.from); setTo(r.to); }} className={presetBtn}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Conditional filters */}
            <div className="flex flex-wrap gap-3">
              {type === 'session' && (
                <div>
                  <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Status</label>
                  <select value={statusFilter} onChange={e => setStatus(e.target.value)} className={inputCls}>
                    <option value="">All statuses</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="pending">Pending</option>
                    <option value="flagged">Flagged</option>
                  </select>
                </div>
              )}
              {type !== 'category' && (
                <div>
                  <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Category contains</label>
                  <input
                    type="text" value={categoryFilter} onChange={e => setCategory(e.target.value)}
                    placeholder="Any" className={`${inputCls} w-40`}
                  />
                </div>
              )}
              {type === 'volunteer' && (
                <div>
                  <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">Min hours</label>
                  <input
                    type="number" min={0} step={0.5} value={minHours}
                    onChange={e => setMinHours(e.target.value)}
                    placeholder="0" className={`${inputCls} w-24`}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Run */}
        <div className="flex items-center gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
          <Button onClick={run} disabled={loading || enabled.size === 0} className="flex items-center gap-2 text-sm">
            <BarChart2 className="w-4 h-4" />
            {loading ? 'Running…' : 'Run Report'}
          </Button>
          {enabled.size === 0 && (
            <p className="text-xs text-neutral-400">Select at least one column.</p>
          )}
          {result && !loading && (
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              {result.meta.count.toLocaleString()} row{result.meta.count !== 1 ? 's' : ''}
              {' · '}generated {new Date(result.meta.generated_at).toLocaleTimeString()}
            </span>
          )}
        </div>
      </Card>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-3 px-4 py-3 bg-danger-50 dark:bg-danger-900/20 text-danger-700 dark:text-danger-400 rounded-xl border border-danger-200 dark:border-danger-800 text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-10 rounded-lg bg-neutral-100 dark:bg-neutral-800 animate-pulse" style={{ opacity: 1 - i * 0.12 }} />
          ))}
        </div>
      )}

      {/* Results table */}
      {!loading && result && result.rows.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-neutral-100 dark:border-neutral-800 print:hidden">
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              {result.meta.count.toLocaleString()} result{result.meta.count !== 1 ? 's' : ''}
              {result.meta.date_range.from && (
                <span className="font-normal text-neutral-500 dark:text-neutral-400">
                  {' · '}{result.meta.date_range.from} to {result.meta.date_range.to || 'today'}
                </span>
              )}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={exportCsv} className="flex items-center gap-1.5 text-xs py-1.5 px-3">
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
              <Button onClick={() => window.print()} className="flex items-center gap-1.5 text-xs py-1.5 px-3">
                <Printer className="w-3.5 h-3.5" /> Print
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-800/50">
                <tr>
                  {activeDefs.map(f => (
                    <th
                      key={f.key}
                      onClick={() => handleSort(f.key)}
                      className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-neutral-400 dark:text-neutral-500 cursor-pointer hover:text-neutral-600 dark:hover:text-neutral-300 select-none whitespace-nowrap"
                    >
                      <span className="flex items-center gap-1">
                        {f.label}
                        {sortKey === f.key
                          ? sortDir === 'asc'
                            ? <ChevronUp className="w-3 h-3 text-primary-500" />
                            : <ChevronDown className="w-3 h-3 text-primary-500" />
                          : <ChevronDown className="w-3 h-3 opacity-20" />
                        }
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50 dark:divide-neutral-800/50">
                {sortedRows.map((row, i) => (
                  <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30 transition-colors">
                    {activeDefs.map(f => {
                      const v = row[f.key];
                      const display = f.fmt ? f.fmt(v) : (v != null ? String(v) : '');
                      return (
                        <td key={f.key} className="px-4 py-2.5 text-neutral-700 dark:text-neutral-300 whitespace-nowrap max-w-xs truncate">
                          {display || <span className="text-neutral-300 dark:text-neutral-600">—</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Empty result */}
      {!loading && result && result.rows.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <BarChart2 className="w-10 h-10 text-neutral-300 dark:text-neutral-600 mb-3" />
          <p className="text-sm font-semibold text-neutral-600 dark:text-neutral-400">No data for these filters</p>
          <p className="text-xs text-neutral-400 dark:text-neutral-500 mt-1">Try a wider date range or fewer filters.</p>
        </div>
      )}

      <SavedRunsSection kind="custom" reloadKey={savedKey} onLoad={loadSaved} />
    </div>
  );
}

// ─── Impact Report ────────────────────────────────────────────────────────────

function ImpactReportPrint({ data, from, to, funder }: {
  data: ReportData; from: string; to: string; funder: string;
}) {
  const totalHours  = Math.round(Number(data.summary.total_hours) * 10) / 10;
  const uniqueVols  = Number(data.summary.unique_volunteers);
  const totalSess   = Number(data.summary.total_sessions);
  const programs    = data.by_category.length;
  const avgHours    = uniqueVols > 0 ? (totalHours / uniqueVols).toFixed(1) : '0';
  const topVols     = data.by_volunteer.slice(0, 10);
  const catTotal    = data.by_category.reduce((s, c) => s + Number(c.total_hours), 0);
  const uniqueEvts  = new Set(
    data.by_volunteer.flatMap(v => (v.sessions ?? []).map(s => s.event).filter(Boolean))
  ).size;

  const fmtPeriod = (d: string) =>
    d ? new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';

  const accent  = '#2563eb';
  const divider = '1px solid #e5e7eb';

  const StatBlock = ({ value, label, sub }: { value: string | number; label: string; sub?: string }) => (
    <div style={{ textAlign: 'center', padding: '20px 16px', border: '1px solid #e5e7eb', borderRadius: 12, flex: 1 }}>
      <div style={{ fontSize: 38, fontWeight: 800, color: accent, lineHeight: 1 }}>
        {typeof value === 'number' ? value.toLocaleString() : value}
      </div>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginTop: 6 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>{sub}</div>}
    </div>
  );

  return (
    <div id="impact-report-print" style={{ fontFamily: 'Georgia, serif', maxWidth: 760, margin: '0 auto', padding: '40px 40px 48px', color: '#111827', lineHeight: 1.6, background: '#ffffff', border: '1px solid #e5e7eb', borderRadius: 16 }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 32, paddingBottom: 24, borderBottom: `3px solid ${accent}` }}>
        <div style={{ flex: 1 }}>
          {(data.org.logo_base64 || data.org.logo_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={data.org.logo_base64 || data.org.logo_url}
              alt={data.org.org_name}
              style={{ maxHeight: 56, maxWidth: 180, objectFit: 'contain', marginBottom: 12, display: 'block' }}
            />
          )}
          <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0, color: '#111827' }}>{data.org.org_name}</h1>
          {data.org.address && <p style={{ fontSize: 12, color: '#6b7280', margin: '4px 0 0' }}>{data.org.address}</p>}
          {data.org.tax_id && <p style={{ fontSize: 12, color: '#6b7280', margin: '2px 0 0' }}>Tax ID: {data.org.tax_id}</p>}
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0, paddingLeft: 24 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: accent, textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>
            Community Impact Report
          </div>
          <div style={{ fontSize: 13, color: '#6b7280', marginTop: 6 }}>
            {fmtPeriod(from)} — {fmtPeriod(to)}
          </div>
          {funder && (
            <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>
              Prepared for: <strong>{funder}</strong>
            </div>
          )}
          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>
            Generated {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </div>
        </div>
      </div>

      {/* At a Glance */}
      <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.1em', color: accent, marginBottom: 14, marginTop: 0 }}>
        At a Glance
      </h2>
      <div style={{ display: 'flex', gap: 14, marginBottom: 36 }}>
        <StatBlock value={totalHours.toLocaleString()} label="Volunteer Hours" sub="confirmed hours served" />
        <StatBlock value={uniqueVols} label="Active Volunteers" sub={`avg ${avgHours} hrs each`} />
        <StatBlock value={uniqueEvts || totalSess} label={uniqueEvts ? 'Events Supported' : 'Sessions Logged'} sub={uniqueEvts ? 'unique events' : 'check-ins'} />
        <StatBlock value={programs} label="Programs Served" sub="service areas" />
      </div>

      {/* Impact by Program */}
      {data.by_category.length > 0 && (
        <div style={{ marginBottom: 36 }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.1em', color: accent, marginBottom: 12, marginTop: 0 }}>
            Impact by Program
          </h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: `2px solid ${accent}` }}>
                <th style={{ textAlign: 'left', padding: '8px 0', fontWeight: 700, color: '#374151', width: '38%' }}>Program Area</th>
                <th style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 700, color: '#374151', width: '12%' }}>Hours</th>
                <th style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 700, color: '#374151', width: '14%' }}>Volunteers</th>
                <th style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 700, color: '#374151', width: '10%' }}>Share</th>
                <th style={{ padding: '8px 0 8px 10px', width: '26%' }}></th>
              </tr>
            </thead>
            <tbody>
              {data.by_category.map((c, i) => {
                const pct = catTotal > 0 ? Math.round((Number(c.total_hours) / catTotal) * 100) : 0;
                return (
                  <tr key={i} style={{ borderBottom: divider }}>
                    <td style={{ padding: '9px 0', fontWeight: i === 0 ? 600 : 400 }}>{c.category}</td>
                    <td style={{ textAlign: 'right', padding: '9px 10px', fontVariantNumeric: 'tabular-nums' }}>{Number(c.total_hours).toLocaleString()}</td>
                    <td style={{ textAlign: 'right', padding: '9px 10px' }}>{c.volunteers}</td>
                    <td style={{ textAlign: 'right', padding: '9px 10px', color: '#6b7280' }}>{pct}%</td>
                    <td style={{ padding: '9px 0 9px 10px' }}>
                      <div style={{ background: '#dbeafe', borderRadius: 4, height: 10, overflow: 'hidden' }}>
                        <div style={{ background: accent, width: `${pct}%`, height: '100%', borderRadius: 4 }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
              <tr style={{ borderTop: `2px solid ${accent}` }}>
                <td style={{ padding: '8px 0', fontWeight: 700 }}>Total</td>
                <td style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 700 }}>{totalHours.toLocaleString()}</td>
                <td style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 700 }}>{uniqueVols}</td>
                <td colSpan={2}></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Top Volunteer Contributions */}
      {topVols.length > 0 && (
        <div style={{ marginBottom: 48 }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase' as const, letterSpacing: '0.1em', color: accent, marginBottom: 12, marginTop: 0 }}>
            Top Volunteer Contributions
          </h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: `2px solid ${accent}` }}>
                <th style={{ textAlign: 'left', padding: '8px 0', fontWeight: 700, color: '#374151', width: '6%' }}>#</th>
                <th style={{ textAlign: 'left', padding: '8px 0', fontWeight: 700, color: '#374151' }}>Volunteer</th>
                <th style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 700, color: '#374151', width: '14%' }}>Hours</th>
                <th style={{ textAlign: 'right', padding: '8px 10px', fontWeight: 700, color: '#374151', width: '14%' }}>Sessions</th>
                <th style={{ textAlign: 'right', padding: '8px 0', fontWeight: 700, color: '#374151', width: '14%' }}>Events</th>
              </tr>
            </thead>
            <tbody>
              {topVols.map((v, i) => (
                <tr key={v.id} style={{ borderBottom: divider, background: i === 0 ? '#eff6ff' : 'transparent' }}>
                  <td style={{ padding: '8px 0', color: i < 3 ? accent : '#9ca3af', fontWeight: i < 3 ? 700 : 400 }}>{i + 1}</td>
                  <td style={{ padding: '8px 0', fontWeight: i < 3 ? 600 : 400 }}>{v.name}</td>
                  <td style={{ textAlign: 'right', padding: '8px 10px', fontWeight: i < 3 ? 600 : 400, fontVariantNumeric: 'tabular-nums' }}>
                    {Number(v.total_hours).toLocaleString()}
                  </td>
                  <td style={{ textAlign: 'right', padding: '8px 10px', color: '#6b7280' }}>{(v.sessions ?? []).length}</td>
                  <td style={{ textAlign: 'right', padding: '8px 0', color: '#6b7280' }}>{v.events_attended}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Certification & Signature */}
      <div style={{ paddingTop: 24, borderTop: divider }}>
        <p style={{ fontSize: 12, color: '#6b7280', marginBottom: 32, fontStyle: 'italic' }}>
          We hereby certify that the above volunteer service data is accurate and complete to the best of our knowledge, as recorded in our volunteer management system.
        </p>
        <div style={{ display: 'flex', gap: 40 }}>
          {['Authorized Signature', 'Title / Position', 'Date'].map(label => (
            <div key={label} style={{ flex: 1 }}>
              <div style={{ borderBottom: '1px solid #374151', minHeight: 32, marginBottom: 5 }}></div>
              <div style={{ fontSize: 11, color: '#6b7280' }}>{label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ImpactReportPanel() {
  const [from, setFrom]     = useState(THIS_YEAR_START);
  const [to, setTo]         = useState(TODAY);
  const [funder, setFunder] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData]     = useState<ReportData | null>(null);
  const [error, setError]   = useState('');
  const [savedKey, setSavedKey] = useState(0);

  const generate = async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to)   params.set('to', to);
      const d = await api.get<ReportData>(`/hours/report?${params.toString()}`);
      setData(d);
      saveRun('impact', autoTitle('impact', from, to, funder || undefined), { from, to, funder }, d)
        .finally(() => setSavedKey(k => k + 1));
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  };

  const loadSaved = (full: SavedReportFull) => {
    const p = (full.params ?? {}) as Record<string, string | undefined>;
    setFrom(p.from || ''); setTo(p.to || ''); setFunder(p.funder || '');
    setData(full.snapshot as ReportData);
    setError('');
  };

  return (
    <>
      <Card className="p-5 mb-6 print:hidden">
        <div className="flex items-end gap-4 flex-wrap">
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">From date</label>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">To date</label>
            <input type="date" value={to} onChange={e => setTo(e.target.value)} className={inputCls} />
          </div>
          <div className="flex items-center gap-2">
            {QUICK_RANGES.map(r => (
              <button key={r.label} onClick={() => { setFrom(r.from); setTo(r.to); }} className={presetBtn}>{r.label}</button>
            ))}
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">Prepared for (optional)</label>
            <input
              type="text" value={funder} onChange={e => setFunder(e.target.value)}
              placeholder="e.g. Smith Family Foundation"
              className={inputCls}
              style={{ minWidth: 220 }}
            />
          </div>
          <Button onClick={generate} disabled={loading} className="flex items-center gap-2 text-sm">
            <FileText className="w-4 h-4" />{loading ? 'Generating…' : 'Generate Report'}
          </Button>
          {data && (
            <Button onClick={() => window.print()} className="flex items-center gap-2 text-sm">
              <Printer className="w-4 h-4" /> Print / Save PDF
            </Button>
          )}
        </div>
      </Card>

      {error && (
        <div className="flex items-center gap-3 px-4 py-3 mb-6 bg-danger-50 dark:bg-danger-900/20 text-danger-700 dark:text-danger-400 rounded-xl border border-danger-200 dark:border-danger-800 text-sm print:hidden">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}

      {loading && (
        <div className="space-y-4 print:hidden">
          <div className="h-28 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
          <div className="h-52 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
          <div className="h-40 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
        </div>
      )}

      {!loading && !data && !error && (
        <div className="flex flex-col items-center justify-center py-24 text-center print:hidden">
          <div className="w-16 h-16 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center mb-4">
            <TrendingUp className="w-8 h-8 text-primary-500" />
          </div>
          <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">Generate your impact report</p>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm">
            Select a date range and optionally enter a funder name. Your impact report will include program breakdowns, volunteer engagement stats, and a printable signature block.
          </p>
        </div>
      )}

      {!loading && data && <ImpactReportPrint data={data} from={from} to={to} funder={funder} />}

      <SavedRunsSection kind="impact" reloadKey={savedKey} onLoad={loadSaved} />
    </>
  );
}

// ─── Program Breakdown Report ─────────────────────────────────────────────────

function ProgramBreakdownPrint({ data, from, to }: { data: ReportData; from: string; to: string }) {
  const totalHours = Number(data.summary.total_hours);
  const accent     = '#2563eb';
  const fmtP = (d: string) =>
    d ? new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';

  // Derive per-program volunteer contributions from session data
  const progContribs = new Map<string, { name: string; hours: number; sessions: number }[]>();
  for (const vol of data.by_volunteer) {
    const perProg = new Map<string, { hours: number; count: number }>();
    for (const s of (vol.sessions ?? [])) {
      const cat = s.category || 'Uncategorized';
      const cur = perProg.get(cat) ?? { hours: 0, count: 0 };
      perProg.set(cat, { hours: cur.hours + Number(s.hours), count: cur.count + 1 });
    }
    for (const [cat, stats] of Array.from(perProg)) {
      const list = progContribs.get(cat) ?? [];
      list.push({ name: vol.name, hours: stats.hours, sessions: stats.count });
      progContribs.set(cat, list);
    }
  }
  for (const list of Array.from(progContribs.values())) list.sort((a, b) => b.hours - a.hours);

  return (
    <div id="program-breakdown-print" style={{ fontFamily: 'Georgia, serif', maxWidth: 760, margin: '0 auto', padding: '40px 40px 48px', color: '#111827', lineHeight: 1.6 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 32, paddingBottom: 24, borderBottom: `3px solid ${accent}` }}>
        <div style={{ flex: 1 }}>
          {(data.org.logo_base64 || data.org.logo_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.org.logo_base64 || data.org.logo_url} alt={data.org.org_name}
              style={{ maxHeight: 52, maxWidth: 160, objectFit: 'contain', marginBottom: 10, display: 'block' }} />
          )}
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0 }}>{data.org.org_name}</h1>
          {data.org.address && <p style={{ fontSize: 12, color: '#6b7280', margin: '3px 0 0' }}>{data.org.address}</p>}
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0, paddingLeft: 24 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: accent, textTransform: 'uppercase' as const, letterSpacing: '0.05em' }}>
            Program Service Breakdown
          </div>
          <div style={{ fontSize: 13, color: '#6b7280', marginTop: 6 }}>{fmtP(from)} — {fmtP(to)}</div>
          <div style={{ fontSize: 12, color: '#6b7280', marginTop: 3 }}>
            {data.by_category.length} programs · {Number(data.summary.unique_volunteers)} volunteers · {totalHours.toLocaleString()} total hours
          </div>
        </div>
      </div>

      {/* Program sections */}
      {data.by_category.map((cat, i) => {
        const pct         = totalHours > 0 ? Math.round((Number(cat.total_hours) / totalHours) * 100) : 0;
        const contributors = progContribs.get(cat.category) ?? [];
        const sessTotal   = contributors.reduce((s, c) => s + c.sessions, 0);

        return (
          <div key={i} style={{ marginBottom: 40, pageBreakInside: 'avoid' as const }}>
            {/* Program header row */}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, borderBottom: `2px solid ${accent}`, paddingBottom: 8, marginBottom: 14 }}>
              <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{cat.category}</h2>
              <span style={{ fontSize: 12, color: '#6b7280' }}>{pct}% of total hours</span>
            </div>

            {/* Stats + bar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 32, marginBottom: 14 }}>
              <div style={{ display: 'flex', gap: 24 }}>
                {[
                  { v: Number(cat.total_hours).toLocaleString(), l: 'Hours' },
                  { v: cat.volunteers,                            l: 'Volunteers' },
                  { v: sessTotal,                                 l: 'Sessions' },
                ].map(({ v, l }) => (
                  <div key={l}>
                    <div style={{ fontSize: 26, fontWeight: 800, color: accent, lineHeight: 1 }}>{v}</div>
                    <div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase' as const, letterSpacing: '0.06em', marginTop: 3 }}>{l}</div>
                  </div>
                ))}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ background: '#dbeafe', borderRadius: 6, height: 14, overflow: 'hidden' }}>
                  <div style={{ background: accent, width: `${pct}%`, height: '100%', borderRadius: 6 }} />
                </div>
              </div>
            </div>

            {/* Top contributors */}
            {contributors.slice(0, 6).length > 0 && (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e5e7eb' }}>
                    {['#', 'Volunteer', 'Hours', 'Sessions'].map((h, j) => (
                      <th key={h} style={{ textAlign: j > 1 ? 'right' : 'left', padding: '5px 8px 5px 0', color: '#9ca3af', fontWeight: 600, width: j === 0 ? '5%' : j === 2 || j === 3 ? '14%' : undefined }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {contributors.slice(0, 6).map((c, j) => (
                    <tr key={j} style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '6px 8px 6px 0', color: '#d1d5db' }}>{j + 1}</td>
                      <td style={{ padding: '6px 8px 6px 0', fontWeight: j === 0 ? 600 : 400 }}>{c.name}</td>
                      <td style={{ textAlign: 'right', padding: '6px 8px 6px 0', fontVariantNumeric: 'tabular-nums' }}>{c.hours.toFixed(1)}</td>
                      <td style={{ textAlign: 'right', padding: '6px 0', color: '#9ca3af' }}>{c.sessions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ProgramBreakdownPanel() {
  const [from, setFrom]       = useState(THIS_YEAR_START);
  const [to, setTo]           = useState(TODAY);
  const [loading, setLoading] = useState(false);
  const [data, setData]       = useState<ReportData | null>(null);
  const [error, setError]     = useState('');
  const [savedKey, setSavedKey] = useState(0);

  const generate = async () => {
    setLoading(true); setError('');
    try {
      const p = new URLSearchParams();
      if (from) p.set('from', from);
      if (to)   p.set('to', to);
      const d = await api.get<ReportData>(`/hours/report?${p.toString()}`);
      setData(d);
      saveRun('programs', autoTitle('programs', from, to), { from, to }, d)
        .finally(() => setSavedKey(k => k + 1));
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to generate report');
    } finally { setLoading(false); }
  };

  const loadSaved = (full: SavedReportFull) => {
    const p = (full.params ?? {}) as Record<string, string | undefined>;
    setFrom(p.from || ''); setTo(p.to || '');
    setData(full.snapshot as ReportData);
    setError('');
  };

  return (
    <>
      <Card className="p-5 mb-6 print:hidden">
        <div className="flex items-end gap-4 flex-wrap">
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">From date</label>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">To date</label>
            <input type="date" value={to} onChange={e => setTo(e.target.value)} className={inputCls} />
          </div>
          <div className="flex items-center gap-2">
            {QUICK_RANGES.map(r => (
              <button key={r.label} onClick={() => { setFrom(r.from); setTo(r.to); }} className={presetBtn}>{r.label}</button>
            ))}
          </div>
          <Button onClick={generate} disabled={loading} className="flex items-center gap-2 text-sm">
            <FileText className="w-4 h-4" />{loading ? 'Generating…' : 'Generate Report'}
          </Button>
          {data && (
            <Button onClick={() => window.print()} className="flex items-center gap-2 text-sm">
              <Printer className="w-4 h-4" /> Print / Save PDF
            </Button>
          )}
        </div>
      </Card>

      {error && (
        <div className="flex items-center gap-3 px-4 py-3 mb-6 bg-danger-50 dark:bg-danger-900/20 text-danger-700 dark:text-danger-400 rounded-xl border border-danger-200 dark:border-danger-800 text-sm print:hidden">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}
      {loading && (
        <div className="space-y-4 print:hidden">
          {[1, 2, 3].map(i => <div key={i} className="h-32 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />)}
        </div>
      )}
      {!loading && !data && !error && (
        <div className="flex flex-col items-center justify-center py-24 text-center print:hidden">
          <div className="w-16 h-16 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center mb-4">
            <BarChart2 className="w-8 h-8 text-primary-500" />
          </div>
          <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">Program breakdown report</p>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm">
            Select a date range to generate a per-program breakdown showing hours, volunteers, sessions, and top contributors for each department.
          </p>
        </div>
      )}
      {!loading && data && <ProgramBreakdownPrint data={data} from={from} to={to} />}

      <SavedRunsSection kind="programs" reloadKey={savedKey} onLoad={loadSaved} />
    </>
  );
}

// ─── Volunteer Year-End Certificate ───────────────────────────────────────────

function YearEndCert({ vol, org, from, to }: {
  vol: VolunteerRow; org: ReportData['org']; from: string; to: string;
}) {
  const fmtP = (d: string) =>
    d ? new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';

  const progHours = new Map<string, number>();
  for (const s of (vol.sessions ?? [])) {
    const cat = s.category || 'Uncategorized';
    progHours.set(cat, (progHours.get(cat) ?? 0) + Number(s.hours));
  }
  const programs = Array.from(progHours.entries()).sort((a, b) => b[1] - a[1]);
  const accent = '#2563eb';

  return (
    <div style={{
      width: '100%', minHeight: '100vh', display: 'flex', flexDirection: 'column' as const,
      alignItems: 'center', justifyContent: 'center', padding: '60px 80px',
      fontFamily: 'Georgia, serif', background: '#fff', color: '#111827',
      boxSizing: 'border-box' as const, textAlign: 'center' as const,
    }}>
      {/* Logo */}
      {(org.logo_base64 || org.logo_url) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={org.logo_base64 || org.logo_url} alt={org.org_name}
          style={{ maxHeight: 64, maxWidth: 200, objectFit: 'contain', marginBottom: 28, display: 'block', margin: '0 auto 28px' }} />
      )}

      {/* Title */}
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.2em', textTransform: 'uppercase' as const, color: accent, marginBottom: 10 }}>
        Certificate of Volunteer Service
      </div>
      <div style={{ width: 64, height: 3, background: accent, borderRadius: 2, margin: '0 auto 32px' }} />

      <p style={{ fontSize: 14, color: '#6b7280', margin: '0 0 14px' }}>This certificate recognizes that</p>
      <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' as const, marginBottom: 20 }}>
        {vol.name}
      </div>
      <p style={{ fontSize: 14, color: '#6b7280', margin: '0 0 8px' }}>has contributed</p>
      <div style={{ fontSize: 80, fontWeight: 800, color: accent, lineHeight: 1, marginBottom: 4 }}>
        {Number(vol.total_hours).toLocaleString()}
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase' as const, color: '#374151', marginBottom: 22 }}>
        Volunteer Hours
      </div>
      <p style={{ fontSize: 14, color: '#6b7280', margin: '0 0 4px' }}>
        of dedicated service to <strong style={{ color: '#111827' }}>{org.org_name}</strong>
      </p>
      <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 32px' }}>
        {fmtP(from)} — {fmtP(to)}
      </p>

      {programs.length > 0 && (
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase' as const, color: '#9ca3af', marginBottom: 7 }}>
            Programs Served
          </div>
          <div style={{ fontSize: 13, color: '#374151' }}>
            {programs.map(([cat, hrs], i) => (
              <span key={cat}>{i > 0 ? '  ·  ' : ''}{cat} ({Number(hrs).toFixed(1)} hrs)</span>
            ))}
          </div>
        </div>
      )}

      {/* Stats row */}
      <div style={{ display: 'flex', gap: 40, justifyContent: 'center', paddingBottom: 32, borderBottom: '1px solid #e5e7eb', marginBottom: 32, width: '100%', maxWidth: 380 }}>
        {[
          { v: vol.events_attended,         l: 'Events' },
          { v: (vol.sessions ?? []).length, l: 'Sessions' },
          { v: programs.length,             l: 'Programs' },
        ].map(({ v, l }) => (
          <div key={l}>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{v}</div>
            <div style={{ fontSize: 10, color: '#9ca3af', textTransform: 'uppercase' as const, letterSpacing: '0.07em' }}>{l}</div>
          </div>
        ))}
      </div>

      {/* Signature block */}
      <div style={{ display: 'flex', gap: 56, width: '100%', maxWidth: 420 }}>
        {['Authorized Signature', 'Date'].map(label => (
          <div key={label} style={{ flex: 1 }}>
            <div style={{ borderBottom: '1px solid #374151', minHeight: 38, marginBottom: 6 }} />
            <div style={{ fontSize: 11, color: '#9ca3af' }}>{label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function YearEndPanel() {
  const [from, setFrom]           = useState(THIS_YEAR_START);
  const [to, setTo]               = useState(TODAY);
  const [loading, setLoading]     = useState(false);
  const [data, setData]           = useState<ReportData | null>(null);
  const [error, setError]         = useState('');
  const [selectedVolId, setSelId] = useState('');
  const [printAll, setPrintAll]   = useState(false);
  const [savedKey, setSavedKey]   = useState(0);

  const generate = async () => {
    setLoading(true); setError(''); setSelId('');
    try {
      const p = new URLSearchParams();
      if (from) p.set('from', from);
      if (to)   p.set('to', to);
      const d = await api.get<ReportData>(`/hours/report?${p.toString()}`);
      setData(d);
      saveRun('yearend', autoTitle('yearend', from, to), { from, to }, d)
        .finally(() => setSavedKey(k => k + 1));
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to generate report');
    } finally { setLoading(false); }
  };

  const loadSaved = (full: SavedReportFull) => {
    const p = (full.params ?? {}) as Record<string, string | undefined>;
    setFrom(p.from || ''); setTo(p.to || ''); setSelId('');
    setData(full.snapshot as ReportData);
    setError('');
  };

  // Trigger print after printAll state change re-renders the DOM
  useEffect(() => {
    if (!printAll) return;
    const id = setTimeout(() => { window.print(); setPrintAll(false); }, 80);
    return () => clearTimeout(id);
  }, [printAll]);

  const vols        = data?.by_volunteer ?? [];
  const previewVol  = vols.find(v => v.id === selectedVolId) ?? vols[0] ?? null;
  const printedVols = printAll ? vols : (previewVol ? [previewVol] : []);

  return (
    <>
      <Card className="p-5 mb-6 print:hidden">
        <div className="flex items-end gap-4 flex-wrap">
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">From date</label>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">To date</label>
            <input type="date" value={to} onChange={e => setTo(e.target.value)} className={inputCls} />
          </div>
          <div className="flex items-center gap-2">
            {QUICK_RANGES.map(r => (
              <button key={r.label} onClick={() => { setFrom(r.from); setTo(r.to); }} className={presetBtn}>{r.label}</button>
            ))}
          </div>
          <Button onClick={generate} disabled={loading} className="flex items-center gap-2 text-sm">
            <FileText className="w-4 h-4" />{loading ? 'Generating…' : 'Generate'}
          </Button>
          {data && vols.length > 0 && (
            <>
              <select
                value={selectedVolId}
                onChange={e => setSelId(e.target.value)}
                className={inputCls}
                style={{ minWidth: 200 }}
              >
                {vols.map(v => (
                  <option key={v.id} value={v.id}>{v.name} — {Number(v.total_hours).toLocaleString()} hrs</option>
                ))}
              </select>
              <Button onClick={() => window.print()} className="flex items-center gap-2 text-sm">
                <Printer className="w-4 h-4" /> Print Certificate
              </Button>
              <Button variant="secondary" onClick={() => setPrintAll(true)} className="flex items-center gap-2 text-sm">
                <Download className="w-4 h-4" /> Print All ({vols.length})
              </Button>
            </>
          )}
        </div>
      </Card>

      {error && (
        <div className="flex items-center gap-3 px-4 py-3 mb-6 bg-danger-50 dark:bg-danger-900/20 text-danger-700 dark:text-danger-400 rounded-xl border border-danger-200 dark:border-danger-800 text-sm print:hidden">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}
      {loading && (
        <div className="space-y-4 print:hidden">
          <div className="h-96 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
        </div>
      )}
      {!loading && !data && !error && (
        <div className="flex flex-col items-center justify-center py-24 text-center print:hidden">
          <div className="w-16 h-16 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center mb-4">
            <FileText className="w-8 h-8 text-primary-500" />
          </div>
          <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">Volunteer year-end certificates</p>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm">
            Generate printable certificates for every volunteer showing their total hours, programs served, and a signature block. Print one or all at once.
          </p>
        </div>
      )}

      {/* Screen preview */}
      {!loading && previewVol && data && (
        <div className="print:hidden border border-neutral-200 dark:border-neutral-700 rounded-2xl overflow-hidden shadow-sm">
          <YearEndCert vol={previewVol} org={data.org} from={from} to={to} />
        </div>
      )}

      {/* Print-only: renders printedVols (single or all) */}
      {data && (
        <div id="yearend-print" className="hidden">
          {printedVols.map((vol, i) => (
            <div key={vol.id} style={{ pageBreakAfter: i < printedVols.length - 1 ? 'always' : 'auto' }}>
              <YearEndCert vol={vol} org={data.org} from={from} to={to} />
            </div>
          ))}
        </div>
      )}

      <SavedRunsSection kind="yearend" reloadKey={savedKey} onLoad={loadSaved} />
    </>
  );
}

// ─── Scheduled Reports Panel ──────────────────────────────────────────────────

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const fmtHour = (h: number) => h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`;
const fmtLastSent = (s: string | null) =>
  s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Never';

const EMPTY_FORM = {
  name: '',
  frequency: 'weekly' as 'weekly' | 'monthly',
  day_of_week: 1,
  day_of_month: 1,
  hour: 8,
  report_type: 'session' as ReportType,
  recipients: '',
};

function ScheduledPanel() {
  const [schedules, setSchedules]   = useState<ReportSchedule[]>([]);
  const [loading, setLoading]       = useState(true);
  const [showForm, setShowForm]     = useState(false);
  const [editId, setEditId]         = useState<string | null>(null);
  const [saving, setSaving]         = useState(false);
  const [form, setForm]             = useState(EMPTY_FORM);

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.get<{ data: ReportSchedule[] }>('/report-schedules');
      setSchedules(r.data ?? []);
    } catch { /* ignore */ } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const openNew = () => { setForm(EMPTY_FORM); setEditId(null); setShowForm(true); };
  const openEdit = (s: ReportSchedule) => {
    setForm({
      name: s.name,
      frequency: s.frequency,
      day_of_week: s.day_of_week,
      day_of_month: s.day_of_month,
      hour: s.hour,
      report_type: s.report_type,
      recipients: s.recipients.join(', '),
    });
    setEditId(s.id);
    setShowForm(true);
  };

  const save = async () => {
    const recipients = form.recipients.split(/[\s,]+/).map(e => e.trim()).filter(Boolean);
    if (!form.name.trim() || !recipients.length) return;
    setSaving(true);
    try {
      const body = { ...form, recipients };
      if (editId) {
        await api.patch(`/report-schedules/${editId}`, body);
      } else {
        await api.post('/report-schedules', body);
      }
      setShowForm(false);
      load();
    } catch { /* ignore */ } finally { setSaving(false); }
  };

  const toggle = async (s: ReportSchedule) => {
    await api.patch(`/report-schedules/${s.id}`, { enabled: !s.enabled });
    setSchedules(prev => prev.map(x => x.id === s.id ? { ...x, enabled: !x.enabled } : x));
  };

  const del = async (id: string) => {
    if (!confirm('Delete this scheduled report?')) return;
    await api.delete(`/report-schedules/${id}`);
    setSchedules(prev => prev.filter(x => x.id !== id));
  };

  const set = (k: keyof typeof EMPTY_FORM, v: unknown) =>
    setForm(f => ({ ...f, [k]: v }));

  const labelCls = 'block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1';
  const inp = 'w-full px-3 py-2 text-sm rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Automatically email reports to recipients on a weekly or monthly schedule.
        </p>
        {!showForm && (
          <Button onClick={openNew} className="flex items-center gap-2 text-sm">
            <Plus className="w-4 h-4" /> New Schedule
          </Button>
        )}
      </div>

      {/* Form */}
      {showForm && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              {editId ? 'Edit Schedule' : 'New Scheduled Report'}
            </h3>
            <button onClick={() => setShowForm(false)}>
              <X className="w-4 h-4 text-neutral-400 hover:text-neutral-600" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {/* Name */}
            <div className="col-span-2">
              <label className={labelCls}>Report name</label>
              <input className={inp} value={form.name} onChange={e => set('name', e.target.value)} placeholder="Weekly Volunteer Summary" />
            </div>

            {/* Frequency */}
            <div>
              <label className={labelCls}>Frequency</label>
              <select className={inp} value={form.frequency} onChange={e => set('frequency', e.target.value)}>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>

            {/* Day */}
            <div>
              <label className={labelCls}>{form.frequency === 'weekly' ? 'Day of week' : 'Day of month'} (UTC)</label>
              {form.frequency === 'weekly' ? (
                <select className={inp} value={form.day_of_week} onChange={e => set('day_of_week', Number(e.target.value))}>
                  {DAY_NAMES.map((d, i) => <option key={i} value={i}>{d}</option>)}
                </select>
              ) : (
                <select className={inp} value={form.day_of_month} onChange={e => set('day_of_month', Number(e.target.value))}>
                  {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              )}
            </div>

            {/* Hour */}
            <div>
              <label className={labelCls}>Send time (UTC)</label>
              <select className={inp} value={form.hour} onChange={e => set('hour', Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, i) => i).map(h => <option key={h} value={h}>{fmtHour(h)}</option>)}
              </select>
            </div>

            {/* Report type */}
            <div>
              <label className={labelCls}>Report type</label>
              <select className={inp} value={form.report_type} onChange={e => set('report_type', e.target.value)}>
                <option value="session">Session Log</option>
                <option value="volunteer">Volunteer Summary</option>
                <option value="event">Event Summary</option>
                <option value="category">Category Summary</option>
              </select>
            </div>

            {/* Recipients */}
            <div className="col-span-2">
              <label className={labelCls}>Recipients (comma-separated emails)</label>
              <input className={inp} value={form.recipients} onChange={e => set('recipients', e.target.value)}
                placeholder="grants@org.com, director@org.com" />
            </div>
          </div>

          <div className="flex items-center gap-2 mt-4">
            <Button onClick={save} disabled={saving} className="text-sm">
              {saving ? 'Saving…' : editId ? 'Save Changes' : 'Create Schedule'}
            </Button>
            <Button variant="secondary" onClick={() => setShowForm(false)} className="text-sm">Cancel</Button>
          </div>
        </Card>
      )}

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map(i => <div key={i} className="h-20 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />)}
        </div>
      ) : schedules.length === 0 && !showForm ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-14 h-14 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center mb-4">
            <Bell className="w-7 h-7 text-primary-500" />
          </div>
          <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">No scheduled reports yet</p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-xs">
            Create a schedule to automatically email reports to your team or grant managers.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {schedules.map(s => (
            <Card key={s.id}>
              <div className="flex items-start gap-3">
                {/* Enable toggle */}
                <button
                  onClick={() => toggle(s)}
                  className={`mt-0.5 w-10 h-5.5 relative rounded-full transition-colors shrink-0 ${s.enabled ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'}`}
                  style={{ width: 36, height: 20 }}
                  title={s.enabled ? 'Disable' : 'Enable'}
                >
                  <span
                    className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform"
                    style={{ transform: s.enabled ? 'translateX(16px)' : 'translateX(0)' }}
                  />
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{s.name}</span>
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full uppercase tracking-wide ${s.enabled ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-500'}`}>
                      {s.enabled ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    <span className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
                      <Clock className="w-3 h-3" />
                      {s.frequency === 'weekly'
                        ? `Weekly · ${DAY_NAMES[s.day_of_week]} at ${fmtHour(s.hour)} UTC`
                        : `Monthly · Day ${s.day_of_month} at ${fmtHour(s.hour)} UTC`}
                    </span>
                    <span className="text-xs text-neutral-400 dark:text-neutral-500 capitalize">{s.report_type.replace('_', ' ')}</span>
                    <span className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
                      <Mail className="w-3 h-3" />
                      {s.recipients.length} {s.recipients.length === 1 ? 'recipient' : 'recipients'}
                    </span>
                    <span className="text-xs text-neutral-400 dark:text-neutral-500">
                      Last sent: {fmtLastSent(s.last_sent_at)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => openEdit(s)}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => del(s.id)}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-danger-600 dark:hover:text-danger-400 hover:bg-danger-50 dark:hover:bg-danger-900/20 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function GrantReportPage() {
  const [tab, setTab]         = useState<'grant' | 'impact' | 'programs' | 'yearend' | 'custom' | 'scheduled'>('grant');
  const [from, setFrom]       = useState(THIS_YEAR_START);
  const [to, setTo]           = useState(TODAY);
  const [loading, setLoading] = useState(false);
  const [report, setReport]   = useState<ReportData | null>(null);
  const [error, setError]     = useState('');
  const [savedKey, setSavedKey] = useState(0);

  const generate = async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to)   params.set('to', to);
      const data = await api.get<ReportData>(`/hours/report?${params.toString()}`);
      setReport(data);
      saveRun('grant', autoTitle('grant', from, to), { from, to }, data)
        .finally(() => setSavedKey(k => k + 1));
    } catch (err: unknown) {
      setError((err as { message?: string })?.message ?? 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  };

  const loadSavedGrant = (full: SavedReportFull) => {
    const p = (full.params ?? {}) as Record<string, string | undefined>;
    setFrom(p.from || ''); setTo(p.to || '');
    setReport(full.snapshot as ReportData);
    setError('');
  };

  const exportGrantCsv = () => {
    if (!report) return;
    const rows = [
      ['Volunteer', 'Email', 'Total Hours', 'Sessions', 'Event', 'Category', 'Date', 'Session Hours'],
      ...report.by_volunteer.flatMap((v) =>
        (v.sessions ?? []).map((s) => [
          v.name, v.email, fmt(v.total_hours), String(v.events_attended),
          s.event ?? '', s.category ?? '', s.date?.slice(0, 10) ?? '', String(s.hours),
        ])
      ),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `grant-report-${from}-to-${to}.csv`;
    a.click();
  };

  const activeTab  = 'bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 shadow-sm';
  const inactiveTab = 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200';

  return (
    <Layout>
      <Head><title>Reports — VolunteerFlow</title></Head>
      <PlanGate feature="hours_tracking">
        <div className="p-6 max-w-5xl mx-auto">

          {/* Header */}
          <div className="flex items-start justify-between gap-4 mb-6 flex-wrap print:hidden">
            <div>
              <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Reports</h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                Generate grant-ready hour reports or build custom data exports.
              </p>
            </div>
            {tab === 'grant' && report && (
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={exportGrantCsv} className="flex items-center gap-2 text-sm">
                  <Download className="w-4 h-4" /> Export CSV
                </Button>
                <Button onClick={() => window.print()} className="flex items-center gap-2 text-sm">
                  <Printer className="w-4 h-4" /> Print / Save PDF
                </Button>
              </div>
            )}
          </div>

          {/* Tab bar */}
          <div className="flex gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl mb-6 w-fit print:hidden">
            <button
              onClick={() => setTab('grant')}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors ${tab === 'grant' ? activeTab : inactiveTab}`}
            >
              <FileText className="w-4 h-4" /> Grant Report
            </button>
            <button
              onClick={() => setTab('impact')}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors ${tab === 'impact' ? activeTab : inactiveTab}`}
            >
              <TrendingUp className="w-4 h-4" /> Impact Report
            </button>
            <button
              onClick={() => setTab('programs')}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors ${tab === 'programs' ? activeTab : inactiveTab}`}
            >
              <BarChart2 className="w-4 h-4" /> Programs
            </button>
            <button
              onClick={() => setTab('yearend')}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors ${tab === 'yearend' ? activeTab : inactiveTab}`}
            >
              <FileText className="w-4 h-4" /> Year-End
            </button>
            <button
              onClick={() => setTab('custom')}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors ${tab === 'custom' ? activeTab : inactiveTab}`}
            >
              <BarChart2 className="w-4 h-4" /> Custom Builder
            </button>
            <button
              onClick={() => setTab('scheduled')}
              className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors ${tab === 'scheduled' ? activeTab : inactiveTab}`}
            >
              <Bell className="w-4 h-4" /> Scheduled
            </button>
          </div>

          {/* ── Grant Report tab ── */}
          {tab === 'grant' && (
            <>
              <Card className="p-5 mb-6 print:hidden">
                <div className="flex items-end gap-4 flex-wrap">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">From date</label>
                    <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">To date</label>
                    <input type="date" value={to} onChange={e => setTo(e.target.value)} className={inputCls} />
                  </div>
                  <div className="flex items-center gap-2">
                    {QUICK_RANGES.map(r => (
                      <button key={r.label} onClick={() => { setFrom(r.from); setTo(r.to); }} className={presetBtn}>
                        {r.label}
                      </button>
                    ))}
                  </div>
                  <Button onClick={generate} disabled={loading} className="flex items-center gap-2 text-sm">
                    <FileText className="w-4 h-4" />
                    {loading ? 'Generating…' : 'Generate Report'}
                  </Button>
                </div>
              </Card>

              {error && (
                <div className="flex items-center gap-3 px-4 py-3 mb-6 bg-danger-50 dark:bg-danger-900/20 text-danger-700 dark:text-danger-400 rounded-xl border border-danger-200 dark:border-danger-800 text-sm print:hidden">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
                </div>
              )}

              {loading && (
                <div className="space-y-4 print:hidden">
                  <div className="h-32 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
                  <div className="h-20 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
                  <div className="h-64 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
                </div>
              )}

              {!loading && !report && !error && (
                <div className="flex flex-col items-center justify-center py-24 text-center print:hidden">
                  <div className="w-16 h-16 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center mb-4">
                    <FileText className="w-8 h-8 text-primary-500" />
                  </div>
                  <p className="text-lg font-bold text-neutral-900 dark:text-neutral-100 mb-2">Ready to generate your report</p>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm">
                    Select a date range above and click Generate Report. Your report will include total hours, breakdown by program, and individual volunteer contributions.
                  </p>
                </div>
              )}

              {!loading && report && (
                <>
                  {Number(report.summary.total_hours ?? 0) === 0 && (
                    <div className="flex items-center gap-3 px-4 py-3 mb-4 bg-warning-50 dark:bg-warning-900/20 text-warning-700 dark:text-warning-400 rounded-xl border border-warning-200 dark:border-warning-800 text-sm print:hidden">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      No confirmed hours found for this date range. Make sure hours are logged and confirmed on the Hours page.
                    </div>
                  )}
                  <PrintReport data={report} />
                </>
              )}

              <SavedRunsSection kind="grant" reloadKey={savedKey} onLoad={loadSavedGrant} />
            </>
          )}

          {/* ── Impact Report tab ── */}
          {tab === 'impact' && <ImpactReportPanel />}

          {/* ── Program Breakdown tab ── */}
          {tab === 'programs' && <ProgramBreakdownPanel />}

          {/* ── Year-End Certificates tab ── */}
          {tab === 'yearend' && <YearEndPanel />}

          {/* ── Custom Builder tab ── */}
          {tab === 'custom' && <CustomBuilderPanel />}

          {/* ── Scheduled tab ── */}
          {tab === 'scheduled' && <ScheduledPanel />}

        </div>
      </PlanGate>

      <style>{`
        @media print {
          body > *:not(#__next) { display: none !important; }
          header, nav, aside, [data-sidebar], .sidebar { display: none !important; }
          #grant-report-print { display: block !important; }
          #impact-report-print { display: block !important; }
          #program-breakdown-print { display: block !important; }
          #yearend-print { display: block !important; }
          @page { margin: 0.75in; size: letter portrait; }
        }
      `}</style>
    </Layout>
  );
}
