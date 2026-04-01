import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { api, ApiError } from '@/lib/api';
import { PlanGate } from '@/components/PlanGate';
import {
  Sparkles,
  RefreshCw,
  Search,
  Send,
  Tag,
  Clock,
  ChevronDown,
  CheckCircle,
  AlertCircle,
  UserCheck,
  Activity,
  Star,
  Zap,
  Target,
  TrendingUp,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface EventOption {
  id: string;
  name: string;
}

interface ScoreBreakdown {
  skill_match: number;
  reliability: number;
  experience: number;
  recency: number;
}

interface MatchedVolunteer {
  volunteer_id: string;
  name: string;
  email: string;
  score: number;
  score_breakdown: ScoreBreakdown;
  tags: string[];
  total_hours: number;
  last_active: string | null;
}

interface MatchResponse {
  matches: MatchedVolunteer[];
}

interface EventsResponse {
  data: EventOption[];
}

// ─── Score colour helper ──────────────────────────────────────────────────────

function scoreColor(score: number): string {
  if (score >= 0.75) return 'bg-emerald-500';
  if (score >= 0.5) return 'bg-amber-400';
  return 'bg-rose-400';
}

function scoreTextColor(score: number): string {
  if (score >= 0.75) return 'text-emerald-700 dark:text-emerald-400';
  if (score >= 0.5) return 'text-amber-700 dark:text-amber-400';
  return 'text-rose-700 dark:text-rose-400';
}

// ─── Breakdown pill ──────────────────────────────────────────────────────────

interface BreakdownPillProps {
  label: string;
  value: number;
  icon: React.ReactNode;
}

function BreakdownPill({ label, value, icon }: BreakdownPillProps) {
  const pct = Math.round(value * 100);
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-600">
      {icon}
      {label}: {pct}%
    </span>
  );
}

// ─── Skeleton row ─────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3">
        <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-32" />
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-col gap-1.5">
          <div className="h-2 bg-neutral-200 dark:bg-neutral-700 rounded-full w-full" />
          <div className="h-3 bg-neutral-200 dark:bg-neutral-700 rounded w-10" />
        </div>
      </td>
      <td className="px-4 py-3 hidden md:table-cell">
        <div className="flex gap-1">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-5 bg-neutral-200 dark:bg-neutral-700 rounded-full w-16" />
          ))}
        </div>
      </td>
      <td className="px-4 py-3 hidden sm:table-cell">
        <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-16" />
      </td>
      <td className="px-4 py-3 hidden lg:table-cell">
        <div className="h-4 bg-neutral-200 dark:bg-neutral-700 rounded w-20" />
      </td>
      <td className="px-4 py-3">
        <div className="h-8 bg-neutral-200 dark:bg-neutral-700 rounded-lg w-16" />
      </td>
    </tr>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function AIMatchingPage() {
  const [events, setEvents] = useState<EventOption[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [matches, setMatches] = useState<MatchedVolunteer[]>([]);
  const [loading, setLoading] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [rebuildSuccess, setRebuildSuccess] = useState(false);

  // Fetch events on mount
  useEffect(() => {
    setLoadingEvents(true);
    api
      .get<EventsResponse>('/events?fields=id,name&limit=200')
      .then((res) => {
        const list = Array.isArray(res) ? (res as unknown as EventOption[]) : res?.data ?? [];
        setEvents(list);
      })
      .catch(() => setEvents([]))
      .finally(() => setLoadingEvents(false));
  }, []);

  const handleFindMatches = useCallback(async () => {
    if (!selectedEventId) return;
    setLoading(true);
    setError(null);
    setMatches([]);
    try {
      const res = await api.post<MatchResponse>('/ai/match-volunteers', {
        event_id: selectedEventId,
        top_n: 20,
      });
      setMatches(res?.matches ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to fetch matches. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [selectedEventId]);

  const handleRebuildEmbeddings = async () => {
    setRebuilding(true);
    setRebuildSuccess(false);
    try {
      await api.post('/ai/rebuild-embeddings', {});
      setRebuildSuccess(true);
      setTimeout(() => setRebuildSuccess(false), 4000);
    } catch {
      // Silently ignore — background job may still have started
    } finally {
      setRebuilding(false);
    }
  };

  const handleInvite = async (volunteer: MatchedVolunteer) => {
    setInvitingId(volunteer.volunteer_id);
    try {
      await api.post('/messages/send', {
        to: volunteer.email,
        volunteer_id: volunteer.volunteer_id,
        event_id: selectedEventId,
        type: 'invite',
      });
      setInvitedIds((prev) => new Set(prev).add(volunteer.volunteer_id));
    } catch {
      // Error silently — in production would toast
    } finally {
      setInvitingId(null);
    }
  };

  const filteredMatches = tagFilter.trim()
    ? matches.filter((m) =>
        m.tags.some((t) => t.toLowerCase().includes(tagFilter.toLowerCase()))
      )
    : matches;

  const formatLastActive = (dateStr: string | null) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    const diff = Math.floor((Date.now() - d.getTime()) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff < 30) return `${diff}d ago`;
    if (diff < 365) return `${Math.floor(diff / 30)}mo ago`;
    return `${Math.floor(diff / 365)}y ago`;
  };

  return (
    <Layout>
      <Head>
        <title>AI Volunteer Matching | VolunteerFlow</title>
      </Head>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">
                AI Volunteer Matching
              </h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Find the best volunteers for any event
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {rebuildSuccess && (
              <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle className="w-3.5 h-3.5" />
                Rebuild queued
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleRebuildEmbeddings}
              disabled={rebuilding}
              className="gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
              {rebuilding ? 'Rebuilding…' : 'Rebuild Embeddings'}
            </Button>
          </div>
        </div>

        <PlanGate feature="ai_matching" mode="blur">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* ── Left panel ── */}
            <div className="lg:col-span-1 space-y-4">
              <Card className="p-4 space-y-4">
                <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">
                  Find Matches
                </h2>

                {/* Event selector */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                    Event
                  </label>
                  <div className="relative">
                    <select
                      value={selectedEventId}
                      onChange={(e) => setSelectedEventId(e.target.value)}
                      disabled={loadingEvents}
                      className="w-full appearance-none rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 px-3 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50"
                    >
                      <option value="">
                        {loadingEvents ? 'Loading events…' : '— Select an event —'}
                      </option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
                  </div>
                </div>

                {/* Tag filter */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                    Filter by tag (optional)
                  </label>
                  <div className="relative">
                    <Tag className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-400" />
                    <input
                      type="text"
                      placeholder="e.g. medical, bilingual"
                      value={tagFilter}
                      onChange={(e) => setTagFilter(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  className="w-full gap-2"
                  onClick={handleFindMatches}
                  disabled={!selectedEventId || loading}
                >
                  <Search className="w-3.5 h-3.5" />
                  {loading ? 'Finding matches…' : 'Find Matches'}
                </Button>

                {matches.length > 0 && (
                  <p className="text-xs text-neutral-400 dark:text-neutral-500 text-center">
                    {filteredMatches.length} of {matches.length} result
                    {matches.length !== 1 ? 's' : ''}
                    {tagFilter ? ' match filter' : ''}
                  </p>
                )}
              </Card>

              {/* Stats card — shown after results load */}
              {matches.length > 0 && (
                <Card className="p-4 space-y-3">
                  <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                    Match Summary
                  </h3>
                  <div className="space-y-2">
                    <StatRow
                      icon={<Star className="w-3.5 h-3.5 text-amber-500" />}
                      label="Avg score"
                      value={`${Math.round((matches.reduce((s, m) => s + m.score, 0) / matches.length) * 100)}%`}
                    />
                    <StatRow
                      icon={<UserCheck className="w-3.5 h-3.5 text-emerald-500" />}
                      label="Strong fits (≥75%)"
                      value={String(matches.filter((m) => m.score >= 0.75).length)}
                    />
                    <StatRow
                      icon={<Activity className="w-3.5 h-3.5 text-primary-500" />}
                      label="Active last 30d"
                      value={String(
                        matches.filter((m) => {
                          if (!m.last_active) return false;
                          return Date.now() - new Date(m.last_active).getTime() < 30 * 86400000;
                        }).length
                      )}
                    />
                  </div>
                </Card>
              )}
            </div>

            {/* ── Main results area ── */}
            <div className="lg:col-span-3">
              {/* Empty — no event selected */}
              {!selectedEventId && !loading && matches.length === 0 && (
                <Card className="p-12 flex flex-col items-center justify-center text-center">
                  <div className="w-14 h-14 rounded-2xl bg-violet-50 dark:bg-violet-900/30 flex items-center justify-center mb-4">
                    <Target className="w-7 h-7 text-violet-400" />
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    Select an event to get started
                  </h3>
                  <p className="text-xs text-neutral-400 dark:text-neutral-500 max-w-xs">
                    Choose an event from the panel on the left, then click "Find Matches" to see AI-ranked volunteers.
                  </p>
                </Card>
              )}

              {/* Empty — event selected but no results after search */}
              {selectedEventId && !loading && matches.length === 0 && (
                <Card className="p-12 flex flex-col items-center justify-center text-center">
                  <div className="w-14 h-14 rounded-2xl bg-neutral-100 dark:bg-neutral-700/50 flex items-center justify-center mb-4">
                    <Search className="w-7 h-7 text-neutral-400" />
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                    No matches yet
                  </h3>
                  <p className="text-xs text-neutral-400 dark:text-neutral-500 max-w-xs">
                    Click "Find Matches" to run the AI matching engine against this event.
                  </p>
                </Card>
              )}

              {/* Error state */}
              {error && (
                <Card className="p-4 mb-4 flex items-center gap-3 border-danger-200 dark:border-danger-800 bg-danger-50 dark:bg-danger-900/20">
                  <AlertCircle className="w-4 h-4 text-danger-500 flex-shrink-0" />
                  <p className="text-sm text-danger-700 dark:text-danger-400">{error}</p>
                </Card>
              )}

              {/* Table */}
              {(loading || filteredMatches.length > 0) && (
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/60">
                          <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                            Volunteer
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                            Score
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide hidden md:table-cell">
                            Breakdown
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide hidden sm:table-cell">
                            Hours
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide hidden lg:table-cell">
                            Last Active
                          </th>
                          <th className="px-4 py-3 text-right text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700/60">
                        {loading
                          ? Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)
                          : filteredMatches.map((match) => (
                              <tr
                                key={match.volunteer_id}
                                className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
                              >
                                {/* Name + tags */}
                                <td className="px-4 py-3">
                                  <div className="font-medium text-neutral-900 dark:text-neutral-100">
                                    {match.name}
                                  </div>
                                  {match.tags.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-1">
                                      {match.tags.slice(0, 3).map((tag) => (
                                        <span
                                          key={tag}
                                          className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400"
                                        >
                                          {tag}
                                        </span>
                                      ))}
                                      {match.tags.length > 3 && (
                                        <span className="text-[10px] text-neutral-400">
                                          +{match.tags.length - 3}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>

                                {/* Score bar */}
                                <td className="px-4 py-3 min-w-[110px]">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 h-2 rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all ${scoreColor(match.score)}`}
                                        style={{ width: `${Math.round(match.score * 100)}%` }}
                                      />
                                    </div>
                                    <span
                                      className={`text-xs font-semibold tabular-nums w-9 text-right ${scoreTextColor(match.score)}`}
                                    >
                                      {Math.round(match.score * 100)}%
                                    </span>
                                  </div>
                                </td>

                                {/* Breakdown pills */}
                                <td className="px-4 py-3 hidden md:table-cell">
                                  <div className="flex flex-wrap gap-1">
                                    <BreakdownPill
                                      label="Skill"
                                      value={match.score_breakdown.skill_match}
                                      icon={<Zap className="w-2.5 h-2.5" />}
                                    />
                                    <BreakdownPill
                                      label="Reliability"
                                      value={match.score_breakdown.reliability}
                                      icon={<CheckCircle className="w-2.5 h-2.5" />}
                                    />
                                    <BreakdownPill
                                      label="Exp"
                                      value={match.score_breakdown.experience}
                                      icon={<Star className="w-2.5 h-2.5" />}
                                    />
                                    <BreakdownPill
                                      label="Recency"
                                      value={match.score_breakdown.recency}
                                      icon={<TrendingUp className="w-2.5 h-2.5" />}
                                    />
                                  </div>
                                </td>

                                {/* Total hours */}
                                <td className="px-4 py-3 hidden sm:table-cell">
                                  <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                                    <Clock className="w-3.5 h-3.5 text-neutral-400" />
                                    <span className="font-medium tabular-nums">
                                      {match.total_hours.toLocaleString()}
                                    </span>
                                    <span className="text-xs text-neutral-400">hrs</span>
                                  </div>
                                </td>

                                {/* Last active */}
                                <td className="px-4 py-3 hidden lg:table-cell text-xs text-neutral-500 dark:text-neutral-400">
                                  {formatLastActive(match.last_active)}
                                </td>

                                {/* Invite button */}
                                <td className="px-4 py-3 text-right">
                                  {invitedIds.has(match.volunteer_id) ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                      <CheckCircle className="w-3.5 h-3.5" />
                                      Invited
                                    </span>
                                  ) : (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleInvite(match)}
                                      disabled={invitingId === match.volunteer_id}
                                      className="gap-1.5"
                                    >
                                      <Send className="w-3 h-3" />
                                      {invitingId === match.volunteer_id ? 'Sending…' : 'Invite'}
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </div>
          </div>
        </PlanGate>
      </div>
    </Layout>
  );
}

// ─── Stat row helper ──────────────────────────────────────────────────────────

function StatRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
        {icon}
        {label}
      </div>
      <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">{value}</span>
    </div>
  );
}
