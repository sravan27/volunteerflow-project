import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { StaffLayout } from '@/components/staff/StaffLayout';
import { useStaffAuth } from '@/context/StaffAuthContext';
import { staffApi } from '@/lib/staffApi';
import {
  MrrTrendChart,
  SignupsChart,
  PlanDistributionChart,
  OrgHealthChart,
} from '@/components/staff/MetricsCharts';

// ─── Types ────────────────────────────────────────────────────────────────────

type Range = '7d' | '30d' | '90d' | '12m';
type TabKey = 'overview' | 'revenue' | 'health' | 'acquisition' | 'financial' | 'platform';

// Overview
interface OverviewData {
  range: string;
  snapshot: {
    total_active:    number;
    total_trials:    number;
    new_signups:     number;
    churned:         number;
    mrr_cents:       number;
    avg_health_score: number;
  };
  org_health: { active: number; trial: number; suspended: number; cancelled: number };
  series: {
    mrr_trend:         { period: string; value: number }[];
    signups:           { period: string; value: number }[];
    plan_distribution: { period: string; discover: number; grow: number }[];
  };
  recent_events: { event_type: string; org_name: string | null; created_at: string }[];
}

// Revenue
interface RevenuePlanRow {
  plan:     string;
  count:    number;
  mrr_cents: number;
}
interface RevenueTopOrg {
  org_name: string;
  plan:     string;
  mrr_cents: number;
}
interface RevenueData {
  mrr_cents:       number;
  mrr_delta_pct:   number;
  arr_cents:       number;
  prev_mrr_cents:  number;
  by_plan:         RevenuePlanRow[];
  by_cycle:        { cycle: string; count: number; mrr_cents: number }[];
  invoice_series:  { period: string; paid: number; failed: number; pending: number }[];
  top_orgs:        RevenueTopOrg[];
}

// Health
interface HealthOrg {
  id:            string;
  org_name:      string;
  plan:          string;
  health_score:  number;
  health_status: string;
  last_login:    string | null;
  open_tickets:  number;
}
interface HealthData {
  distribution: { health_status: string; count: number }[];
  at_risk_orgs: HealthOrg[];
}

// Acquisition
interface AcqSourceRow {
  source:    string;
  signups:   number;
  trials:    number;
  converted: number;
}
interface AcqCampaignRow {
  campaign:  string;
  signups:   number;
  converted: number;
}
interface AcquisitionData {
  funnel: {
    total_signups:       number;
    trials:              number;
    converted:           number;
    conversion_rate_pct: number;
  };
  by_source:   AcqSourceRow[];
  by_medium:   { medium: string; count: number }[];
  by_campaign: AcqCampaignRow[];
  by_referrer: { referrer: string; count: number }[];
}

// Financial
interface FinancialMonthRow {
  period:         string;
  invoices_paid:  number;
  revenue_cents:  number;
}
interface FinancialLifetimeOrg {
  id:                        string;
  org_name:                  string;
  plan:                      string;
  lifetime_access_granted_at: string;
}
interface FinancialData {
  monthly_revenue:  FinancialMonthRow[];
  outstanding:      { count: number; total_cents: number };
  lifetime_orgs:    FinancialLifetimeOrg[];
  trial_conversion: { started: number; converted: number; rate_pct: number };
  avg_ltv_cents:    number;
}

// Platform
interface AuditRow {
  id:              string;
  timestamp:       string;
  staff_user_name: string;
  category:        string;
  action:          string;
  target_org_name: string | null;
  outcome:         string;
}
interface PlatformData {
  active_staff_sessions: number;
  open_tickets:          { total: number; urgent: number };
  unread_alerts:         number;
  audit_log:             AuditRow[];
  db_latency_ms:         number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatCents(cents: number): string {
  return '$' + (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function formatPct(pct: number): string {
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

const PLAN_BADGE: Record<string, string> = {
  discover:   'bg-blue-900 text-blue-300',
  grow:       'bg-purple-900 text-purple-300',
  enterprise: 'bg-amber-900 text-amber-300',
};
function planBadge(plan: string) {
  const cls = PLAN_BADGE[plan.toLowerCase()] ?? 'bg-gray-800 text-gray-400';
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold capitalize ${cls}`}>
      {plan}
    </span>
  );
}

const HEALTH_BADGE: Record<string, string> = {
  healthy:  'bg-green-900 text-green-300',
  watch:    'bg-yellow-900 text-yellow-300',
  'at risk': 'bg-orange-900 text-orange-300',
  critical: 'bg-red-900 text-red-300',
};
function healthBadge(label: string) {
  const cls = HEALTH_BADGE[label.toLowerCase()] ?? 'bg-gray-800 text-gray-400';
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold capitalize ${cls}`}>
      {label}
    </span>
  );
}

// ─── Shared UI primitives ─────────────────────────────────────────────────────

function Skeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="h-8 rounded bg-gray-800 animate-pulse" />
      ))}
    </div>
  );
}

function Empty({ msg }: { msg: string }) {
  return <p className="text-gray-500 text-sm text-center py-8">{msg}</p>;
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-gray-800 bg-gray-900 p-4 ${className}`}>
      {children}
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  deltaClass,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  deltaClass?: string;
}) {
  return (
    <Card className="flex flex-col justify-between min-h-[90px]">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{label}</h3>
      <div className="mt-2">
        <span className={`text-3xl font-bold text-amber-400 ${deltaClass ?? ''}`}>{value}</span>
        {sub && <span className="ml-1 text-sm text-gray-500">{sub}</span>}
      </div>
    </Card>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3">
      {children}
    </h2>
  );
}

// ─── Tab components ───────────────────────────────────────────────────────────

// Overview Tab
function OverviewTab({ range }: { range: Range }) {
  const [data, setData]     = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    staffApi
      .get(`/owner/overview?range=${range}`)
      .then(raw => setData(raw as OverviewData))
      .catch(e => {
        const detail = (e as { data?: { detail?: string } })?.data?.detail;
        setError(detail || (e instanceof Error ? e.message : 'Failed to load'));
      })
      .finally(() => setLoading(false));
  }, [range]);

  if (loading) return <Skeleton />;
  if (error) return <p className="text-sm text-red-400 whitespace-pre-wrap">{error}</p>;
  if (!data) return <Empty msg="No overview data." />;

  return (
    <div className="space-y-6">
      {/* Charts 2×2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <MrrTrendChart data={data.series.mrr_trend} />
        <SignupsChart data={data.series.signups} />
        <PlanDistributionChart data={data.series.plan_distribution} />
        <OrgHealthChart data={data.org_health} />
      </div>

      {/* Recent activity */}
      <Card>
        <SectionTitle>Recent Activity</SectionTitle>
        {data.recent_events.length === 0 ? (
          <Empty msg="No recent events." />
        ) : (
          <ul className="divide-y divide-gray-800">
            {data.recent_events.slice(0, 25).map((ev, idx) => (
              <li key={idx} className="py-2 flex items-start gap-3 text-sm">
                <span className="text-gray-500 whitespace-nowrap">{ev.created_at}</span>
                <span className="text-gray-300">{ev.org_name ?? '—'}</span>
                <span className="ml-auto text-xs text-gray-600 capitalize">{ev.event_type}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// Revenue Tab
function RevenueTab({ range }: { range: Range }) {
  const [data, setData]     = useState<RevenueData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    staffApi
      .get(`/owner/revenue?range=${range}`)
      .then(raw => setData(raw as RevenueData))
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [range]);

  if (loading) return <Skeleton />;
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <Empty msg="No revenue data." />;

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label="MRR"
          value={formatCents(data.mrr_cents)}
          sub={
            <span className={data.mrr_delta_pct >= 0 ? 'text-green-400' : 'text-red-400'}>
              {formatPct(data.mrr_delta_pct)}
            </span>
          }
        />
        <KpiCard label="ARR Projection" value={formatCents(data.arr_cents)} />
        <KpiCard label="Prior Month MRR" value={formatCents(data.prev_mrr_cents)} />
      </div>

      {/* Revenue by Plan */}
      <Card>
        <SectionTitle>Revenue by Plan</SectionTitle>
        {data.by_plan.length === 0 ? (
          <Empty msg="No plan data." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-800">
                <th className="pb-2 pr-4 font-medium">Plan</th>
                <th className="pb-2 pr-4 font-medium text-right">Orgs</th>
                <th className="pb-2 pr-4 font-medium text-right">MRR</th>
                <th className="pb-2 font-medium text-right">% of Total</th>
              </tr>
            </thead>
            <tbody>
              {data.by_plan.slice(0, 25).map(row => (
                <tr key={row.plan} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                  <td className="py-2 pr-4">{planBadge(row.plan)}</td>
                  <td className="py-2 pr-4 text-right text-gray-300">{row.count}</td>
                  <td className="py-2 pr-4 text-right text-gray-300">{formatCents(row.mrr_cents)}</td>
                  <td className="py-2 text-right text-gray-400">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {/* Top Orgs by MRR */}
      <Card>
        <SectionTitle>Top Orgs by MRR</SectionTitle>
        {data.top_orgs.length === 0 ? (
          <Empty msg="No org data." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-800">
                <th className="pb-2 pr-4 font-medium">Organization</th>
                <th className="pb-2 pr-4 font-medium">Plan</th>
                <th className="pb-2 font-medium text-right">MRR</th>
              </tr>
            </thead>
            <tbody>
              {data.top_orgs.slice(0, 25).map(org => (
                <tr key={org.org_name} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                  <td className="py-2 pr-4 text-gray-200">{org.org_name}</td>
                  <td className="py-2 pr-4">{planBadge(org.plan)}</td>
                  <td className="py-2 text-right text-amber-400 font-semibold">{formatCents(org.mrr_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// Health Tab
function HealthTab({ range }: { range: Range }) {
  const [data, setData]         = useState<HealthData | null>(null);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [recomputing, setRecomp] = useState(false);
  const [recompMsg, setRecompMsg] = useState('');
  const router = useRouter();

  const fetchData = useCallback(() => {
    setLoading(true);
    setError('');
    staffApi
      .get(`/owner/health?range=${range}`)
      .then(raw => setData(raw as HealthData))
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [range]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleRecompute = async () => {
    setRecomp(true);
    setRecompMsg('');
    try {
      await staffApi.post('/owner/health/recompute', {});
      setRecompMsg('Scores recomputed successfully.');
      fetchData();
    } catch (e) {
      setRecompMsg(e instanceof Error ? e.message : 'Recompute failed');
    } finally {
      setRecomp(false);
    }
  };

  if (loading) return <Skeleton />;
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <Empty msg="No health data." />;

  const distMap = Object.fromEntries(data.distribution.map(d => [d.health_status, d.count]));

  return (
    <div className="space-y-6">
      {/* Status counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <KpiCard label="Healthy"  value={distMap['healthy']  ?? 0} />
        <KpiCard label="Watch"    value={distMap['watch']    ?? 0} />
        <KpiCard label="At Risk"  value={distMap['at_risk']  ?? 0} />
        <KpiCard label="Critical" value={distMap['critical'] ?? 0} />
      </div>

      {/* Recompute */}
      <div className="flex items-center gap-4">
        <button
          onClick={handleRecompute}
          disabled={recomputing}
          className="rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 transition-colors"
        >
          {recomputing ? 'Recomputing…' : 'Recompute Scores'}
        </button>
        {recompMsg && (
          <span className="text-sm text-gray-400">{recompMsg}</span>
        )}
      </div>

      {/* At-risk orgs table */}
      <Card>
        <SectionTitle>At-Risk Organizations</SectionTitle>
        {data.at_risk_orgs.length === 0 ? (
          <Empty msg="No at-risk organizations." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-800">
                <th className="pb-2 pr-3 font-medium">Organization</th>
                <th className="pb-2 pr-3 font-medium">Plan</th>
                <th className="pb-2 pr-3 font-medium">Status</th>
                <th className="pb-2 pr-3 font-medium text-right">Score</th>
                <th className="pb-2 pr-3 font-medium">Last Login</th>
                <th className="pb-2 font-medium text-right">Tickets</th>
              </tr>
            </thead>
            <tbody>
              {data.at_risk_orgs.slice(0, 25).map(org => (
                <tr
                  key={org.id}
                  className="border-b border-gray-800/50 hover:bg-gray-800/30 cursor-pointer"
                  onClick={() => window.open(`/staff/orgs/${org.id}`, '_blank')}
                >
                  <td className="py-2 pr-3 text-gray-200">{org.org_name}</td>
                  <td className="py-2 pr-3">{planBadge(org.plan)}</td>
                  <td className="py-2 pr-3">{healthBadge(org.health_status)}</td>
                  <td className="py-2 pr-3 text-right text-gray-300">{org.health_score}</td>
                  <td className="py-2 pr-3 text-gray-400">{org.last_login ?? '—'}</td>
                  <td className="py-2 text-right text-gray-400">{org.open_tickets}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// Acquisition Tab
function AcquisitionTab({ range }: { range: Range }) {
  const [data, setData]     = useState<AcquisitionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    staffApi
      .get(`/owner/acquisition?range=${range}`)
      .then(raw => setData(raw as AcquisitionData))
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [range]);

  if (loading) return <Skeleton />;
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <Empty msg="No acquisition data." />;

  const hasAttribution = data.by_source.length > 0 || data.by_campaign.length > 0;

  return (
    <div className="space-y-6">
      {/* Funnel cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <KpiCard label="Signups"         value={data.funnel.total_signups} />
        <KpiCard label="Trials"          value={data.funnel.trials} />
        <KpiCard label="Converted"       value={data.funnel.converted} />
        <KpiCard label="Conversion Rate" value={`${data.funnel.conversion_rate_pct.toFixed(1)}%`} />
      </div>

      {!hasAttribution ? (
        <Empty msg="No attribution data yet." />
      ) : (
        <>
          {/* By Source */}
          {data.by_source.length > 0 && (
            <Card>
              <SectionTitle>By Source</SectionTitle>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-800">
                    <th className="pb-2 pr-3 font-medium">Source</th>
                    <th className="pb-2 pr-3 font-medium text-right">Signups</th>
                    <th className="pb-2 pr-3 font-medium text-right">Trials</th>
                    <th className="pb-2 font-medium text-right">Converted</th>
                  </tr>
                </thead>
                <tbody>
                  {data.by_source.slice(0, 25).map(row => (
                    <tr key={row.source} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                      <td className="py-2 pr-3 text-gray-200">{row.source}</td>
                      <td className="py-2 pr-3 text-right text-gray-300">{row.signups}</td>
                      <td className="py-2 pr-3 text-right text-gray-300">{row.trials}</td>
                      <td className="py-2 text-right text-gray-300">{row.converted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {/* By Campaign */}
          {data.by_campaign.length > 0 && (
            <Card>
              <SectionTitle>By Campaign</SectionTitle>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-800">
                    <th className="pb-2 pr-3 font-medium">Campaign</th>
                    <th className="pb-2 pr-3 font-medium text-right">Signups</th>
                    <th className="pb-2 font-medium text-right">Converted</th>
                  </tr>
                </thead>
                <tbody>
                  {data.by_campaign.slice(0, 25).map(row => (
                    <tr key={row.campaign} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                      <td className="py-2 pr-3 text-gray-200">{row.campaign}</td>
                      <td className="py-2 pr-3 text-right text-gray-300">{row.signups}</td>
                      <td className="py-2 text-right text-gray-300">{row.converted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

// Financial Tab
function FinancialTab({ range }: { range: Range }) {
  const [data, setData]     = useState<FinancialData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    staffApi
      .get(`/owner/financial?range=${range}`)
      .then(raw => setData(raw as FinancialData))
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, [range]);

  if (loading) return <Skeleton />;
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <Empty msg="No financial data." />;

  return (
    <div className="space-y-6">
      {/* KPI cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <KpiCard label="Avg LTV"           value={formatCents(data.avg_ltv_cents)} />
        <KpiCard label="Outstanding"       value={formatCents(data.outstanding.total_cents)} sub={`${data.outstanding.count} inv.`} />
        <KpiCard label="Trial Conversion"  value={`${data.trial_conversion.rate_pct.toFixed(1)}%`} />
        <KpiCard label="Lifetime Orgs"     value={data.lifetime_orgs.length} />
      </div>

      {/* Monthly revenue table */}
      <Card>
        <SectionTitle>Monthly Revenue</SectionTitle>
        {data.monthly_revenue.length === 0 ? (
          <Empty msg="No monthly revenue data." />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-800">
                <th className="pb-2 pr-4 font-medium">Period</th>
                <th className="pb-2 pr-4 font-medium text-right">Invoices Paid</th>
                <th className="pb-2 font-medium text-right">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {data.monthly_revenue.slice(0, 25).map(row => (
                <tr key={row.period} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                  <td className="py-2 pr-4 text-gray-200">{row.period}</td>
                  <td className="py-2 pr-4 text-right text-gray-300">{row.invoices_paid}</td>
                  <td className="py-2 text-right text-amber-400 font-semibold">{formatCents(row.revenue_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// Platform Tab
function PlatformTab() {
  const [data, setData]     = useState<PlatformData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    staffApi
      .get('/owner/platform')
      .then(raw => setData(raw as PlatformData))
      .catch(e => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Skeleton />;
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <Empty msg="No platform data." />;

  return (
    <div className="space-y-6">
      {/* Metric cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <KpiCard label="Active Staff Sessions" value={data.active_staff_sessions} />
        <KpiCard
          label="Open Tickets"
          value={data.open_tickets.total}
          sub={data.open_tickets.urgent > 0 ? `${data.open_tickets.urgent} urgent` : undefined}
        />
        <KpiCard label="Unread Alerts"         value={data.unread_alerts} />
        <KpiCard label="DB Latency"            value={`${data.db_latency_ms}ms`} />
      </div>

      {/* Audit log table */}
      <Card>
        <SectionTitle>Recent Staff Audit Log</SectionTitle>
        {data.audit_log.length === 0 ? (
          <Empty msg="No audit log entries." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-800">
                  <th className="pb-2 pr-3 font-medium whitespace-nowrap">Time</th>
                  <th className="pb-2 pr-3 font-medium">Staff</th>
                  <th className="pb-2 pr-3 font-medium">Category</th>
                  <th className="pb-2 pr-3 font-medium">Action</th>
                  <th className="pb-2 pr-3 font-medium">Org</th>
                  <th className="pb-2 font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {data.audit_log.slice(0, 25).map((row) => (
                  <tr key={row.id} className="border-b border-gray-800/50 hover:bg-gray-800/30">
                    <td className="py-2 pr-3 text-gray-500 whitespace-nowrap">{row.timestamp}</td>
                    <td className="py-2 pr-3 text-gray-200">{row.staff_user_name}</td>
                    <td className="py-2 pr-3 text-gray-400 capitalize">{row.category}</td>
                    <td className="py-2 pr-3 text-gray-300">{row.action}</td>
                    <td className="py-2 pr-3 text-gray-400">{row.target_org_name ?? '—'}</td>
                    <td className="py-2">
                      <span
                        className={`text-xs font-medium capitalize ${
                          row.outcome === 'success' ? 'text-green-400' : 'text-red-400'
                        }`}
                      >
                        {row.outcome}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview',    label: 'Overview'    },
  { key: 'revenue',     label: 'Revenue'     },
  { key: 'health',      label: 'Health'      },
  { key: 'acquisition', label: 'Acquisition' },
  { key: 'financial',   label: 'Financial'   },
  { key: 'platform',    label: 'Platform'    },
];

const RANGES: Range[] = ['7d', '30d', '90d', '12m'];

// KPI strip loaded from overview endpoint (shared across all tabs)
// Backend returns the full OverviewData shape; we only need snapshot
type KpiStripData = OverviewData;

export default function OwnerDashboardPage() {
  const router = useRouter();
  const { staffUser, isAuthenticated, isLoading } = useStaffAuth();

  // Auth guard
  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace('/staff/login');
      return;
    }
    if (!staffUser?.isSystemOwner) {
      router.replace('/staff');
    }
  }, [isLoading, isAuthenticated, staffUser, router]);

  // Tab state from URL
  const tabParam = router.query.tab as string | undefined;
  const activeTab: TabKey = TABS.some(t => t.key === tabParam)
    ? (tabParam as TabKey)
    : 'overview';

  // Range state
  const [range, setRange] = useState<Range>('30d');

  // Track which tabs have been activated (for lazy loading)
  const [activated, setActivated] = useState<ReadonlySet<TabKey>>(() => new Set<TabKey>(['overview']));
  useEffect(() => {
    setActivated(prev => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  // KPI strip
  const [kpi, setKpi]         = useState<KpiStripData | null>(null);
  const [kpiLoading, setKpiLoading] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !staffUser?.isSystemOwner) return;
    setKpiLoading(true);
    staffApi
      .get(`/owner/overview?range=${range}`)
      .then(raw => {
        const d = raw as KpiStripData;
        setKpi(d);
      })
      .catch(() => setKpi(null))
      .finally(() => setKpiLoading(false));
  }, [range, isAuthenticated, staffUser]);

  const setTab = (key: TabKey) => {
    router.replace({ query: { ...router.query, tab: key } }, undefined, { shallow: true });
  };

  // Three-state auth guard rendering
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!isAuthenticated || !staffUser?.isSystemOwner) return null;

  return (
    <StaffLayout>
      <Head><title>Owner Dashboard — VolunteerFlow Staff</title></Head>
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h1 className="text-xl font-bold text-gray-100">Owner Dashboard</h1>

          {/* Range filter */}
          <div className="flex items-center gap-1">
            {RANGES.map(r => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  range === r
                    ? 'bg-amber-500 text-gray-950'
                    : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-gray-200'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
          {kpiLoading || !kpi ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-xl border border-gray-800 bg-gray-900 p-4 min-h-[90px] animate-pulse" />
            ))
          ) : (
            <>
              <KpiCard label="MRR"         value={formatCents(kpi.snapshot.mrr_cents)} />
              <KpiCard label="Active Orgs" value={kpi.snapshot.total_active} />
              <KpiCard label="Trial Orgs"  value={kpi.snapshot.total_trials} />
              <KpiCard label="Churned"     value={kpi.snapshot.churned}          sub="period" />
              <KpiCard label="Avg Health"  value={kpi.snapshot.avg_health_score} sub="/100" />
              <KpiCard label="New Signups" value={kpi.snapshot.new_signups}      sub="period" />
            </>
          )}
        </div>

        {/* Tab strip */}
        <div className="flex items-center gap-1 border-b border-gray-800 overflow-x-auto">
          {TABS.map(tab => (
            <button
              key={tab.key}
              onClick={() => setTab(tab.key)}
              className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                activeTab === tab.key
                  ? 'text-amber-400 border-b-2 border-amber-400'
                  : 'text-gray-500 hover:text-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content — lazy: only render once a tab has been activated */}
        <div className={activeTab === 'overview'    ? '' : 'hidden'}>
          {activated.current.has('overview')    && <OverviewTab    range={range} />}
        </div>
        <div className={activeTab === 'revenue'     ? '' : 'hidden'}>
          {activated.current.has('revenue')     && <RevenueTab     range={range} />}
        </div>
        <div className={activeTab === 'health'      ? '' : 'hidden'}>
          {activated.current.has('health')      && <HealthTab      range={range} />}
        </div>
        <div className={activeTab === 'acquisition' ? '' : 'hidden'}>
          {activated.current.has('acquisition') && <AcquisitionTab range={range} />}
        </div>
        <div className={activeTab === 'financial'   ? '' : 'hidden'}>
          {activated.current.has('financial')   && <FinancialTab   range={range} />}
        </div>
        <div className={activeTab === 'platform'    ? '' : 'hidden'}>
          {activated.current.has('platform')    && <PlatformTab />}
        </div>

      </div>
    </StaffLayout>
  );
}
