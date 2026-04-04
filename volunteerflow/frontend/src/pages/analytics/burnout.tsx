import { useState, useEffect } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import { PlanGate } from '@/components/PlanGate';
import { api, ApiError } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import { AlertTriangle } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface BurnoutRow {
  id: string;
  first_name: string;
  last_name: string;
  total_hours: number;
  events_attended: number;
  days_since_active: number | null;
  active_months: number;
  risk_level: 'high' | 'medium' | 'low';
}

// ─── Risk Badge ───────────────────────────────────────────────────────────────

function RiskBadge({ level }: { level: BurnoutRow['risk_level'] }) {
  const map: Record<string, string> = {
    high:   'bg-danger-100 dark:bg-danger-900/30 text-danger-700 dark:text-danger-400',
    medium: 'bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400',
    low:    'bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${map[level] ?? map.low}`}>
      {level}
    </span>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function BurnoutPage() {
  const [rows, setRows] = useState<BurnoutRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { can, planReady } = usePlan();

  useEffect(() => {
    if (!planReady) return;
    if (!can('advanced_analytics')) { setLoading(false); return; }
    api.get<BurnoutRow[]>('/analytics/burnout')
      .then((data) => setRows(data as unknown as BurnoutRow[]))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 403) return;
        setError('Failed to load burnout risk data.');
      })
      .finally(() => setLoading(false));
  }, [planReady, can]);

  const high   = rows.filter(r => r.risk_level === 'high').length;
  const medium = rows.filter(r => r.risk_level === 'medium').length;
  const low    = rows.filter(r => r.risk_level === 'low').length;

  return (
    <Layout>
      <Head><title>Burnout Risk — VolunteerFlow</title></Head>
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-danger-100 dark:bg-danger-900/30 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5 text-danger-600 dark:text-danger-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Burnout Risk Scoring</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">Active volunteers ranked by inactivity and contribution load</p>
          </div>
        </div>

        <PlanGate feature="advanced_analytics" mode="blur">
          {/* Summary chips */}
          {!loading && !error && (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-danger-100 dark:bg-danger-900/30 text-danger-700 dark:text-danger-400">
                <span className="w-1.5 h-1.5 rounded-full bg-danger-500 inline-block" />
                {high} High risk
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-warning-100 dark:bg-warning-900/30 text-warning-700 dark:text-warning-400">
                <span className="w-1.5 h-1.5 rounded-full bg-warning-500 inline-block" />
                {medium} Medium risk
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-success-100 dark:bg-success-900/30 text-success-700 dark:text-success-400">
                <span className="w-1.5 h-1.5 rounded-full bg-success-500 inline-block" />
                {low} Low risk
              </span>
            </div>
          )}

          <Card>
            {loading ? (
              <div className="p-8 space-y-3">
                {[1, 2, 3, 4, 5].map(i => (
                  <div key={i} className="h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
                ))}
              </div>
            ) : error ? (
              <div className="p-6 text-center text-danger-600 dark:text-danger-400 text-sm">{error}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wide border-b border-neutral-100 dark:border-neutral-800">
                      <th className="px-5 py-3">Volunteer</th>
                      <th className="px-5 py-3 text-right">Total Hours</th>
                      <th className="px-5 py-3 text-right">Events</th>
                      <th className="px-5 py-3 text-right">Days Inactive</th>
                      <th className="px-5 py-3 text-center">Risk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-12 text-center text-neutral-400 dark:text-neutral-500">
                          No at-risk volunteers found — great work keeping your volunteers engaged!
                        </td>
                      </tr>
                    ) : rows.map((r) => (
                      <tr key={r.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                        <td className="px-5 py-3">
                          <span className="font-medium text-neutral-800 dark:text-neutral-200">
                            {r.first_name} {r.last_name}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">
                          {Number(r.total_hours).toLocaleString()}
                        </td>
                        <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">
                          {r.events_attended}
                        </td>
                        <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">
                          {r.days_since_active != null ? Math.round(r.days_since_active) : '—'}
                        </td>
                        <td className="px-5 py-3 text-center">
                          <RiskBadge level={r.risk_level} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </PlanGate>
      </div>
    </Layout>
  );
}
