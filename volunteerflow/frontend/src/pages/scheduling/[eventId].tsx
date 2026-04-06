import Head from 'next/head';
import { useRouter } from 'next/router';
import { apiBase } from '@/lib/apiBase';
import { useState, useMemo, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Sparkles, Download, Users, Search,
  Check, AlertTriangle, CheckCircle2, Clock, X,
} from 'lucide-react';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { UpgradeNudge } from '@/components/PlanGate';
import { usePlan } from '@/context/usePlan';
import { api } from '@/lib/api';
import {
  useSuggestions,
  useAssignments,
  useGenerateSuggestions,
  useAcceptSuggestion,
  useRejectSuggestion,
  useInviteSuggestion,
  useManualAssign,
  useUnassign,
  type SchedulingSuggestion,
  type SchedulingAssignment,
} from '@/hooks/useScheduling';
import SuggestionCard from '@/components/scheduling/SuggestionCard';
import ShiftPanel, { type Shift } from '@/components/scheduling/ShiftPanel';

// ── Volunteer search ──────────────────────────────────────────────────────────

interface VolSearchResult {
  id:    string;
  name:  string;
  email: string;
  skills: string[];
  hours_contributed: number;
}

const inputCls = 'w-full px-3 py-2 text-sm border border-neutral-200 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none placeholder-neutral-400 dark:placeholder-neutral-500';

function VolunteerSearch({
  onSelect, shiftId,
}: { onSelect: (vol: VolSearchResult, shiftId: string) => void; shiftId: string }) {
  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState<VolSearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (query.trim().length < 2) { setResults([]); return; }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      api.get<{ data: VolSearchResult[] }>(`/volunteers?search=${encodeURIComponent(query)}&limit=8&status=active`)
        .then((r) => { if (!cancelled) { setResults((r as unknown as { data: VolSearchResult[] }).data ?? []); setLoading(false); } })
        .catch(() => { if (!cancelled) setLoading(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query]);

  return (
    <div className="relative">
      <div className="flex items-center border border-neutral-200 dark:border-neutral-600 rounded-lg px-3 py-2 bg-white dark:bg-neutral-700 focus-within:ring-2 focus-within:ring-primary-500">
        <Search className="h-4 w-4 text-neutral-400 mr-2 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search volunteers by name or email…"
          className="flex-1 text-sm outline-none bg-transparent text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-500"
        />
        {loading && (
          <svg className="animate-spin h-4 w-4 text-neutral-400 ml-2" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
          </svg>
        )}
      </div>

      {results.length > 0 && (
        <div className="absolute top-full left-0 right-0 z-20 mt-1 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-lg divide-y divide-neutral-100 dark:divide-neutral-700 max-h-56 overflow-y-auto">
          {results.map((vol) => (
            <button
              key={vol.id}
              onClick={() => { onSelect(vol, shiftId); setQuery(''); setResults([]); }}
              className="w-full text-left flex items-center gap-3 px-4 py-2.5 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition"
            >
              <div className="w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-primary-700 dark:text-primary-400 font-semibold text-xs shrink-0">
                {vol.name.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">{vol.name}</p>
                <p className="text-xs text-neutral-400 dark:text-neutral-500 truncate">{vol.email}</p>
              </div>
              <span className="text-xs text-neutral-400 dark:text-neutral-500">{vol.hours_contributed ?? 0} hrs</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

interface EventShape {
  id:         string;
  title:      string;
  start_date: string;
  shifts:     Shift[];
}

export default function EventSchedulingPage() {
  const router  = useRouter();
  const eventId = typeof router.query.eventId === 'string' ? router.query.eventId : null;

  const { limit } = usePlan();
  const aiMonthlyLimit = limit('ai_scheduling_monthly');
  const canUseAI = aiMonthlyLimit === 'unlimited' || (typeof aiMonthlyLimit === 'number' && aiMonthlyLimit > 0);

  const [event,          setEvent]         = useState<EventShape | null>(null);
  const [loadingEvent,   setLoadingEvent]  = useState(true);
  const [selectedShift,  setSelectedShift] = useState<string | null>(null);
  const [useAI,          setUseAI]         = useState(true);
  const [maxPerShift,    setMaxPerShift]   = useState(5);
  const [acceptingId,    setAcceptingId]   = useState<string | null>(null);
  const [rejectingId,    setRejectingId]   = useState<string | null>(null);
  const [invitingId,     setInvitingId]    = useState<string | null>(null);

  useEffect(() => {
    if (!eventId) return;
    api.get<EventShape>(`/events/${eventId}`)
      .then((e) => { setEvent(e); setLoadingEvent(false); })
      .catch(() => setLoadingEvent(false));
  }, [eventId]);

  const { data: suggestions, isLoading: loadingSuggestions } = useSuggestions(eventId);
  const { data: assignments, isLoading: loadingAssignments } = useAssignments(eventId);

  const { mutateAsync: generateSuggestions, isPending: generating } = useGenerateSuggestions(eventId ?? '');
  const { mutate: acceptSuggestion }  = useAcceptSuggestion(eventId ?? '');
  const { mutate: rejectSuggestion }  = useRejectSuggestion(eventId ?? '');
  const { mutate: inviteSuggestion }  = useInviteSuggestion(eventId ?? '');
  const { mutate: manualAssign }      = useManualAssign(eventId ?? '');
  const { mutate: unassign }          = useUnassign(eventId ?? '');

  const shifts: Shift[] = event?.shifts ?? [];

  const suggestionsByShift = useMemo(() => {
    const map: Record<string, SchedulingSuggestion[]> = {};
    for (const s of suggestions) {
      if (!map[s.shiftId]) map[s.shiftId] = [];
      map[s.shiftId].push(s);
    }
    return map;
  }, [suggestions]);

  const assignmentsByShift = useMemo(() => {
    const map: Record<string, SchedulingAssignment[]> = {};
    for (const a of assignments) {
      if (!map[a.shiftId]) map[a.shiftId] = [];
      map[a.shiftId].push(a);
    }
    return map;
  }, [assignments]);

  const currentShiftSuggestions = selectedShift
    ? (suggestionsByShift[selectedShift] ?? []).filter((s) => s.status === 'pending' || s.status === 'invited')
    : [];

  const acceptedByShift = selectedShift
    ? (suggestionsByShift[selectedShift] ?? []).filter((s) => s.status === 'accepted')
    : [];

  const totalShifts   = shifts.length;
  const totalCapacity = shifts.reduce((s, sh) => s + (sh.capacity || 0), 0);
  const totalAssigned = assignments.length;
  const fillPct       = totalCapacity > 0 ? Math.round((totalAssigned / totalCapacity) * 100) : 0;
  const pendingCount  = suggestions.filter((s) => s.status === 'pending').length;
  const isLoading     = loadingEvent || loadingSuggestions || loadingAssignments;

  async function handleGenerate() {
    try {
      const result = await generateSuggestions({ maxPerShift, useAI });
      toast.success(`Generated ${result.count} suggestion${result.count !== 1 ? 's' : ''}`);
      if (shifts.length > 0 && !selectedShift) setSelectedShift(shifts[0].id);
    } catch {
      toast.error('Failed to generate suggestions');
    }
  }

  function handleAccept(id: string) {
    setAcceptingId(id);
    acceptSuggestion({ id, notify: true }, {
      onSuccess: () => { setAcceptingId(null); toast.success('Volunteer assigned and notified'); },
      onError:   () => { setAcceptingId(null); toast.error('Failed to assign'); },
    });
  }

  function handleReject(id: string, feedback?: string) {
    setRejectingId(id);
    rejectSuggestion({ id, feedback }, {
      onSuccess: () => { setRejectingId(null); },
      onError:   () => { setRejectingId(null); toast.error('Failed to reject'); },
    });
  }

  function handleInvite(id: string) {
    setInvitingId(id);
    inviteSuggestion({ id }, {
      onSuccess: () => { setInvitingId(null); toast.success('Invitation sent'); },
      onError:   () => { setInvitingId(null); toast.error('Failed to send invitation'); },
    });
  }

  function handleManualAssign(vol: VolSearchResult, shiftId: string) {
    manualAssign({ shiftId, volunteerId: vol.id, notify: true }, {
      onSuccess: () => toast.success(`${vol.name} assigned`),
      onError:   () => toast.error('Assignment failed'),
    });
  }

  function handleUnassign(shiftId: string, volunteerId: string) {
    unassign({ shiftId, volunteerId }, {
      onSuccess: () => toast.success('Volunteer removed'),
      onError:   () => toast.error('Failed to remove'),
    });
  }

  function handleExport() {
    fetch(`${apiBase}/scheduling/${eventId}/export`, { credentials: 'include' })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a   = document.createElement('a');
        a.href = url; a.download = `schedule-${eventId}-${Date.now()}.csv`; a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => toast.error('Export failed'));
  }

  // ── Not found ────────────────────────────────────────────────────────────────

  if (!loadingEvent && !event) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto px-4 py-16 text-center">
          <p className="text-neutral-500 dark:text-neutral-400">Event not found.</p>
          <button onClick={() => router.push('/scheduling')} className="mt-4 text-sm text-primary-600 dark:text-primary-400 hover:underline">
            ← Back to scheduling
          </button>
        </div>
      </Layout>
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <Layout>
      <Head>
        <title>{event?.title ? `${event.title} · Scheduling` : 'Scheduling'} · VolunteerFlow</title>
      </Head>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">

        {/* ── Header ── */}
        <div>
          <button
            onClick={() => router.push('/scheduling')}
            className="flex items-center gap-1.5 text-sm text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 transition mb-3"
          >
            <ArrowLeft className="h-4 w-4" /> AI Scheduling
          </button>

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              {loadingEvent ? (
                <div className="h-7 w-64 bg-neutral-200 dark:bg-neutral-700 rounded animate-pulse" />
              ) : (
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-primary-600 dark:text-primary-400 shrink-0" />
                  <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{event?.title}</h1>
                </div>
              )}
              <div className="flex items-center gap-3 mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                <span className="flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" />
                  {totalAssigned} / {totalCapacity} assigned
                  <span className={`ml-1 font-semibold ${fillPct>=80?'text-success-600 dark:text-success-400':fillPct>=40?'text-warning-600 dark:text-warning-400':'text-danger-600 dark:text-danger-400'}`}>
                    ({fillPct}%)
                  </span>
                </span>
                {pendingCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold text-violet-600 dark:text-violet-400">
                    <Sparkles className="h-3.5 w-3.5" />
                    {pendingCount} AI pending
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                onClick={handleExport}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-neutral-600 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-600 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition"
              >
                <Download className="h-4 w-4" /> Export CSV
              </button>
              {canUseAI ? (
                <Button onClick={handleGenerate} disabled={generating || isLoading || !eventId}>
                  {generating ? (
                    <>
                      <svg className="animate-spin h-4 w-4 mr-1.5" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                      </svg>
                      Generating…
                    </>
                  ) : (
                    <><Sparkles className="h-4 w-4 mr-1.5" />{pendingCount > 0 ? 'Regenerate AI' : 'Generate AI suggestions'}</>
                  )}
                </Button>
              ) : (
                <button
                  onClick={() => router.push('/pricing')}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-warning-700 dark:text-warning-400 bg-warning-50 dark:bg-warning-900/20 border border-warning-300 dark:border-warning-700 rounded-lg hover:bg-warning-100 transition"
                >
                  <Sparkles className="h-4 w-4" /> Upgrade for AI
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── Upgrade nudge / quota banner ── */}
        {!canUseAI && (
          <UpgradeNudge
            feature="ai_scheduling_monthly"
            label="Upgrade to Grow for 50 AI scheduling suggestions/month — automatically match the best volunteers to each shift"
          />
        )}
        {canUseAI && aiMonthlyLimit !== 'unlimited' && (
          <div className="flex items-center gap-2 p-3 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-xl text-xs text-primary-700 dark:text-primary-300">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>
              Your plan includes <strong>{aiMonthlyLimit as number} AI scheduling suggestions/month</strong>.{' '}
              <button onClick={() => router.push('/pricing')} className="underline font-semibold">Upgrade to Enterprise</button> for unlimited.
            </span>
          </div>
        )}

        {/* ── Generate options bar ── */}
        <div className="flex flex-wrap items-center gap-5 px-4 py-3 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-sm text-sm">
          <label className="flex items-center gap-2">
            <span className="text-neutral-600 dark:text-neutral-300 font-medium">Suggestions per shift:</span>
            <select
              value={maxPerShift}
              onChange={(e) => setMaxPerShift(parseInt(e.target.value, 10))}
              className="border border-neutral-200 dark:border-neutral-600 bg-white dark:bg-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-lg px-2 py-1 text-sm focus:ring-2 focus:ring-primary-500 outline-none"
            >
              {[3, 5, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <button
              type="button"
              onClick={() => setUseAI((v) => !v)}
              className={`relative inline-flex h-5 w-9 rounded-full border-2 border-transparent transition-colors ${useAI ? 'bg-primary-600' : 'bg-neutral-300 dark:bg-neutral-600'}`}
            >
              <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${useAI ? 'translate-x-4' : 'translate-x-0'}`} />
            </button>
            <span className="text-neutral-600 dark:text-neutral-300 font-medium">AI reasoning</span>
            <span className="text-neutral-400 dark:text-neutral-500 text-xs">(requires API key)</span>
          </label>
        </div>

        {/* ── Main two-column layout ── */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">

          {/* Left: shifts list */}
          <div className="lg:col-span-2 space-y-2">
            <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-2 flex items-center gap-1.5">
              <Clock className="h-4 w-4" />
              Shifts
              <span className="text-[11px] font-bold bg-neutral-100 dark:bg-neutral-700 text-neutral-500 dark:text-neutral-400 px-1.5 py-0.5 rounded-full">{totalShifts}</span>
            </p>

            {loadingEvent ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="h-20 bg-neutral-100 dark:bg-neutral-700 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : shifts.length === 0 ? (
              <div className="text-center py-10 border border-dashed border-neutral-300 dark:border-neutral-600 rounded-xl">
                <Clock className="h-8 w-8 mx-auto mb-2 text-neutral-300 dark:text-neutral-600" />
                <p className="text-sm text-neutral-500 dark:text-neutral-400">No shifts on this event yet</p>
                <button
                  onClick={() => router.push(`/events?edit=${eventId}`)}
                  className="mt-2 text-xs text-primary-600 dark:text-primary-400 hover:underline"
                >
                  Add shifts in Events →
                </button>
              </div>
            ) : (
              shifts.map((shift) => (
                <ShiftPanel
                  key={shift.id}
                  shift={shift}
                  assignments={assignmentsByShift[shift.id] ?? []}
                  suggestions={suggestionsByShift[shift.id] ?? []}
                  selected={selectedShift === shift.id}
                  onSelect={(id) => setSelectedShift(selectedShift === id ? null : id)}
                  onUnassign={handleUnassign}
                />
              ))
            )}
          </div>

          {/* Right: suggestions panel */}
          <div className="lg:col-span-3">
            {!selectedShift ? (
              <div className="h-full min-h-[320px] flex items-center justify-center border-2 border-dashed border-neutral-300 dark:border-neutral-600 rounded-xl bg-neutral-50/50 dark:bg-neutral-800/50">
                <div className="text-center px-6">
                  <Sparkles className="h-10 w-10 mx-auto mb-3 text-violet-300 dark:text-violet-600" />
                  <p className="font-semibold text-neutral-700 dark:text-neutral-200">Select a shift to see suggestions</p>
                  <p className="text-sm mt-1.5 text-neutral-500 dark:text-neutral-400">
                    {pendingCount === 0
                      ? 'Click "Generate AI suggestions" to get started'
                      : `${pendingCount} suggestion${pendingCount !== 1 ? 's' : ''} ready to review`}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Selected shift header */}
                {(() => {
                  const sh = shifts.find((s) => s.id === selectedShift);
                  const assigned  = (assignmentsByShift[selectedShift] ?? []).length;
                  const cap       = sh?.capacity ?? 0;
                  const remaining = Math.max(0, cap - assigned);
                  return sh ? (
                    <div className="flex items-center justify-between px-1">
                      <div>
                        <h3 className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {sh.name}
                          {sh.role && <span className="ml-2 text-sm text-neutral-400 dark:text-neutral-500 font-normal">· {sh.role}</span>}
                        </h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {sh.date}{sh.startTime && ` · ${sh.startTime}–${sh.endTime}`}
                          {' · '}{remaining} slot{remaining !== 1 ? 's' : ''} remaining
                        </p>
                      </div>
                      {remaining === 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-success-700 dark:text-success-400 bg-success-100 dark:bg-success-900/40 border border-success-200 dark:border-success-800 px-2 py-0.5 rounded-full">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Full
                        </span>
                      )}
                    </div>
                  ) : null;
                })()}

                {/* Manual assignment */}
                <Card>
                  <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 mb-2.5">Assign manually</p>
                  <VolunteerSearch onSelect={handleManualAssign} shiftId={selectedShift} />
                </Card>

                {/* AI suggestions */}
                <Card>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-violet-500" />
                      AI suggestions
                      {currentShiftSuggestions.length > 0 && (
                        <span className="text-[11px] font-bold text-white bg-violet-500 px-1.5 py-0.5 rounded-full">{currentShiftSuggestions.length}</span>
                      )}
                    </p>
                    {acceptedByShift.length > 0 && (
                      <span className="text-[11px] font-bold text-success-700 dark:text-success-400 bg-success-100 dark:bg-success-900/40 px-2 py-0.5 rounded-full">
                        {acceptedByShift.length} accepted
                      </span>
                    )}
                  </div>

                  {loadingSuggestions ? (
                    <div className="space-y-3">
                      {[...Array(3)].map((_, i) => (
                        <div key={i} className="h-24 bg-neutral-100 dark:bg-neutral-700 rounded-xl animate-pulse" />
                      ))}
                    </div>
                  ) : currentShiftSuggestions.length === 0 && acceptedByShift.length === 0 ? (
                    <div className="border border-dashed border-neutral-300 dark:border-neutral-600 rounded-xl py-10 text-center">
                      <Sparkles className="h-8 w-8 mx-auto mb-2 text-neutral-300 dark:text-neutral-600" />
                      <p className="text-sm text-neutral-500 dark:text-neutral-400">
                        {suggestions.length === 0
                          ? 'Click "Generate AI suggestions" to get recommendations'
                          : 'No pending suggestions for this shift'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {currentShiftSuggestions.map((s) => (
                        <SuggestionCard
                          key={s.id}
                          suggestion={s}
                          onAccept={handleAccept}
                          onReject={handleReject}
                          onInvite={handleInvite}
                          accepting={acceptingId === s.id}
                          rejecting={rejectingId === s.id}
                          inviting={invitingId === s.id}
                        />
                      ))}

                      {acceptedByShift.length > 0 && (
                        <div className="mt-2">
                          <p className="text-xs font-medium text-neutral-400 dark:text-neutral-500 mb-1.5">Previously accepted</p>
                          <div className="space-y-1.5">
                            {acceptedByShift.map((s) => (
                              <div key={s.id} className="flex items-center gap-2 px-3 py-2 bg-success-50 dark:bg-success-900/20 border border-success-200 dark:border-success-800 rounded-lg text-xs">
                                <CheckCircle2 className="h-3.5 w-3.5 text-success-500 shrink-0" />
                                <span className="font-semibold text-success-800 dark:text-success-300">{s.volunteerName}</span>
                                <span className="text-success-600 dark:text-success-400 ml-auto">{s.confidence.toFixed(0)}/100</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              </div>
            )}
          </div>
        </div>

        {/* ── Conflict banner ── */}
        {(() => {
          const conflicts = suggestions.filter(
            (s) => s.status === 'pending' && s.conflicts?.some((c) => c.type === 'double_booking'),
          );
          if (!conflicts.length) return null;
          return (
            <div className="flex items-start gap-3 p-4 bg-warning-50 dark:bg-warning-900/20 border border-warning-200 dark:border-warning-800 rounded-xl text-sm">
              <AlertTriangle className="h-5 w-5 text-warning-600 dark:text-warning-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-warning-900 dark:text-warning-200">
                  {conflicts.length} suggestion{conflicts.length !== 1 ? 's' : ''} with scheduling conflicts
                </p>
                <p className="text-warning-700 dark:text-warning-400 text-xs mt-0.5">
                  These volunteers may already be assigned to overlapping shifts. Review before accepting.
                </p>
              </div>
            </div>
          );
        })()}

      </div>
    </Layout>
  );
}
