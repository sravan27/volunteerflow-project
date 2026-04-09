import React from 'react';
import {
  LineChart, Line,
  BarChart,  Bar,
  XAxis, YAxis,
  CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, Cell,
} from 'recharts';

// ── shared styles ─────────────────────────────────────────────────────────────

const GRID_PROPS = { stroke: '#374151', strokeDasharray: '3 3' };
const AXIS_TICK  = { fill: '#9ca3af', fontSize: 11 };

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">{title}</h3>
      {children}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex items-center justify-center h-[220px]">
      <p className="text-sm text-gray-500">No data</p>
    </div>
  );
}

function mrrTick(value: number) {
  return `$${(value / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

// ── Signups over time ─────────────────────────────────────────────────────────

export function SignupsChart({ data }: { data: { period: string; value: number }[] }) {
  return (
    <ChartCard title="Signups over time">
      {data.length === 0 ? <EmptyState /> : (
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="period" tick={AXIS_TICK} tickLine={false} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={30} />
            <Tooltip
              contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#e5e7eb' }}
              itemStyle={{ color: '#f59e0b' }}
            />
            <Line
              type="monotone"
              dataKey="value"
              name="Signups"
              stroke="#f59e0b"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

// ── MRR trend ────────────────────────────────────────────────────────────────

export function MrrTrendChart({ data }: { data: { period: string; value: number }[] }) {
  return (
    <ChartCard title="MRR trend">
      {data.length === 0 ? <EmptyState /> : (
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="period" tick={AXIS_TICK} tickLine={false} />
            <YAxis tickFormatter={mrrTick} tick={AXIS_TICK} tickLine={false} axisLine={false} width={60} />
            <Tooltip
              contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#e5e7eb' }}
              itemStyle={{ color: '#3b82f6' }}
              formatter={(v: number) => [`$${(v / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}`, 'MRR']}
            />
            <Line
              type="monotone"
              dataKey="value"
              name="MRR"
              stroke="#3b82f6"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

// ── Plan distribution ────────────────────────────────────────────────────────

export function PlanDistributionChart({ data }: { data: { period: string; discover: number; grow: number }[] }) {
  return (
    <ChartCard title="New orgs by plan">
      {data.length === 0 ? <EmptyState /> : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="period" tick={AXIS_TICK} tickLine={false} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={30} />
            <Tooltip
              contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#e5e7eb' }}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: '#9ca3af' }} />
            <Bar dataKey="discover" name="Discover" stackId="a" fill="#6b7280" radius={[0, 0, 0, 0]} />
            <Bar dataKey="grow"     name="Grow"     stackId="a" fill="#3b82f6" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

// ── Org health snapshot ───────────────────────────────────────────────────────

interface OrgHealthData {
  active: number;
  trial: number;
  suspended: number;
  cancelled: number;
}

const HEALTH_COLORS: Record<string, string> = {
  Active:    '#22c55e',
  Trial:     '#f59e0b',
  Suspended: '#ef4444',
  Cancelled: '#6b7280',
};

export function OrgHealthChart({ data }: { data: OrgHealthData }) {
  const chartData = [
    { name: 'Active',    value: data.active    },
    { name: 'Trial',     value: data.trial     },
    { name: 'Suspended', value: data.suspended },
    { name: 'Cancelled', value: data.cancelled },
  ];

  const isEmpty = chartData.every(d => d.value === 0);

  return (
    <ChartCard title="Org health (current)">
      {isEmpty ? <EmptyState /> : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="name" tick={AXIS_TICK} tickLine={false} />
            <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={30} />
            <Tooltip
              contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8 }}
              labelStyle={{ color: '#e5e7eb' }}
              itemStyle={{ color: '#e5e7eb' }}
            />
            <Bar dataKey="value" name="Orgs" radius={[3, 3, 0, 0]}>
              {chartData.map(entry => (
                <Cell key={entry.name} fill={HEALTH_COLORS[entry.name] ?? '#6b7280'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}
