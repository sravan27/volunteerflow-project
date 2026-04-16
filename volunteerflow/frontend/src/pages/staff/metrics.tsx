import React, { useCallback, useEffect, useState } from 'react';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { staffApi } from '@/lib/staffApi';
import {
  SignupsChart,
  MrrTrendChart,
  PlanDistributionChart,
  OrgHealthChart,
} from '@/components/staff/MetricsCharts';

// ─── Types ───────────────────────────────────────────────────────────────────

type Range = '30d' | '90d' | '12m';

interface Snapshot {
  total_active:       number;
  total_trials:       number;
  new_signups:        number;
  churned:            number;
  mrr_cents:          number;
  avg_activity_score: number;
}

interface Series {
  signups:           { period: string; value: number }[];
  mrr_trend:         { period: string; value: number }[];
  plan_distribution: { period: string; discover: number; grow: number }[];
}

interface OrgHealth {
  active:    number;
  trial:     number;
  suspended: number;
  cancelled: number;
}

interface MetricsData {
  range:      Range;
  snapshot:   Snapshot;
  series:     Series;
  org_health: OrgHealth;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatMrr(cents: number): string {
  return '$' + (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

const RANGE_LABELS: Record<Range, string> = {
  '30d': '30 Days',
  '90d': '90 Days',
  '12m': '12 Months',
};

function isMetricsData(v: unknown): v is MetricsData {
  if (!v || typeof v !== 'object') return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d.range     === 'string' &&
    typeof d.snapshot  === 'object' && d.snapshot !== null &&
    typeof d.series    === 'object' && d.series   !== null &&
    typeof d.org_health === 'object' && d.org_health !== null
  );
}

// ─── Snapshot card ───────────────────────────────────────────────────────────

function KpiCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 flex flex-col justify-between min-h-[90px]">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</h3>
      <div className="mt-2">
        <span className="text-3xl font-bold text-amber-400">{value}</span>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function StaffMetricsPage() {
  const [range, setRange]   = useState<Range>('30d');
  const [data,  setData]    = useState<MetricsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState('');

  const fetchMetrics = useCallback(async (r: Range) => {
    setLoading(true);
    setError('');
    try {
      const raw = await staffApi.get(`/metrics?range=${r}`);
      if (!isMetricsData(raw)) throw new Error('Unexpected response shape');
      setData(raw);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load metrics';
      setError(msg);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMetrics(range);
  }, [range, fetchMetrics]);

  const snap = data?.snapshot;

  return (
    <StaffLayout requiredPerm="metrics.view">
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-xl font-bold text-gray-100">Metrics</h1>
          <div className="flex items-center gap-2">
            <select
              value={range}
              onChange={e => setRange(e.target.value as Range)}
              className="bg-gray-800 text-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-amber-500 border border-gray-700"
            >
              {(Object.keys(RANGE_LABELS) as Range[]).map(r => (
                <option key={r} value={r}>{RANGE_LABELS[r]}</option>
              ))}
            </select>
            <a
              href={`/api/staff/reports/metrics?range=${range}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm px-4 py-2 transition-colors border border-gray-700 whitespace-nowrap"
            >
              Download PDF
            </a>
          </div>
        </div>

        {/* Error */}
        {error && (
          <p className="text-sm text-red-400 bg-red-900/20 border border-red-800 rounded-lg px-4 py-2">
            {error}
          </p>
        )}

        {/* Loading skeleton */}
        {loading && !data && (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-xl border border-gray-800 bg-gray-900 p-4 min-h-[90px] animate-pulse" />
            ))}
          </div>
        )}

        {/* Snapshot KPI cards */}
        {snap && (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            <KpiCard label="Active Orgs"           value={snap.total_active} />
            <KpiCard label="Active Trials"         value={snap.total_trials} />
            <KpiCard label={`New Signups (${range})`} value={snap.new_signups} />
            <KpiCard label={`Churned (${range})`}  value={snap.churned} />
            <KpiCard label="MRR (this month)"      value={formatMrr(snap.mrr_cents)} />
            <KpiCard label="Avg Activity Score"    value={snap.avg_activity_score} />
          </div>
        )}

        {/* Charts */}
        {data && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <SignupsChart          data={data.series.signups} />
            <MrrTrendChart         data={data.series.mrr_trend} />
            <PlanDistributionChart data={data.series.plan_distribution} />
            <OrgHealthChart        data={data.org_health} />
          </div>
        )}

      </div>
    </StaffLayout>
  );
}
