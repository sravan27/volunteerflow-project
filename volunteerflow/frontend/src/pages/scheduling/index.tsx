import Head from 'next/head';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { format, parseISO, isValid } from 'date-fns';
import {
  Sparkles, Calendar, Users, TrendingUp, ChevronRight,
  AlertTriangle, CheckCircle2, BarChart2, RefreshCw,
} from 'lucide-react';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import Button from '@/components/Button';
import { PlanGate } from '@/components/PlanGate';
import { useSchedulingStats, type EventSchedulingStats } from '@/hooks/useScheduling';

// ── Fill rate pill ────────────────────────────────────────────────────────────

function FillPill({ pct }: { pct: number }) {
  const color =
    pct >= 80 ? 'bg-green-100 text-green-700' :
    pct >= 40 ? 'bg-yellow-100 text-yellow-700' :
                'bg-red-100 text-red-700';
  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${color}`}>
      {pct}% filled
    </span>
  );
}

// ── Mini fill bar ─────────────────────────────────────────────────────────────

function FillBar({ assigned, capacity, pct }: { assigned: number; capacity: number; pct: number }) {
  const barColor =
    pct >= 80 ? 'bg-green-500' :
    pct >= 40 ? 'bg-yellow-400' :
                'bg-red-400';
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-gray-100 rounded-full h-1.5 overflow-hidden">
        <div className={`h-1.5 rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500 tabular-nums w-16 text-right">
        {assigned} / {capacity}
      </span>
    </div>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, icon, color, sub }: {
  label: string; value: string | number; icon: React.ReactNode; color: string; sub?: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-4">
      <div className={`p-2.5 rounded-lg ${color}`}>{icon}</div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
        {sub && <p className="text-[10px] text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type FilterMode = 'all' | 'understaffed' | 'full';

export default function SchedulingDashboardPage() {
  const router = useRouter();
  const { data: stats, isLoading } = useSchedulingStats();
  const [filter, setFilter] = useState<FilterMode>('all');

  const filtered: EventSchedulingStats[] = stats.filter((e) => {
    if (filter === 'understaffed') return e.fillRate < 80;
    if (filter === 'full')         return e.fillRate >= 80;
    return true;
  });

  // Aggregate metrics
  const totalEvents   = stats.length;
  const totalShifts   = stats.reduce((s, e) => s + e.shiftCount, 0);
  const totalAssigned = stats.reduce((s, e) => s + e.assigned, 0);
  const totalCapacity = stats.reduce((s, e) => s + e.totalCapacity, 0);
  const overallFill   = totalCapacity > 0 ? Math.round((totalAssigned / totalCapacity) * 100) : 0;
  const pendingAI     = stats.reduce((s, e) => s + e.pendingSuggestions, 0);
  const understaffed  = stats.filter((e) => e.fillRate < 50).length;

  const FILTERS: { value: FilterMode; label: string }[] = [
    { value: 'all',          label: 'All events' },
    { value: 'understaffed', label: 'Understaffed' },
    { value: 'full',         label: 'Well staffed' },
  ];

  return (
    <Layout>
      <Head><title>AI Scheduling · VolunteerFlow</title></Head>

      <PlanGate feature="workflow_automation">
        <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                <Sparkles className="h-6 w-6 text-blue-600" />
                AI Scheduling
              </h1>
              <p className="text-sm text-gray-500 mt-1">
                Automatically assign volunteers to shifts using AI-powered recommendations
              </p>
            </div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Events scheduled"
              value={totalEvents}
              icon={<Calendar className="h-5 w-5 text-blue-600" />}
              color="bg-blue-50"
            />
            <StatCard
              label="Overall fill rate"
              value={`${overallFill}%`}
              icon={<TrendingUp className="h-5 w-5 text-green-600" />}
              color="bg-green-50"
              sub={`${totalAssigned} / ${totalCapacity} slots`}
            />
            <StatCard
              label="Pending AI suggestions"
              value={pendingAI}
              icon={<Sparkles className="h-5 w-5 text-purple-600" />}
              color="bg-purple-50"
              sub="Ready to review"
            />
            <StatCard
              label="Under-staffed events"
              value={understaffed}
              icon={<AlertTriangle className="h-5 w-5 text-red-500" />}
              color="bg-red-50"
              sub="Below 50% fill rate"
            />
          </div>

          {/* Event list */}
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <h2 className="text-base font-semibold text-gray-900">
                Upcoming events
                {!isLoading && (
                  <span className="ml-2 text-xs font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                    {filtered.length}
                  </span>
                )}
              </h2>
              <div className="flex rounded-lg border border-gray-300 overflow-hidden">
                {FILTERS.map((f) => (
                  <button
                    key={f.value}
                    onClick={() => setFilter(f.value)}
                    className={`px-3 py-1.5 text-sm font-medium transition ${
                      filter === f.value
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {isLoading ? (
              <div className="space-y-3">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="h-20 bg-gray-100 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-14 text-gray-400">
                <Calendar className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p className="font-medium text-gray-500">No events found</p>
                <p className="text-sm mt-1">
                  {filter !== 'all'
                    ? 'Try switching to "All events"'
                    : 'Create events with shifts to start scheduling'}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filtered.map((event) => {
                  const dateLabel = event.startDate && isValid(parseISO(event.startDate))
                    ? format(parseISO(event.startDate), 'EEE, MMM d, yyyy')
                    : event.startDate || '—';

                  return (
                    <div
                      key={event.eventId}
                      onClick={() => router.push(`/scheduling/${event.eventId}`)}
                      className="flex items-center gap-4 p-4 rounded-xl border border-gray-200 hover:border-blue-300 hover:bg-blue-50/20 cursor-pointer transition-all group"
                    >
                      {/* Left: title + date */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="font-semibold text-gray-900 text-sm truncate">{event.title}</span>
                          <FillPill pct={event.fillRate} />
                          {event.pendingSuggestions > 0 && (
                            <span className="text-[10px] font-semibold text-purple-700 bg-purple-100 border border-purple-200 px-1.5 py-0.5 rounded-full">
                              {event.pendingSuggestions} AI pending
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-gray-400 mb-2">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5" />
                            {dateLabel}
                          </span>
                          <span className="flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" />
                            {event.shiftCount} shift{event.shiftCount !== 1 ? 's' : ''}
                          </span>
                        </div>
                        <FillBar
                          assigned={event.assigned}
                          capacity={event.totalCapacity}
                          pct={event.fillRate}
                        />
                      </div>

                      {/* Right: action */}
                      <div className="flex items-center gap-2 shrink-0">
                        {event.fillRate < 100 && (
                          <Button
                            onClick={(e: React.MouseEvent) => {
                              e.stopPropagation();
                              router.push(`/scheduling/${event.eventId}`);
                            }}
                            className="text-xs py-1.5 px-3"
                          >
                            <Sparkles className="h-3.5 w-3.5 mr-1" />
                            Schedule
                          </Button>
                        )}
                        {event.fillRate >= 100 && (
                          <CheckCircle2 className="h-5 w-5 text-green-500" />
                        )}
                        <ChevronRight className="h-4 w-4 text-gray-300 group-hover:text-blue-500 transition" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* How it works */}
          <Card>
            <h2 className="text-base font-semibold text-gray-900 mb-4">How AI scheduling works</h2>
            <div className="grid sm:grid-cols-3 gap-4 text-sm">
              {[
                {
                  step: '1', icon: <BarChart2 className="h-5 w-5 text-blue-500" />,
                  title: 'Scores every volunteer',
                  desc: 'The engine scores each active volunteer against each shift — considering skills, availability, certifications, history, and fairness.',
                },
                {
                  step: '2', icon: <Sparkles className="h-5 w-5 text-purple-500" />,
                  title: 'AI explains the top picks',
                  desc: 'When an AI key is configured, the top suggestion per shift gets a plain-English reasoning note from Claude or GPT.',
                },
                {
                  step: '3', icon: <CheckCircle2 className="h-5 w-5 text-green-500" />,
                  title: 'You review and confirm',
                  desc: 'Accept to auto-assign and notify the volunteer, or reject with feedback to improve future suggestions.',
                },
              ].map(({ step, icon, title, desc }) => (
                <div key={step} className="flex gap-3">
                  <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center font-bold text-gray-600 text-sm shrink-0">
                    {step}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 mb-1">{icon}<span className="font-semibold text-gray-900">{title}</span></div>
                    <p className="text-gray-500 text-xs leading-relaxed">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

        </div>
      </PlanGate>
    </Layout>
  );
}
