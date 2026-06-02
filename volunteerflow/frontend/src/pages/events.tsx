// frontend/src/pages/events.tsx
import React, { useState, useEffect } from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { api, ApiError } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import {
  Calendar,
  MapPin,
  Users,
  Plus,
  Trash2,
  Edit3,
  Search,
  Filter,
  AlertCircle,
  Copy,
  Eye,
  CalendarDays,
  RefreshCw,
  LayoutList,
  Shield,
} from 'lucide-react';

import {
  VolunteerEvent,
  EventStatus,
  EventCategory,
  ShiftSignupEntry,
  ApiEvent,
  CATEGORIES,
  EVENT_STATUS_CONFIG,
  DEFAULT_ELIGIBILITY,
  generateId,
  formatDate,
} from '@/components/events/types';
import { groupEventsBySeries } from '../lib/eventGrouping';

// ─── Dynamic imports ──────────────────────────────────────────────────────────

const CheckinPanel = dynamic(
  () => import('@/components/events/CheckinPanel').then(m => ({ default: m.CheckinPanel })),
  { ssr: false },
);

const CalendarView = dynamic(
  () => import('@/components/events/CalendarView').then(m => ({ default: m.CalendarView })),
  { ssr: false },
);

const EventBuilder = dynamic(
  () => import('@/components/events/EventBuilder').then(m => ({ default: m.EventBuilder })),
  { ssr: false },
);

const EventDetail = dynamic(
  () => import('@/components/events/EventDetail').then(m => ({ default: m.EventDetail })),
  { ssr: false },
);

// ─── Add-to-calendar helpers (kept inline — small) ───────────────────────────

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
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);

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

// ─── Badge ───────────────────────────────────────────────────────────────────

function Badge({ color, bg, label }: { color: string; bg: string; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${bg} ${color}`}>
      {label}
    </span>
  );
}

// ─── Shared style constants ───────────────────────────────────────────────────

const inputClass =
  'w-full px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500';

const selectClass =
  'px-3 py-2.5 text-sm border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none';

// ─── API adapters (kept in page — used by save/fetch logic) ──────────────────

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
    chatEnabled: v.chatEnabled ?? v.chat_enabled ?? false,
    chatArchiveHours: v.chatArchiveHours ?? v.chat_archive_hours ?? 24,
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
    chatEnabled: ev.chatEnabled ?? false,
    chatArchiveHours: ev.chatArchiveHours ?? 24,
  };
}

// ─── Mock data ────────────────────────────────────────────────────────────────

const MOCK_EVENTS: VolunteerEvent[] = [];

// ─── Page types ───────────────────────────────────────────────────────────────

type PageView = 'list' | 'builder' | 'detail';

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Events() {
  const { can } = usePlan();
  const userRole = typeof window !== 'undefined'
    ? (() => { try { return JSON.parse(localStorage.getItem('vf_user') || '{}').role || ''; } catch { return ''; } })()
    : '';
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
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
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

  // Programs
  const [programs, setPrograms] = useState<{ id: string; name: string; color: string; icon: string }[]>([]);

  // Org volunteer tags (for lead tag picker)
  const [orgVolunteerTags, setOrgVolunteerTags] = useState<string[]>([]);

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
    if (!can('locations')) return;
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

  useEffect(() => {
    fetchEvents();
    const handler = () => fetchEvents();
    window.addEventListener('vf:locationchange', handler);
    return () => window.removeEventListener('vf:locationchange', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.get<{ data: string[] }>('/volunteers/tags')
      .then(res => setOrgVolunteerTags((res as unknown as { data: string[] }).data ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!can('programs')) return;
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
      let msg = err instanceof ApiError ? err.message : 'Failed to save event';
      if (err instanceof ApiError) {
        const details = (err.data as { details?: Array<{ field: string; message: string }> } | undefined)?.details;
        if (Array.isArray(details) && details.length > 0) {
          const prettyField = (path: string) => {
            // shifts.0.startTime → "Shift 1 Start Time"
            const parts = path.split('.').map((p) => {
              if (/^\d+$/.test(p)) return String(Number(p) + 1);
              return p
                .replace(/([a-z])([A-Z])/g, '$1 $2')
                .replace(/_/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase());
            });
            // collapse "Shifts 1 Start Time" → "Shift 1 Start Time"
            if (parts[0] === 'Shifts' && /^\d+$/.test(parts[1])) parts[0] = 'Shift';
            return parts.join(' ');
          };
          msg = details.map((d) => `${prettyField(d.field)}: ${d.message}`).join('\n');
        }
      }
      import('react-hot-toast').then(({ default: toast }) =>
        toast.error(msg, { duration: 8000 })
      );
    }
  };

  const deleteEvent = (id: string) => {
    const ev = events.find((e) => e.id === id);
    if (ev?.recurrenceSeriesId) {
      setSeriesDeleteTarget(ev);
    } else {
      setDeleteConfirmId(id);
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

  // ── Filtering ──────────────────────────────────────────────────────────

  const EVENT_PAGE_SIZE = 12;

  const filtered = events.filter((ev) => {
    const q = searchTerm.toLowerCase();
    const matchSearch = !q || ev.title.toLowerCase().includes(q) || ev.location.toLowerCase().includes(q) || ev.category.includes(q);
    const matchStatus = filterStatus === 'all' || ev.status === filterStatus;
    const matchCat = filterCategory === 'all' || ev.category === filterCategory;
    return matchSearch && matchStatus && matchCat;
  });

  const eventGroups = groupEventsBySeries(filtered);
  const eventTotalPages = Math.max(1, Math.ceil(eventGroups.length / EVENT_PAGE_SIZE));
  const eventSafePage = Math.min(page, eventTotalPages);
  const paginatedGroups = eventGroups.slice((eventSafePage - 1) * EVENT_PAGE_SIZE, eventSafePage * EVENT_PAGE_SIZE);

  useEffect(() => { setPage(1); }, [searchTerm, filterStatus, filterCategory]);
  useEffect(() => { if (view !== 'detail') setCheckinEvent(null); }, [view]);

  const totalVolunteers = (ev: VolunteerEvent) => ev.shifts.reduce((sum, s) => sum + s.signedUp, 0);
  const totalCapacity = (ev: VolunteerEvent) => ev.shifts.reduce((sum, s) => sum + s.capacity, 0);

  // ── Page ─────────────────────────────────────────────────────────────────

  return (
    <Layout>
      <Head><title>Events — VolunteerFlow</title></Head>
      <div className="space-y-6 max-w-6xl mx-auto">

        {/* ── LIST VIEW ── */}
        {view === 'list' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">Events</h1>
                <p className="text-neutral-600 dark:text-neutral-400 mt-1">Create, manage, and track volunteer events</p>
              </div>
              <Button onClick={() => openBuilder()}>
                <Plus className="w-4 h-4 mr-2" />
                Create Event
              </Button>
            </div>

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
                {(() => {
                  const renderEventCard = (ev: VolunteerEvent) => {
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
                            {ev.location && (
                              <div className="flex items-center gap-2">
                                <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                                <span className="truncate">{ev.location}</span>
                              </div>
                            )}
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
                  };

                  return paginatedGroups.map(group =>
                    group.type === 'single'
                      ? renderEventCard(group.event)
                      : <AdminSeriesCard
                          key={`series-${group.seriesId}`}
                          title={group.title}
                          occurrences={group.occurrences}
                          onEdit={openBuilder}
                        />
                  );
                })()}
              </div>
            )}

            {/* Pagination */}
            {!loading && eventGroups.length > EVENT_PAGE_SIZE && (
              <div className="flex items-center justify-between pt-2">
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Showing {(eventSafePage - 1) * EVENT_PAGE_SIZE + 1}–{Math.min(eventSafePage * EVENT_PAGE_SIZE, eventGroups.length)} of {eventGroups.length} entries
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={eventSafePage === 1}>Previous</Button>
                  <span className="text-sm text-neutral-700 dark:text-neutral-300 px-2">{eventSafePage} / {eventTotalPages}</span>
                  <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(eventTotalPages, p + 1))} disabled={eventSafePage === eventTotalPages}>Next</Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── BUILDER VIEW ── */}
        {view === 'builder' && editingEvent && (
          <EventBuilder
            editingEvent={editingEvent}
            programs={programs}
            orgVolunteerTags={orgVolunteerTags}
            onCancel={() => { setEditingEvent(null); setView('list'); }}
            onSave={saveEvent}
            onUpdate={setEditingEvent}
          />
        )}

        {/* ── DETAIL VIEW ── */}
        {view === 'detail' && activeEvent && (
          <EventDetail
            activeEvent={activeEvent}
            openShiftId={openShiftId}
            shiftSignups={shiftSignups}
            skillsMatchingEnabled={skillsMatchingEnabled}
            suggestedVolunteers={suggestedVolunteers}
            loadingSuggestions={loadingSuggestions}
            locationMap={locationMap}
            onBack={() => { setActiveEvent(null); setView('list'); }}
            onEdit={openBuilder}
            onCheckin={setCheckinEvent}
            onToggleShift={toggleShift}
            userRole={userRole}
          />
        )}

      </div>
      {checkinEvent && <CheckinPanel event={checkinEvent} onClose={() => setCheckinEvent(null)} />}

      {/* Single event delete confirmation */}
      {deleteConfirmId && (() => {
        const ev = events.find((e) => e.id === deleteConfirmId);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
            <div className="bg-white dark:bg-neutral-800 rounded-2xl shadow-xl w-full max-w-sm p-6">
              <div className="w-12 h-12 rounded-full bg-danger-100 dark:bg-danger-900/30 flex items-center justify-center mx-auto mb-4">
                <Trash2 className="w-6 h-6 text-danger-500" />
              </div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 text-center mb-1">Delete event?</h3>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 text-center mb-6">
                &ldquo;{ev?.title || 'This event'}&rdquo; will be permanently deleted.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeleteConfirmId(null)}
                  className="flex-1 px-4 py-2.5 border border-neutral-300 dark:border-neutral-600 text-sm font-semibold text-neutral-700 dark:text-neutral-300 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => { confirmDeleteEvent(deleteConfirmId, 'this'); setDeleteConfirmId(null); }}
                  className="flex-1 px-4 py-2.5 bg-danger-600 hover:bg-danger-700 text-sm font-semibold text-white rounded-xl transition-colors"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        );
      })()}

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
              <button onClick={() => confirmDeleteEvent(seriesDeleteTarget.id, 'this')} className="w-full px-4 py-2.5 text-sm font-semibold text-neutral-700 dark:text-neutral-200 border border-neutral-300 dark:border-neutral-600 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left">
                This event only
              </button>
              <button onClick={() => confirmDeleteEvent(seriesDeleteTarget.id, 'future')} className="w-full px-4 py-2.5 text-sm font-semibold text-neutral-700 dark:text-neutral-200 border border-neutral-300 dark:border-neutral-600 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors text-left">
                This and all following events
              </button>
              <button onClick={() => confirmDeleteEvent(seriesDeleteTarget.id, 'series')} className="w-full px-4 py-2.5 text-sm font-semibold text-red-600 border border-red-200 dark:border-red-800 rounded-xl hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors text-left">
                All events in the series
              </button>
            </div>
            <button onClick={() => setSeriesDeleteTarget(null)} className="w-full mt-3 px-4 py-2 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}
    </Layout>
  );
}

function AdminSeriesCard({
  title,
  occurrences,
  onEdit,
}: {
  title: string;
  occurrences: VolunteerEvent[];
  onEdit: (ev: VolunteerEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = occurrences[0];
  const last = occurrences[occurrences.length - 1];

  return (
    <Card className="overflow-hidden flex flex-col">
      <button
        onClick={() => setOpen(o => !o)}
        className="p-5 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors"
      >
        <div className="flex items-start justify-between gap-2 mb-2">
          <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100 leading-snug">{title || 'Untitled Event'}</h3>
          <span title="Recurring event" className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-900/30 px-2 py-0.5 rounded flex-shrink-0">
            <RefreshCw className="w-3 h-3" />
            {occurrences.length} dates
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <CalendarDays className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{formatDate(first.startDate)} – {formatDate(last.startDate)}</span>
          <span className="ml-auto text-neutral-400 dark:text-neutral-500">{open ? '▾' : '▸'}</span>
        </div>
      </button>

      {open && (
        <div className="border-t border-neutral-100 dark:border-neutral-700 max-h-80 overflow-y-auto">
          {occurrences.map(o => (
            <button
              key={o.id}
              onClick={() => onEdit(o)}
              className="w-full text-left px-5 py-3 flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-700 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors text-sm"
            >
              <CalendarDays className="w-3.5 h-3.5 flex-shrink-0 text-neutral-400" />
              <span className="text-neutral-700 dark:text-neutral-300">{formatDate(o.startDate)}</span>
              <span className="ml-auto text-xs text-neutral-400 dark:text-neutral-500">{o.shifts.length} shift{o.shifts.length !== 1 ? 's' : ''}</span>
              <span className="text-neutral-400 dark:text-neutral-500">›</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}
