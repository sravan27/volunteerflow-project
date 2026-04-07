import { useState, useEffect, useRef } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import { PlanGate } from '@/components/PlanGate';
import { api, ApiError } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import { BarChart2, Users, Clock, Calendar, TrendingUp } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface DashboardData {
  volunteers: { total: string; new_this_month: string };
  hours: { total: string; this_month: string };
  events: { total: string; this_month: string };
  retentionCohorts: RetentionCohort[];
}

interface RetentionCohort {
  cohort_month: string;
  cohort_size: number;
  retained_m1: number;
  retained_m3: number;
  retained_m6: number;
}

interface ProgramRow {
  id: string;
  name: string;
  volunteer_count: number;
  total_hours: number;
  event_count: number;
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

interface KpiCardProps {
  label: string;
  value: string | number;
  sub: string;
  icon: typeof BarChart2;
  color: string;
}

function KpiCard({ label, value, sub, icon: Icon, color }: KpiCardProps) {
  return (
    <Card className="flex items-center gap-4 p-5">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide truncate">{label}</p>
        <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 leading-tight">{value}</p>
        <p className="text-xs text-neutral-400 dark:text-neutral-500 truncate">{sub}</p>
      </div>
    </Card>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: string | number) {
  return Number(n).toLocaleString();
}

function fmtMonth(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  } catch {
    return iso;
  }
}

function avgRetM3(cohorts: RetentionCohort[]) {
  if (!cohorts.length) return '—';
  const valid = cohorts.filter(c => c.cohort_size > 0);
  if (!valid.length) return '—';
  const avg = valid.reduce((s, c) => s + (c.retained_m3 / c.cohort_size) * 100, 0) / valid.length;
  return `${avg.toFixed(0)}%`;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AnalyticsDashboard() {
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [programs, setPrograms] = useState<ProgramRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { can, planReady } = usePlan();

  useEffect(() => {
    if (!planReady) return;
    // Skip API calls when the user doesn't have the feature — PlanGate handles the UX
    if (!can('advanced_analytics')) { setLoading(false); return; }

    Promise.all([
      api.get<DashboardData>('/analytics/dashboard'),
      api.get<ProgramRow[]>('/analytics/programs'),
    ])
      .then(([d, p]) => {
        setDash(d as DashboardData);
        setPrograms((p as unknown as { data?: ProgramRow[] })?.data ?? (p as unknown as ProgramRow[]) ?? []);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 403) return; // plan gate — PlanGate handles it
        setError('Failed to load analytics data.');
      })
      .finally(() => setLoading(false));
  }, [planReady, can]);

  // Signal the onboarding checklist that the user has visited reports
  const reportedVisit = useRef(false);
  useEffect(() => {
    if (reportedVisit.current) return;
    reportedVisit.current = true;
    api.post('/onboarding/visited-reports', {}).catch(() => {});
  }, []);

  return (
    <Layout>
      <Head><title>Analytics — VolunteerFlow</title></Head>
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
            <BarChart2 className="w-5 h-5 text-primary-600 dark:text-primary-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Analytics Dashboard</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">Volunteer engagement, retention, and program performance</p>
          </div>
        </div>

        <PlanGate feature="advanced_analytics" mode="blur">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="h-24 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <Card className="p-6 text-center text-danger-600 dark:text-danger-400 text-sm">{error}</Card>
          ) : (
            <>
              {/* KPI cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  label="Total Active Volunteers"
                  value={fmt(dash?.volunteers.total ?? 0)}
                  sub={`+${fmt(dash?.volunteers.new_this_month ?? 0)} this month`}
                  icon={Users}
                  color="bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400"
                />
                <KpiCard
                  label="Hours This Month"
                  value={fmt(dash?.hours.this_month ?? 0)}
                  sub={`${fmt(dash?.hours.total ?? 0)} total`}
                  icon={Clock}
                  color="bg-success-100 dark:bg-success-900/30 text-success-600 dark:text-success-400"
                />
                <KpiCard
                  label="Events This Month"
                  value={fmt(dash?.events.this_month ?? 0)}
                  sub={`${fmt(dash?.events.total ?? 0)} total`}
                  icon={Calendar}
                  color="bg-warning-100 dark:bg-warning-900/30 text-warning-600 dark:text-warning-400"
                />
                <KpiCard
                  label="Avg Retention (M3)"
                  value={avgRetM3(dash?.retentionCohorts ?? [])}
                  sub="3-month cohort average"
                  icon={TrendingUp}
                  color="bg-violet-100 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400"
                />
              </div>

              {/* Retention cohorts */}
              <Card>
                <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800">
                  <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">Retention Cohorts (last 6 months)</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                        <th className="px-5 py-3">Cohort</th>
                        <th className="px-5 py-3 text-right">Size</th>
                        <th className="px-5 py-3 text-right">M1</th>
                        <th className="px-5 py-3 text-right">M3</th>
                        <th className="px-5 py-3 text-right">M6</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {(dash?.retentionCohorts ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-8 text-center text-neutral-400 dark:text-neutral-500">
                            No cohort data yet
                          </td>
                        </tr>
                      ) : (dash?.retentionCohorts ?? []).map((c, i) => {
                        const pct = (n: number) => c.cohort_size > 0 ? `${((n / c.cohort_size) * 100).toFixed(0)}%` : '—';
                        return (
                          <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                            <td className="px-5 py-3 font-medium text-neutral-800 dark:text-neutral-200">{fmtMonth(c.cohort_month)}</td>
                            <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">{c.cohort_size}</td>
                            <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">{pct(c.retained_m1)}</td>
                            <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">{pct(c.retained_m3)}</td>
                            <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">{pct(c.retained_m6)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Program performance */}
              <Card>
                <div className="px-5 py-4 border-b border-neutral-100 dark:border-neutral-800">
                  <h2 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">Program Performance</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide">
                        <th className="px-5 py-3">Program</th>
                        <th className="px-5 py-3 text-right">Volunteers</th>
                        <th className="px-5 py-3 text-right">Hours</th>
                        <th className="px-5 py-3 text-right">Events</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {programs.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-5 py-8 text-center text-neutral-400 dark:text-neutral-500">
                            No program data yet
                          </td>
                        </tr>
                      ) : programs.map((p) => (
                        <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                          <td className="px-5 py-3 font-medium text-neutral-800 dark:text-neutral-200">{p.name}</td>
                          <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">{fmt(p.volunteer_count)}</td>
                          <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">{fmt(p.total_hours)}</td>
                          <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">{fmt(p.event_count)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </PlanGate>
      </div>
    </Layout>
  );
}
