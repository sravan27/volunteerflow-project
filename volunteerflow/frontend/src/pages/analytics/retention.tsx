import { useState, useEffect } from 'react';
import Head from 'next/head';
import Layout from '@/components/Layout';
import Card from '@/components/Card';
import { PlanGate } from '@/components/PlanGate';
import { api, ApiError } from '@/lib/api';
import { usePlan } from '@/context/usePlan';
import { TrendingUp } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface RetentionRow {
  cohort_month: string;
  cohort_size: number;
  retained_m1: number;
  retained_m3: number;
  retained_m6: number;
  retained_m12: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtMonth(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  } catch {
    return iso;
  }
}

function pct(n: number, total: number): string {
  if (!total) return '—';
  return `${((n / total) * 100).toFixed(0)}%`;
}

function retColor(n: number, total: number): string {
  if (!total) return 'text-neutral-400 dark:text-neutral-500';
  const p = (n / total) * 100;
  if (p >= 60) return 'text-success-600 dark:text-success-400 font-semibold';
  if (p >= 30) return 'text-warning-600 dark:text-warning-400 font-semibold';
  return 'text-danger-600 dark:text-danger-400 font-semibold';
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function RetentionPage() {
  const [rows, setRows] = useState<RetentionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { can, planReady } = usePlan();

  useEffect(() => {
    if (!planReady) return;
    if (!can('advanced_analytics')) { setLoading(false); return; }
    api.get<RetentionRow[]>('/analytics/retention')
      .then((data) => setRows(data as unknown as RetentionRow[]))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 403) return;
        setError('Failed to load retention data.');
      })
      .finally(() => setLoading(false));
  }, [planReady, can]);

  return (
    <Layout>
      <Head><title>Retention Cohorts — VolunteerFlow</title></Head>
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/30 flex items-center justify-center">
            <TrendingUp className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">Retention Cohorts</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">Monthly cohort retention at 1, 3, 6, and 12 months</p>
          </div>
        </div>

        <PlanGate feature="advanced_analytics" mode="blur">
          {/* Legend */}
          <div className="flex items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-success-500 inline-block" />
              Good (&ge;60%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-warning-500 inline-block" />
              Fair (30–60%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-danger-500 inline-block" />
              Low (&lt;30%)
            </span>
          </div>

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
                      <th className="px-5 py-3">Cohort Month</th>
                      <th className="px-5 py-3 text-right">Size</th>
                      <th className="px-5 py-3 text-right">M1</th>
                      <th className="px-5 py-3 text-right">M3</th>
                      <th className="px-5 py-3 text-right">M6</th>
                      <th className="px-5 py-3 text-right">M12</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-12 text-center text-neutral-400 dark:text-neutral-500">
                          No cohort data yet — retention data builds as volunteers complete events over time.
                        </td>
                      </tr>
                    ) : rows.map((r, i) => (
                      <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                        <td className="px-5 py-3 font-medium text-neutral-800 dark:text-neutral-200">
                          {fmtMonth(r.cohort_month)}
                        </td>
                        <td className="px-5 py-3 text-right text-neutral-600 dark:text-neutral-400">
                          {r.cohort_size.toLocaleString()}
                        </td>
                        <td className={`px-5 py-3 text-right ${retColor(r.retained_m1, r.cohort_size)}`}>
                          {pct(r.retained_m1, r.cohort_size)}
                        </td>
                        <td className={`px-5 py-3 text-right ${retColor(r.retained_m3, r.cohort_size)}`}>
                          {pct(r.retained_m3, r.cohort_size)}
                        </td>
                        <td className={`px-5 py-3 text-right ${retColor(r.retained_m6, r.cohort_size)}`}>
                          {pct(r.retained_m6, r.cohort_size)}
                        </td>
                        <td className={`px-5 py-3 text-right ${retColor(r.retained_m12, r.cohort_size)}`}>
                          {pct(r.retained_m12, r.cohort_size)}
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
